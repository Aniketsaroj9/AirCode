package com.aircode.core

import android.util.Base64
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.util.zip.GZIPInputStream

/**
 * Byte-level file reassembly and verification engine.
 */
object FileReassembler {

    /**
     * Stitches chunks, decodes Base64, decompresses GZIP (if compressed), and verifies SHA-256.
     *
     * @param chunks       Map of index -> base64 payload strings (indices 1..total-1)
     * @param totalChunks  Expected total chunks including manifest (chunk 0)
     * @param isCompressed Whether file bytes are GZip compressed
     * @param expectedHash Hex SHA-256 hash of the original file bytes
     * @return             Decompressed and validated raw file bytes, or null on error
     */
    fun reassemble(
        chunks: Map<Int, String>,
        totalChunks: Int,
        isCompressed: Boolean,
        expectedHash: String
    ): ByteArray? {
        return try {
            // Verify we have all required chunks from 1 up to totalChunks - 1
            for (i in 1 until totalChunks) {
                if (!chunks.containsKey(i)) {
                    return null // Missing chunk
                }
            }

            // Step 1: Stitch Base64 string chunks in order
            val combinedBase64 = StringBuilder()
            for (i in 1 until totalChunks) {
                combinedBase64.append(chunks[i])
            }

            // Step 2: Decode Base64 payload back to bytes
            val compressedBytes = Base64.decode(combinedBase64.toString(), Base64.NO_WRAP)

            // Step 3: Decompress GZIP if enabled
            val fileBytes = if (isCompressed) {
                decompressGzip(compressedBytes)
            } else {
                compressedBytes
            }

            // Step 4: Verify SHA-256 integrity hash
            val actualHash = sha256Hex(fileBytes)
            if (actualHash != expectedHash) {
                throw SecurityException("SHA-256 check failed: original=$expectedHash, actual=$actualHash")
            }

            fileBytes
        } catch (e: Exception) {
            e.printStackTrace()
            null
        }
    }

    /**
     * Decompresses GZIP bytes back to raw original bytes using standard Java GZIPInputStream.
     */
    private fun decompressGzip(compressedBytes: ByteArray): ByteArray {
        val bis = ByteArrayInputStream(compressedBytes)
        val gis = GZIPInputStream(bis)
        val bos = ByteArrayOutputStream()
        val buffer = ByteArray(1024)
        var len: Int
        while (gis.read(buffer).also { len = it } > 0) {
            bos.write(buffer, 0, len)
        }
        gis.close()
        return bos.toByteArray()
    }
}
