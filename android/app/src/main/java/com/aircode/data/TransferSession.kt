package com.aircode.data

/**
 * Immutable result of a completed file ingestion and chunking pipeline.
 *
 * Produced by FileIngester.ingest() and consumed by SenderViewModel to
 * drive the QR animation display (Phase 5).
 *
 * @param sessionId         UUID v4 for this transfer session (shared with receiver)
 * @param fileName          Original file name as selected by the user
 * @param originalSizeBytes Size of the original file bytes BEFORE compression
 * @param isCompressed      Whether the file bytes were GZIP-compressed
 * @param sha256Hex         Hex SHA-256 of the original (pre-compression) file bytes
 * @param totalChunks       Total number of chunks including the manifest frame (chunk 0)
 * @param chunks            Base64-encoded packet strings; index 0 = manifest frame
 */
data class TransferSession(
    val sessionId: String,
    val fileName: String,
    val originalSizeBytes: Int,
    val isCompressed: Boolean,
    val sha256Hex: String,
    val totalChunks: Int,
    val chunks: List<String>
)
