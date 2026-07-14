package com.aircode.core

import android.content.ContentResolver
import android.net.Uri
import com.aircode.data.TransferSession
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.IOException
import java.util.UUID

/** Maximum file size in bytes (500 KB per CONTEXT.md D-02/D-03). */
const val MAX_FILE_SIZE_BYTES = 500 * 1024L

/** Thrown when the selected file exceeds the 500KB maximum. */
class FileTooLargeException(message: String) : IOException(message)

/**
 * Orchestrates the full byte pipeline for file sending:
 *   ContentResolver → size check → read bytes → SHA-256 → magic detection
 *   → conditional GZIP compression → chunk framing → RS encoding → TransferSession
 *
 * All disk I/O is performed on Dispatchers.IO via suspend functions.
 * Call [ingest] from a ViewModel coroutine scope.
 */
class FileIngester(private val contentResolver: ContentResolver) {

    /**
     * Ingests the file at [uri] through the complete pipeline.
     *
     * Steps mirror the web client's pipeline:
     *   1. Size check (BEFORE loading bytes into memory) — reject if > 500KB
     *   2. Read raw bytes from ContentResolver
     *   3. Compute SHA-256 of ORIGINAL bytes (before any compression)
     *   4. Detect magic bytes and conditionally apply GZIPOutputStream
     *   5. Split into 1200-byte chunks with big-endian 13-byte binary headers
     *   6. RS-encode each chunk with 8 parity bytes
     *
     * @param uri         Content URI from ACTION_OPEN_DOCUMENT intent result
     * @param fileName    Display name of the file (from OpenableColumns.DISPLAY_NAME)
     * @return            Completed TransferSession ready for QR animation
     * @throws FileTooLargeException if file exceeds MAX_FILE_SIZE_BYTES
     * @throws IOException on any file read failure
     */
    suspend fun ingest(uri: Uri, fileName: String): TransferSession =
        withContext(Dispatchers.IO) {

            // ── Step 1: Size check BEFORE reading full bytes ─────────────────
            // Uses ParcelFileDescriptor.statSize — reads file metadata only,
            // does NOT load file content into memory
            val fileSizeBytes = getFileSizeBytes(uri)
            if (fileSizeBytes > MAX_FILE_SIZE_BYTES) {
                throw FileTooLargeException(
                    "File '$fileName' is ${fileSizeBytes / 1024}KB. " +
                    "Maximum allowed is 500KB. Please choose a smaller file."
                )
            }

            // ── Step 2: Read raw bytes ───────────────────────────────────────
            val rawBytes: ByteArray = contentResolver.openInputStream(uri)?.use { stream ->
                stream.readBytes()
            } ?: throw IOException("Cannot open file stream for URI: $uri")

            // ── Step 3: SHA-256 of ORIGINAL bytes (before compression) ────────
            // IMPORTANT: must be computed from rawBytes, NOT processedBytes
            // The receiver verifies this hash after decompressing back to rawBytes
            val sha256 = sha256Hex(rawBytes)

            // ── Step 4: Conditional GZIP compression ─────────────────────────
            val compressResult = Compressor.compressIfBeneficial(rawBytes)
            val processedBytes = compressResult.bytes
            val isCompressed = compressResult.compressed

            // ── Step 5+6: Chunk framing + RS encoding ─────────────────────────
            val sessionId = UUID.randomUUID().toString()
            val chunks = Chunker.createChunks(
                fileBytes = processedBytes,
                chunkSize = 1200,           // Fixed per CONTEXT.md D-08; adaptive in Phase 6
                isCompressed = isCompressed,
                sessionId = sessionId,
                fileName = fileName,
                sha256Hash = sha256
            )

            TransferSession(
                sessionId = sessionId,
                fileName = fileName,
                originalSizeBytes = rawBytes.size,
                isCompressed = isCompressed,
                sha256Hex = sha256,
                totalChunks = chunks.size,
                chunks = chunks
            )
        }

    /**
     * Returns the file size in bytes without loading the full content into memory.
     * Uses [android.os.ParcelFileDescriptor.statSize] — a metadata-only read.
     *
     * Returns -1 if the size cannot be determined (e.g., for streaming URIs).
     */
    private fun getFileSizeBytes(uri: Uri): Long {
        return contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
            pfd.statSize
        } ?: -1L
    }
}
