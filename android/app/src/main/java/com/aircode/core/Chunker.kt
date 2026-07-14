package com.aircode.core

import android.util.Base64
import com.google.gson.Gson
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.UUID

// Flag constants — must match web/src/core/chunker.js exactly
private const val FLAG_COMPRESSED: Int = 0x80
private const val FLAG_ENCRYPTED:  Int = 0x40  // Reserved: always 0 in Phase 4
private const val FLAG_LAST:       Int = 0x20
private const val FLAG_MANIFEST:   Int = 0x10

/**
 * Manifest frame payload — the JSON structure for Frame 0.
 * Fields match the web client's manifest object in chunker.js exactly.
 */
data class ManifestFrame(
    val name: String,
    val size: Int,
    val total: Int,
    val sha256: String,
    val session: String,
    val ts: Long,
    val compressed: Boolean,
    val encrypted: Boolean = false
)

/**
 * Parsed result of a QR packet decoded from Base64.
 */
data class ParsedChunk(
    val index: Int,
    val total: Int,
    val flags: Byte,
    val payloadStr: String
)

/**
 * Creates and parses binary QR packets.
 *
 * Ported from web/src/core/chunker.js — binary-compatible with the web client.
 *
 * Packet format (13-byte header + payload, all multi-byte fields BIG-ENDIAN):
 *   [0-1]  chunkIndex  uint16 BE  — matches DataView.setUint16(0, index, false)
 *   [2-3]  totalChunks uint16 BE  — matches DataView.setUint16(2, total, false)
 *   [4]    flags        uint8     — bit 7: compressed, bit 5: last, bit 4: manifest
 *   [5-12] RS parity    8 bytes   — output of ReedSolomon.rsEncode(payloadBytes, 8)
 *   [13+]  payload      UTF-8 bytes of a Base64 string
 *
 * Payload encoding matches web chunker.js exactly:
 *   - Data chunks: payload = Base64.NO_WRAP(fileBytes).substring(start, end).toByteArray(UTF-8)
 *   - Manifest:    payload = Base64.NO_WRAP(JSON.stringify(manifest)).toByteArray(UTF-8)
 */
object Chunker {

    private val gson = Gson()

    /**
     * Splits [fileBytes] into Base64-encoded binary packets ready for QR display.
     *
     * Matches createChunks() in web/src/core/chunker.js.
     *
     * @param fileBytes   Processed file bytes (compressed or raw)
     * @param chunkSize   Payload bytes per chunk (default 1200 per CONTEXT.md D-08)
     * @param isCompressed Whether fileBytes are GZipped
     * @param sessionId   UUID for this transfer session
     * @param fileName    Original file name
     * @param sha256Hash  Hex SHA-256 of the original (pre-compression) bytes
     * @return List of Base64-encoded packet strings; index 0 is always the manifest frame
     */
    fun createChunks(
        fileBytes: ByteArray,
        chunkSize: Int = 1200,
        isCompressed: Boolean,
        sessionId: String,
        fileName: String,
        sha256Hash: String
    ): List<String> {
        // Encode entire file bytes as a Base64 string
        // Matches: const fileBase64 = bytesToBase64(fileBytes) in chunker.js
        val fileBase64 = Base64.encodeToString(fileBytes, Base64.NO_WRAP)
        val totalDataChunks = Math.ceil(fileBase64.length.toDouble() / chunkSize).toInt()
        val totalChunks = totalDataChunks + 1  // +1 for manifest chunk at index 0

        val chunks = mutableListOf<String>()

        // ── 1. Manifest Chunk (index 0) ─────────────────────────────────────
        // Matches chunker.js manifest construction exactly
        val manifest = ManifestFrame(
            name = fileName,
            size = fileBytes.size,
            total = totalChunks,
            sha256 = sha256Hash,
            session = sessionId,
            ts = System.currentTimeMillis(),
            compressed = isCompressed
        )

        // Matches: const manifestBase64 = btoa(JSON.stringify(manifest))
        //          const manifestPayloadBytes = encoder.encode(manifestBase64)
        val manifestJson = gson.toJson(manifest)
        val manifestBase64 = Base64.encodeToString(
            manifestJson.toByteArray(Charsets.UTF_8),
            Base64.NO_WRAP
        )
        val manifestPayloadBytes = manifestBase64.toByteArray(Charsets.UTF_8)

        var manifestFlags = FLAG_MANIFEST
        if (isCompressed) manifestFlags = manifestFlags or FLAG_COMPRESSED
        if (totalChunks == 1) manifestFlags = manifestFlags or FLAG_LAST  // Edge: empty file

        val manifestParity = ReedSolomon.rsEncode(manifestPayloadBytes)
        chunks.add(buildPacket(0, totalChunks, manifestFlags, manifestParity, manifestPayloadBytes))

        // ── 2. Data Chunks (index 1..totalDataChunks) ───────────────────────
        // Matches the for loop in chunker.js createChunks()
        for (i in 1..totalDataChunks) {
            val startIdx = (i - 1) * chunkSize
            val endIdx = minOf(startIdx + chunkSize, fileBase64.length)
            val sliceStr = fileBase64.substring(startIdx, endIdx)
            val payloadBytes = sliceStr.toByteArray(Charsets.UTF_8)

            var flags = 0
            if (isCompressed) flags = flags or FLAG_COMPRESSED
            if (i == totalDataChunks) flags = flags or FLAG_LAST

            val parity = ReedSolomon.rsEncode(payloadBytes)
            chunks.add(buildPacket(i, totalChunks, flags, parity, payloadBytes))
        }

        return chunks
    }

    /**
     * Builds a Base64-encoded binary packet with a 13-byte big-endian header.
     *
     * Uses ByteBuffer.BIG_ENDIAN to match DataView(packet.buffer) in chunker.js:
     *   - view.setUint16(0, index, false)  → false = big-endian → packet.putShort(index.toShort())
     *   - view.setUint16(2, total, false)  → packet.putShort(total.toShort())
     */
    private fun buildPacket(
        chunkIndex: Int,
        totalChunks: Int,
        flags: Int,
        parity: ByteArray,
        payload: ByteArray
    ): String {
        val packet = ByteBuffer.allocate(13 + payload.size)
            .order(ByteOrder.BIG_ENDIAN)  // CRITICAL: must be BIG_ENDIAN to match web DataView
        packet.putShort(chunkIndex.toShort())   // bytes 0-1: uint16 big-endian index
        packet.putShort(totalChunks.toShort())  // bytes 2-3: uint16 big-endian totalChunks
        packet.put(flags.toByte())               // byte 4: flags
        packet.put(parity)                       // bytes 5-12: 8 RS parity bytes
        packet.put(payload)                      // bytes 13+: UTF-8 Base64 payload
        return Base64.encodeToString(packet.array(), Base64.NO_WRAP)
    }

    /**
     * Parses and Reed-Solomon error-corrects a Base64-encoded binary packet.
     *
     * Matches parseChunk() in web/src/core/chunker.js.
     *
     * @param base64Packet Raw Base64 packet string (as scanned from a QR code)
     * @return ParsedChunk with index, total, flags, and payload string
     * @throws IllegalArgumentException if packet is too short to contain a header
     */
    fun parseChunk(base64Packet: String): ParsedChunk {
        val packetBytes = Base64.decode(base64Packet, Base64.NO_WRAP)
        require(packetBytes.size >= 13) { "Invalid packet: too short to contain 13-byte header" }

        // Parse header in BIG_ENDIAN to match web client's DataView.getUint16(offset, false)
        val buf = ByteBuffer.wrap(packetBytes).order(ByteOrder.BIG_ENDIAN)
        val index = buf.short.toInt() and 0xFFFF        // bytes 0-1, unsigned uint16
        val total = buf.short.toInt() and 0xFFFF        // bytes 2-3, unsigned uint16
        val flags = buf.get()                            // byte 4
        val parity = ByteArray(8).also { buf.get(it) }  // bytes 5-12
        val payload = packetBytes.copyOfRange(13, packetBytes.size)  // bytes 13+

        // Apply Reed-Solomon error correction
        val correctedPayload = ReedSolomon.rsDecode(payload, parity)
        val payloadStr = correctedPayload.toString(Charsets.UTF_8)

        return ParsedChunk(index, total, flags, payloadStr)
    }
}

/**
 * Computes the lowercase hex SHA-256 digest of [bytes].
 * Used for file integrity verification — hashed BEFORE compression.
 */
fun sha256Hex(bytes: ByteArray): String {
    val digest = MessageDigest.getInstance("SHA-256")
    return digest.digest(bytes).joinToString("") { "%02x".format(it.toInt() and 0xFF) }
}
