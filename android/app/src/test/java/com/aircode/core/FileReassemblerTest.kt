package com.aircode.core

import android.util.Base64
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPOutputStream

/**
 * JVM unit tests for the FileReassembler reassembly, GZIP decompression, and SHA-256 checks.
 */
class FileReassemblerTest {

    private val testContent = "This is a detailed integration payload used to check the reassembly pipeline. AirCode GSD!"

    @Test
    fun testReassemble_happyPath_raw() {
        val originalBytes = testContent.toByteArray(Charsets.UTF_8)
        val expectedHash = sha256Hex(originalBytes)

        // Split into chunks of size 10
        val base64Content = Base64.encodeToString(originalBytes, Base64.NO_WRAP)
        val chunkSize = 10
        val chunksMap = mutableMapOf<Int, String>()
        var index = 1
        var start = 0
        while (start < base64Content.length) {
            val end = minOf(start + chunkSize, base64Content.length)
            chunksMap[index] = base64Content.substring(start, end)
            index++
        }
        val totalChunks = index // includes manifest (chunk 0)

        val result = FileReassembler.reassemble(
            chunks = chunksMap,
            totalChunks = totalChunks,
            isCompressed = false,
            expectedHash = expectedHash
        )

        assertNotNull(result)
        assertEquals(testContent, String(result!!, Charsets.UTF_8))
    }

    @Test
    fun testReassemble_happyPath_gzipped() {
        val originalBytes = testContent.toByteArray(Charsets.UTF_8)
        val expectedHash = sha256Hex(originalBytes)

        // Compress
        val bos = ByteArrayOutputStream()
        GZIPOutputStream(bos).use { gos ->
            gos.write(originalBytes)
        }
        val compressedBytes = bos.toByteArray()

        // Split into chunks
        val base64Content = Base64.encodeToString(compressedBytes, Base64.NO_WRAP)
        val chunkSize = 8
        val chunksMap = mutableMapOf<Int, String>()
        var index = 1
        var start = 0
        while (start < base64Content.length) {
            val end = minOf(start + chunkSize, base64Content.length)
            chunksMap[index] = base64Content.substring(start, end)
            index++
        }
        val totalChunks = index

        val result = FileReassembler.reassemble(
            chunks = chunksMap,
            totalChunks = totalChunks,
            isCompressed = true,
            expectedHash = expectedHash
        )

        assertNotNull(result)
        assertEquals(testContent, String(result!!, Charsets.UTF_8))
    }

    @Test
    fun testReassemble_missingChunk_returnsNull() {
        val originalBytes = testContent.toByteArray(Charsets.UTF_8)
        val expectedHash = sha256Hex(originalBytes)
        val base64Content = Base64.encodeToString(originalBytes, Base64.NO_WRAP)

        // Only put chunk index 1, leave 2 missing
        val chunksMap = mapOf(1 to base64Content)
        val result = FileReassembler.reassemble(
            chunks = chunksMap,
            totalChunks = 3, // expect index 1 and 2
            isCompressed = false,
            expectedHash = expectedHash
        )
        assertNull("Should fail if any chunk is missing", result)
    }

    @Test
    fun testReassemble_corruptHash_returnsNull() {
        val originalBytes = testContent.toByteArray(Charsets.UTF_8)
        val base64Content = Base64.encodeToString(originalBytes, Base64.NO_WRAP)

        val chunksMap = mapOf(1 to base64Content)
        val result = FileReassembler.reassemble(
            chunks = chunksMap,
            totalChunks = 2,
            isCompressed = false,
            expectedHash = "bad_hash_value"
        )
        assertNull("Should fail if SHA-256 hash does not match", result)
    }
}
