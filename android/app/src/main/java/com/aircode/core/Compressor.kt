package com.aircode.core

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

/**
 * Result of a compression decision.
 * @param bytes      Either compressed bytes (if compressed=true) or original bytes
 * @param compressed Whether the bytes were actually GZIP-compressed
 */
data class CompressResult(val bytes: ByteArray, val compressed: Boolean) {
    // Override equals/hashCode for ByteArray comparison
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is CompressResult) return false
        return compressed == other.compressed && bytes.contentEquals(other.bytes)
    }
    override fun hashCode(): Int = 31 * bytes.contentHashCode() + compressed.hashCode()
}

/**
 * File type detection via magic bytes and conditional GZip compression.
 *
 * Ported from web/src/core/compression.js — detection logic is byte-for-byte compatible
 * with the web client's getMagicBytesHex(), detectFileType(), shouldCompress(), and
 * compressBytes() functions.
 *
 * Magic byte table:
 *  JPEG    : FF D8 FF
 *  PNG     : 89 50 4E 47
 *  GIF     : 47 49 46 38
 *  WebP    : 52 49 46 46  (RIFF header)
 *  MP4 v1  : 00 00 00 18
 *  MP4 v2  : 00 00 00 14
 *  MP4 v3  : 00 00 00 20
 *  MKV     : 1A 45 DF A3
 *
 * CRITICAL: Kotlin bytes are signed (-128..127). Always use `.toInt() and 0xFF`
 * when converting bytes to hex to avoid `-1` appearing as `ffffffff` instead of `ff`.
 */
object Compressor {

    /**
     * Returns a lowercase hex string of the first 8 bytes of [bytes].
     *
     * Uses `.toInt() and 0xFF` to unsigned-treat each Kotlin byte.
     * Without this, 0xFF.toByte() == -1, and format("%02x", -1) == "ffffffff" (WRONG).
     */
    fun getMagicHex(bytes: ByteArray): String =
        bytes.take(8).joinToString("") { "%02x".format(it.toInt() and 0xFF) }

    /**
     * Returns true if the file type indicated by [magicHex] is already compressed.
     *
     * Matches compression.js shouldCompress() logic: returns true (already compressed)
     * for JPEG, PNG, GIF, WebP, MP4 (3 variants), and MKV.
     */
    fun isAlreadyCompressed(magicHex: String): Boolean {
        return magicHex.startsWith("ffd8ff")    ||  // JPEG
               magicHex.startsWith("89504e47")  ||  // PNG
               magicHex.startsWith("47494638")  ||  // GIF
               magicHex.startsWith("52494646")  ||  // WebP (RIFF header)
               magicHex.startsWith("1a45dfa3")  ||  // MKV
               magicHex.startsWith("00000018")  ||  // MP4 variant 1
               magicHex.startsWith("00000014")  ||  // MP4 variant 2
               magicHex.startsWith("00000020")      // MP4 variant 3
    }

    /**
     * Compresses [bytes] using GZIPOutputStream if it results in a smaller output
     * AND the file type is not already compressed.
     *
     * Logic mirrors compression.js compressBytes():
     * - Skip for already-compressed types (JPEG, PNG, GIF, WebP, MP4, MKV)
     * - For unknown types: try compression, keep whichever is smaller
     * - Fallback to raw bytes on any compression error
     *
     * Uses Java's built-in GZIPOutputStream — no third-party dependency.
     *
     * @return CompressResult with resulting bytes and whether compression was applied
     */
    fun compressIfBeneficial(bytes: ByteArray): CompressResult {
        val magicHex = getMagicHex(bytes)

        // Skip compression for already-compressed formats
        if (isAlreadyCompressed(magicHex)) {
            return CompressResult(bytes, false)
        }

        return try {
            val compressed = gzip(bytes)
            // Only use compressed bytes if they are smaller than the original
            if (compressed.size < bytes.size) {
                CompressResult(compressed, true)
            } else {
                CompressResult(bytes, false)
            }
        } catch (e: Exception) {
            // Fallback to raw bytes on compression error — never fail the pipeline
            CompressResult(bytes, false)
        }
    }

    /**
     * Compresses [input] with GZIPOutputStream and returns compressed bytes.
     * Uses Java's built-in GZIP — no fflate or other third-party library.
     */
    fun gzip(input: ByteArray): ByteArray {
        val bos = ByteArrayOutputStream()
        GZIPOutputStream(bos).use { gz -> gz.write(input) }
        return bos.toByteArray()
    }

    /**
     * Decompresses GZIP-compressed [input] and returns original bytes.
     * Mirrors fflate's gunzipSync() used on the web receiver side.
     */
    fun gunzip(input: ByteArray): ByteArray {
        return GZIPInputStream(input.inputStream()).use { gz -> gz.readBytes() }
    }
}
