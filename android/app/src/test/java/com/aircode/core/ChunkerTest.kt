package com.aircode.core

import android.util.Base64
import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Unit tests for Chunker.kt — validates that binary packet format is compatible
 * with the web client's chunker.js.
 *
 * Key invariants:
 *   - Bytes 0-1: chunkIndex uint16 big-endian
 *   - Bytes 2-3: totalChunks uint16 big-endian
 *   - Byte 4: flags (0x80=compressed, 0x20=last, 0x10=manifest)
 *   - Bytes 5-12: 8 RS parity bytes
 *   - Bytes 13+: UTF-8 Base64 payload
 */
class ChunkerTest {

    private val sampleSessionId = "test-session-uuid-1234"
    private val sampleFileName = "test.txt"
    private val sampleBytes = "Hello, AirCode! Test file content for chunking.".toByteArray()
    private val sampleSha256 = sha256Hex(sampleBytes)

    // ── Manifest Chunk Header Tests ───────────────────────────────────────────

    @Test
    fun `manifest chunk has index 0 in bytes 0-1 big-endian`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sampleSha256
        )

        val manifestPacket = Base64.decode(chunks[0], Base64.NO_WRAP)
        val buf = ByteBuffer.wrap(manifestPacket).order(ByteOrder.BIG_ENDIAN)
        val index = buf.short.toInt() and 0xFFFF
        assertEquals("Manifest chunk index must be 0", 0, index)
    }

    @Test
    fun `manifest chunk bytes 2-3 contain totalChunks big-endian`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sampleSha256
        )

        val manifestPacket = Base64.decode(chunks[0], Base64.NO_WRAP)
        val buf = ByteBuffer.wrap(manifestPacket).order(ByteOrder.BIG_ENDIAN)
        buf.short  // skip index bytes 0-1
        val totalFromHeader = buf.short.toInt() and 0xFFFF
        assertEquals("Header totalChunks must equal list size", chunks.size, totalFromHeader)
    }

    @Test
    fun `data chunks have incrementing index in big-endian header`() {
        // Use small chunk size to force multiple data chunks
        val largeContent = "A".repeat(5000).toByteArray()
        val chunks = Chunker.createChunks(
            fileBytes = largeContent,
            chunkSize = 100,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sha256Hex(largeContent)
        )

        assertTrue("Must produce multiple chunks with chunkSize=100", chunks.size > 2)

        for (i in 1 until chunks.size) {
            val packet = Base64.decode(chunks[i], Base64.NO_WRAP)
            val buf = ByteBuffer.wrap(packet).order(ByteOrder.BIG_ENDIAN)
            val index = buf.short.toInt() and 0xFFFF
            assertEquals("Data chunk at list position $i must have header index $i", i, index)
        }
    }

    // ── Flag Byte Tests ───────────────────────────────────────────────────────

    @Test
    fun `manifest flag bit 4 (0x10) is always set on chunk 0`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sampleSha256
        )
        val manifestPacket = Base64.decode(chunks[0], Base64.NO_WRAP)
        val flags = manifestPacket[4].toInt() and 0xFF
        assertTrue("FLAG_MANIFEST (0x10) must be set on chunk 0", flags and 0x10 != 0)
    }

    @Test
    fun `compressed flag bit 7 (0x80) is set when isCompressed=true`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = true,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sampleSha256
        )
        // Check manifest chunk (index 0)
        val manifestPacket = Base64.decode(chunks[0], Base64.NO_WRAP)
        val manifestFlags = manifestPacket[4].toInt() and 0xFF
        assertTrue("FLAG_COMPRESSED (0x80) must be set on manifest when isCompressed=true",
            manifestFlags and 0x80 != 0)

        // Check data chunk (index 1 if exists)
        if (chunks.size > 1) {
            val dataPacket = Base64.decode(chunks[1], Base64.NO_WRAP)
            val dataFlags = dataPacket[4].toInt() and 0xFF
            assertTrue("FLAG_COMPRESSED (0x80) must be set on data chunks when isCompressed=true",
                dataFlags and 0x80 != 0)
        }
    }

    @Test
    fun `compressed flag bit 7 (0x80) is NOT set when isCompressed=false`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sampleSha256
        )
        for (chunk in chunks) {
            val packet = Base64.decode(chunk, Base64.NO_WRAP)
            val flags = packet[4].toInt() and 0xFF
            assertTrue("FLAG_COMPRESSED (0x80) must NOT be set when isCompressed=false",
                flags and 0x80 == 0)
        }
    }

    @Test
    fun `last chunk flag bit 5 (0x20) is set on final data chunk only`() {
        val largeContent = "B".repeat(5000).toByteArray()
        val chunks = Chunker.createChunks(
            fileBytes = largeContent,
            chunkSize = 100,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sha256Hex(largeContent)
        )
        assertTrue("Need multiple chunks for this test", chunks.size > 2)

        // Last chunk must have FLAG_LAST set
        val lastPacket = Base64.decode(chunks.last(), Base64.NO_WRAP)
        val lastFlags = lastPacket[4].toInt() and 0xFF
        assertTrue("FLAG_LAST (0x20) must be set on last chunk", lastFlags and 0x20 != 0)

        // All other chunks (except possibly manifest if it's the only chunk) must NOT have FLAG_LAST
        for (i in 1 until chunks.size - 1) {
            val packet = Base64.decode(chunks[i], Base64.NO_WRAP)
            val flags = packet[4].toInt() and 0xFF
            assertTrue("FLAG_LAST (0x20) must NOT be set on non-last data chunk $i",
                flags and 0x20 == 0)
        }
    }

    // ── Packet Size Tests ─────────────────────────────────────────────────────

    @Test
    fun `every packet has at least 13 header bytes`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sampleSha256
        )
        for ((i, chunk) in chunks.withIndex()) {
            val packet = Base64.decode(chunk, Base64.NO_WRAP)
            assertTrue("Chunk $i must have >= 13 bytes, got ${packet.size}", packet.size >= 13)
        }
    }

    // ── Manifest JSON Content Tests ───────────────────────────────────────────

    @Test
    fun `manifest payload decodes to valid JSON with all required fields`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = "abc123sha"
        )
        val parsed = Chunker.parseChunk(chunks[0])

        // Manifest payload = Base64(JSON) — decode the Base64 to get JSON string
        val jsonStr = String(Base64.decode(parsed.payloadStr, Base64.NO_WRAP), Charsets.UTF_8)

        assertTrue("Must contain 'name' field", jsonStr.contains("\"name\""))
        assertTrue("Must contain 'size' field", jsonStr.contains("\"size\""))
        assertTrue("Must contain 'total' field", jsonStr.contains("\"total\""))
        assertTrue("Must contain 'sha256' field", jsonStr.contains("\"sha256\""))
        assertTrue("Must contain 'session' field", jsonStr.contains("\"session\""))
        assertTrue("Must contain 'ts' field", jsonStr.contains("\"ts\""))
        assertTrue("Must contain 'compressed' field", jsonStr.contains("\"compressed\""))
        assertTrue("Must contain 'encrypted' field", jsonStr.contains("\"encrypted\""))
        assertTrue("fileName must appear in manifest JSON", jsonStr.contains(sampleFileName))
        assertTrue("sessionId must appear in manifest JSON", jsonStr.contains(sampleSessionId))
        assertTrue("sha256Hash must appear in manifest JSON", jsonStr.contains("abc123sha"))
    }

    // ── Round-Trip Tests ──────────────────────────────────────────────────────

    @Test
    fun `parseChunk roundtrips createChunks without error`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sampleSha256
        )
        for ((i, chunk) in chunks.withIndex()) {
            val parsed = Chunker.parseChunk(chunk)
            assertEquals("Parsed index must match list position", i, parsed.index)
            assertEquals("Parsed total must match list size", chunks.size, parsed.total)
        }
    }

    @Test
    fun `parseChunk throws for packet shorter than 13 bytes`() {
        val tooShort = Base64.encodeToString(ByteArray(5), Base64.NO_WRAP)
        try {
            Chunker.parseChunk(tooShort)
            fail("Expected IllegalArgumentException for packet shorter than 13 bytes")
        } catch (e: IllegalArgumentException) {
            assertTrue("Exception message should mention header",
                e.message?.contains("header") == true || e.message?.contains("short") == true)
        }
    }

    // ── sha256Hex Helper Test ─────────────────────────────────────────────────

    @Test
    fun `sha256Hex produces 64-char lowercase hex string`() {
        val hash = sha256Hex("test".toByteArray())
        assertEquals("SHA-256 hex must be 64 chars", 64, hash.length)
        assertTrue("Must be lowercase hex", hash.all { it.isDigit() || it in 'a'..'f' })
    }

    @Test
    fun `sha256Hex matches known SHA-256 value for 'abc'`() {
        // SHA-256("abc") = ba7816bf8f01cfea414140de5dae2ec73b00361bbef0469348423f656b0f81f
        val hash = sha256Hex("abc".toByteArray(Charsets.UTF_8))
        assertEquals(
            "ba7816bf8f01cfea414140de5dae2ec73b00361bbef0469348423f656b0f81f",
            hash
        )
    }
}
