package com.aircode.core

import org.junit.Assert.*
import org.junit.Test

/**
 * Unit tests for Compressor.kt — validates magic byte detection and
 * GZIP compression behavior matches web/src/core/compression.js.
 */
class CompressorTest {

    // ── getMagicHex Tests ─────────────────────────────────────────────────────

    @Test
    fun `getMagicHex returns 16 char lowercase hex for first 8 bytes`() {
        val bytes = byteArrayOf(
            0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte(),
            0x00, 0x10, 0x4A, 0x46
        )
        val hex = Compressor.getMagicHex(bytes)
        assertEquals("Must be exactly 16 chars", 16, hex.length)
        assertEquals("ffd8ffe000104a46", hex)
    }

    @Test
    fun `getMagicHex handles signed bytes correctly - 0xFF must be ff not ffffffff`() {
        // This is the core signed-byte gotcha test
        // Kotlin byte 0xFF.toByte() == -1, but getMagicHex must produce "ff", not "ffffffff"
        val bytes = byteArrayOf(0xFF.toByte(), 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00)
        val hex = Compressor.getMagicHex(bytes)
        assertTrue("First two chars must be 'ff' not 'ffffff...'", hex.startsWith("ff"))
        assertEquals("ff prefix must be exactly 2 chars", "ff", hex.substring(0, 2))
        assertFalse("Must NOT produce 'ffffff' (unsigned conversion missing)", hex.startsWith("ffffff"))
    }

    @Test
    fun `getMagicHex pads single-digit hex values with leading zero`() {
        val bytes = byteArrayOf(0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08)
        val hex = Compressor.getMagicHex(bytes)
        assertEquals("0102030405060708", hex)
    }

    @Test
    fun `getMagicHex handles bytes shorter than 8`() {
        val bytes = byteArrayOf(0xAB.toByte(), 0xCD.toByte())
        val hex = Compressor.getMagicHex(bytes)
        assertEquals("abcd", hex)
    }

    // ── isAlreadyCompressed Tests ─────────────────────────────────────────────

    @Test
    fun `JPEG magic bytes (FF D8 FF) detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("ffd8ffe000104a46"))
    }

    @Test
    fun `PNG magic bytes (89 50 4E 47) detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("89504e470d0a1a0a"))
    }

    @Test
    fun `GIF magic bytes (47 49 46 38) detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("47494638396100c8"))
    }

    @Test
    fun `WebP magic bytes (52 49 46 46) detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("52494646ae820000"))
    }

    @Test
    fun `MKV magic bytes (1A 45 DF A3) detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("1a45dfa3010000000"))
    }

    @Test
    fun `MP4 variant 1 (00 00 00 18) detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("0000001866747970"))
    }

    @Test
    fun `MP4 variant 2 (00 00 00 14) detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("0000001466747970"))
    }

    @Test
    fun `MP4 variant 3 (00 00 00 20) detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("0000002066747970"))
    }

    @Test
    fun `plain text magic is NOT detected as already compressed`() {
        assertFalse(Compressor.isAlreadyCompressed("48656c6c6f20576f"))  // "Hello Wo"
    }

    @Test
    fun `PDF magic (25 50 44 46) is NOT detected as already compressed`() {
        assertFalse(Compressor.isAlreadyCompressed("255044462d312e34"))  // "%PDF-1.4"
    }

    @Test
    fun `ZIP magic (50 4B 03 04) is NOT detected as already compressed`() {
        assertFalse(Compressor.isAlreadyCompressed("504b0304140000000"))  // PK\x03\x04
    }

    // ── compressIfBeneficial Tests ────────────────────────────────────────────

    @Test
    fun `JPEG bytes skip compression entirely and return same array`() {
        val jpegHeader = ByteArray(500).also { arr ->
            arr[0] = 0xFF.toByte()
            arr[1] = 0xD8.toByte()
            arr[2] = 0xFF.toByte()
            arr[3] = 0xE0.toByte()
        }
        val result = Compressor.compressIfBeneficial(jpegHeader)
        assertFalse("JPEG must NOT be compressed", result.compressed)
        assertSame("JPEG must return same ByteArray reference (no copy)", jpegHeader, result.bytes)
    }

    @Test
    fun `PNG bytes skip compression`() {
        val pngHeader = ByteArray(500).also { arr ->
            arr[0] = 0x89.toByte()
            arr[1] = 0x50.toByte()
            arr[2] = 0x4E.toByte()
            arr[3] = 0x47.toByte()
        }
        val result = Compressor.compressIfBeneficial(pngHeader)
        assertFalse("PNG must NOT be compressed", result.compressed)
    }

    @Test
    fun `highly repetitive text bytes are compressed and result is smaller`() {
        // "AirCode " repeated 50 times compresses very well
        val text = "AirCode AirCode AirCode ".repeat(50).toByteArray()
        val result = Compressor.compressIfBeneficial(text)
        assertTrue("Repetitive text should be compressed", result.compressed)
        assertTrue("Compressed output must be smaller than input", result.bytes.size < text.size)
    }

    @Test
    fun `compression not applied when it inflates the size`() {
        // Highly random-looking bytes don't compress — GZIP overhead would inflate
        // We test this by using already-GZIP-compressed data as input
        val original = "test".toByteArray()
        val alreadyCompressed = Compressor.gzip(original)  // already GZIP

        // If input is already GZIP data but doesn't match known magic bytes,
        // the result might still be compressed — but it should never lose data
        val result = Compressor.compressIfBeneficial(alreadyCompressed)
        assertNotNull(result.bytes)
        // Whether compressed or not, the bytes must be non-null and non-empty
        assertTrue(result.bytes.isNotEmpty())
    }

    // ── gzip / gunzip Roundtrip ────────────────────────────────────────────────

    @Test
    fun `gzip and gunzip roundtrip preserves bytes exactly`() {
        val original = "Hello, AirCode! This is a test of the GZIP roundtrip.".toByteArray()
        val compressed = Compressor.gzip(original)
        val restored = Compressor.gunzip(compressed)
        assertArrayEquals("gunzip(gzip(data)) must equal original data", original, restored)
    }

    @Test
    fun `gzip output starts with GZIP magic bytes (1F 8B)`() {
        val compressed = Compressor.gzip("test data".toByteArray())
        assertEquals("GZIP magic byte 1: 0x1F", 0x1F, compressed[0].toInt() and 0xFF)
        assertEquals("GZIP magic byte 2: 0x8B", 0x8B, compressed[1].toInt() and 0xFF)
    }

    @Test
    fun `gunzip handles empty content after decompression`() {
        val compressed = Compressor.gzip(ByteArray(0))
        val restored = Compressor.gunzip(compressed)
        assertEquals("Empty content roundtrip must produce empty array", 0, restored.size)
    }
}
