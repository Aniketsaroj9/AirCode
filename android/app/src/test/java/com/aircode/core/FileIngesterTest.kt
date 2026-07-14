package com.aircode.core

import org.junit.Assert.*
import org.junit.Test

/**
 * Unit tests for the FileIngester pipeline logic.
 *
 * ContentResolver-dependent paths require Android instrumented tests (Phase 5+).
 * These JVM unit tests exercise the core pipeline (compression → chunking → session)
 * via a test helper [ingestBytes] that bypasses the ContentResolver layer.
 */
class FileIngesterTest {

    /**
     * Test-accessible pipeline overload. Bypasses ContentResolver and takes
     * raw bytes directly — mirrors what FileIngester.ingest() does after loading.
     */
    private fun ingestBytes(
        rawBytes: ByteArray,
        fileName: String,
        sessionId: String = "test-session-uuid"
    ): com.aircode.data.TransferSession {
        val sha256 = sha256Hex(rawBytes)
        val compressResult = Compressor.compressIfBeneficial(rawBytes)
        val chunks = Chunker.createChunks(
            fileBytes = compressResult.bytes,
            chunkSize = 1200,
            isCompressed = compressResult.compressed,
            sessionId = sessionId,
            fileName = fileName,
            sha256Hash = sha256
        )
        return com.aircode.data.TransferSession(
            sessionId = sessionId,
            fileName = fileName,
            originalSizeBytes = rawBytes.size,
            isCompressed = compressResult.compressed,
            sha256Hex = sha256,
            totalChunks = chunks.size,
            chunks = chunks
        )
    }

    // ── Basic Pipeline Tests ──────────────────────────────────────────────────

    @Test
    fun `pipeline produces correct structure for small file`() {
        val content = "Hello, AirCode! ".repeat(10).toByteArray()
        val session = ingestBytes(content, "hello.txt")

        // Must have at least 2 chunks: 1 manifest + >= 1 data
        assertTrue("Must have >= 2 chunks (manifest + data)", session.totalChunks >= 2)
        assertEquals("totalChunks field must match chunks list size",
            session.totalChunks, session.chunks.size)
    }

    @Test
    fun `pipeline populates all TransferSession fields correctly`() {
        val content = "test content".toByteArray()
        val session = ingestBytes(content, "myfile.txt", "explicit-session-id")

        assertEquals("explicit-session-id", session.sessionId)
        assertEquals("myfile.txt", session.fileName)
        assertEquals(content.size, session.originalSizeBytes)
        assertFalse("SHA-256 hex must not be empty", session.sha256Hex.isEmpty())
        assertEquals("SHA-256 must be 64 chars", 64, session.sha256Hex.length)
    }

    // ── Compression Tests ────────────────────────────────────────────────────

    @Test
    fun `pipeline sets isCompressed=false for JPEG magic bytes`() {
        // JPEG header bytes — should skip compression entirely
        val jpegBytes = ByteArray(500).also { arr ->
            arr[0] = 0xFF.toByte()
            arr[1] = 0xD8.toByte()
            arr[2] = 0xFF.toByte()
        }
        val session = ingestBytes(jpegBytes, "photo.jpg")
        assertFalse("JPEG pipeline must not compress", session.isCompressed)
    }

    @Test
    fun `pipeline sets isCompressed=true for compressible text`() {
        // Highly repetitive text compresses very well
        val textBytes = "The quick brown fox jumped over. ".repeat(100).toByteArray()
        val session = ingestBytes(textBytes, "story.txt")
        assertTrue("Repetitive text pipeline should compress", session.isCompressed)
    }

    @Test
    fun `pipeline sets isCompressed=false for PNG magic bytes`() {
        val pngBytes = ByteArray(500).also { arr ->
            arr[0] = 0x89.toByte()
            arr[1] = 0x50.toByte()  // P
            arr[2] = 0x4E.toByte()  // N
            arr[3] = 0x47.toByte()  // G
        }
        val session = ingestBytes(pngBytes, "image.png")
        assertFalse("PNG pipeline must not compress", session.isCompressed)
    }

    // ── SHA-256 Tests ─────────────────────────────────────────────────────────

    @Test
    fun `sha256Hex in session is computed from original bytes not compressed bytes`() {
        // Verify sha256 is of rawBytes, not processedBytes
        val original = "Hello, SHA-256 test content! ".repeat(20).toByteArray()
        val expectedSha = sha256Hex(original)
        val session = ingestBytes(original, "test.txt")

        assertEquals(
            "SHA-256 must be hash of ORIGINAL bytes (not compressed)",
            expectedSha,
            session.sha256Hex
        )
    }

    // ── Chunk Count Tests ────────────────────────────────────────────────────

    @Test
    fun `large file creates proportional chunk count`() {
        // 50KB of text should create several chunks with 1200-byte payload size
        val largeText = "X".repeat(50 * 1024).toByteArray()
        val session = ingestBytes(largeText, "large.txt")
        // Base64 of 50KB ≈ 68K chars, 68K / 1200 ≈ 57 data chunks + 1 manifest = 58+
        assertTrue("50KB file must produce many chunks (> 50)", session.totalChunks > 50)
    }

    @Test
    fun `chunk count equals totalChunks field`() {
        val content = "chunk count test ".repeat(30).toByteArray()
        val session = ingestBytes(content, "test.txt")
        assertEquals(
            "chunks list size must equal totalChunks field",
            session.totalChunks,
            session.chunks.size
        )
    }

    @Test
    fun `chunk at index 0 is always the manifest frame`() {
        val content = "sample file for manifest test".toByteArray()
        val session = ingestBytes(content, "sample.txt")

        // Manifest chunk (index 0) has FLAG_MANIFEST (0x10) set in byte 4
        val manifestBase64 = session.chunks[0]
        val manifestPacket = android.util.Base64.decode(manifestBase64, android.util.Base64.NO_WRAP)
        val flags = manifestPacket[4].toInt() and 0xFF
        assertTrue("Chunk 0 must be manifest frame (FLAG_MANIFEST 0x10 set)",
            flags and 0x10 != 0)
    }

    // ── File Name Tests ───────────────────────────────────────────────────────

    @Test
    fun `pipeline preserves exact file name in session`() {
        val session = ingestBytes("content".toByteArray(), "my_special_file.pdf")
        assertEquals("my_special_file.pdf", session.fileName)
    }

    @Test
    fun `pipeline handles file names with special characters`() {
        val session = ingestBytes("content".toByteArray(), "résumé (2024).docx")
        assertEquals("résumé (2024).docx", session.fileName)
    }
}
