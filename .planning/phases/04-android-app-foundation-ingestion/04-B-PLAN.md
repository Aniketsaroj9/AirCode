---
plan: 04-B
phase: 4
wave: 2
title: "Android Core: Chunker.kt, FileIngester.kt & SenderViewModel.kt"
requirements_addressed: [AND-CHUNK, AND-INGEST]
depends_on: [04-A]
files_modified:
  - android/app/src/main/java/com/aircode/core/Chunker.kt
  - android/app/src/main/java/com/aircode/core/FileIngester.kt
  - android/app/src/main/java/com/aircode/data/TransferSession.kt
  - android/app/src/main/java/com/aircode/ui/SenderViewModel.kt
  - android/app/src/main/java/com/aircode/ui/MainActivity.kt
  - android/app/src/test/java/com/aircode/core/ChunkerTest.kt
  - android/app/src/test/java/com/aircode/core/FileIngesterTest.kt
autonomous: true
---

<objective>
Implement the complete byte pipeline orchestration: Chunker.kt (binary packet framing), FileIngester.kt (file reading + magic detection + compression + chunking orchestration), TransferSession.kt (data model), and SenderViewModel.kt (wires the file picker ActivityResult to the ingestion pipeline). Depends on Plan A (ReedSolomon.kt + Compressor.kt).
</objective>

<must_haves>
- Chunker.createChunks() produces packets with exactly 13-byte big-endian binary headers
- Header byte 0-1 = chunkIndex (uint16 big-endian), bytes 2-3 = totalChunks (uint16 big-endian), byte 4 = flags, bytes 5-12 = RS parity
- Manifest frame (chunk 0) contains valid JSON Base64 payload with all 8 required fields
- FileIngester rejects files > 500KB with a descriptive exception before reading bytes
- SenderViewModel exposes file selection and chunk list via StateFlow
- All unit tests pass
</must_haves>

---

## Task B1: Implement Chunker.kt

<read_first>
- web/src/core/chunker.js  ← SOURCE OF TRUTH — read createChunks() and parseChunk() line by line
- android/app/src/main/java/com/aircode/core/ReedSolomon.kt  ← dependency from Plan A
- .planning/phases/04-android-app-foundation-ingestion/04-CONTEXT.md  ← D-08 (1200 bytes/chunk), flag bit layout
- .planning/phases/04-android-app-foundation-ingestion/04-RESEARCH.md  ← Section 1 (ByteBuffer), Section 7 (manifest JSON)
</read_first>

<action>
Create `android/app/src/main/java/com/aircode/core/Chunker.kt` as a direct port of `web/src/core/chunker.js`.

**Flag constants (must match chunker.js exactly):**
```
FLAG_COMPRESSED = 0x80
FLAG_ENCRYPTED  = 0x40  (always 0 in Phase 4, reserved)
FLAG_LAST       = 0x20
FLAG_MANIFEST   = 0x10
```

**Header layout (13 bytes, big-endian):**
```
[0-1]  chunkIndex  uint16 BE
[2-3]  totalChunks uint16 BE
[4]    flags        uint8
[5-12] RS parity    8 bytes
[13+]  payload      UTF-8 Base64 string bytes
```

**Web payload encoding (must match exactly):**
- Data chunks: payload = Base64(fileBytes).substring(startIdx, endIdx).toByteArray(UTF-8)
- Manifest: payload = Base64(JSON.stringify(manifest)).toByteArray(UTF-8)

```kotlin
package com.aircode.core

import android.util.Base64
import com.google.gson.Gson
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.UUID

// Flag constants — must match web/src/core/chunker.js exactly
private const val FLAG_COMPRESSED: Byte = 0x80.toByte()
private const val FLAG_ENCRYPTED:  Byte = 0x40.toByte()
private const val FLAG_LAST:       Byte = 0x20.toByte()
private const val FLAG_MANIFEST:   Byte = 0x10.toByte()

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

data class ParsedChunk(
    val index: Int,
    val total: Int,
    val flags: Byte,
    val payloadStr: String
)

/**
 * Creates and parses binary QR packets.
 * Ported from web/src/core/chunker.js — binary-compatible with the web client.
 *
 * Chunk format: [2B index][2B total][1B flags][8B RS parity][payload bytes]
 * All multi-byte fields are BIG-ENDIAN.
 */
object Chunker {

    private val gson = Gson()

    /**
     * Splits [fileBytes] into Base64-encoded binary packets ready for QR display.
     *
     * @param fileBytes   Processed file bytes (compressed or raw)
     * @param chunkSize   Payload size in bytes per chunk (default 1200 per CONTEXT.md D-08)
     * @param isCompressed Whether fileBytes have been GZipped
     * @param sessionId   UUID for this transfer session
     * @param fileName    Original file name
     * @param sha256Hash  Hex SHA-256 of the original pre-compression bytes
     * @return List of Base64-encoded packet strings (index 0 = manifest frame)
     */
    fun createChunks(
        fileBytes: ByteArray,
        chunkSize: Int = 1200,
        isCompressed: Boolean,
        sessionId: String,
        fileName: String,
        sha256Hash: String
    ): List<String> {
        // Encode file bytes as Base64 string (mirrors: bytesToBase64 in chunker.js)
        val fileBase64 = Base64.encodeToString(fileBytes, Base64.NO_WRAP)
        val totalDataChunks = Math.ceil(fileBase64.length.toDouble() / chunkSize).toInt()
        val totalChunks = totalDataChunks + 1  // +1 for manifest chunk

        val chunks = mutableListOf<String>()

        // ── 1. Manifest Chunk (index 0) ──────────────────────────────────────
        val manifest = ManifestFrame(
            name = fileName,
            size = fileBytes.size,
            total = totalChunks,
            sha256 = sha256Hash,
            session = sessionId,
            ts = System.currentTimeMillis(),
            compressed = isCompressed
        )

        // Matches web: btoa(JSON.stringify(manifest)) then TextEncoder.encode()
        val manifestJson = gson.toJson(manifest)
        val manifestBase64 = Base64.encodeToString(
            manifestJson.toByteArray(Charsets.UTF_8), Base64.NO_WRAP
        )
        val manifestPayloadBytes = manifestBase64.toByteArray(Charsets.UTF_8)

        var manifestFlags = FLAG_MANIFEST.toInt()
        if (isCompressed) manifestFlags = manifestFlags or FLAG_COMPRESSED.toInt()
        if (totalChunks == 1) manifestFlags = manifestFlags or FLAG_LAST.toInt()

        val manifestParity = ReedSolomon.rsEncode(manifestPayloadBytes)
        chunks.add(buildPacket(0, totalChunks, manifestFlags.toByte(), manifestParity, manifestPayloadBytes))

        // ── 2. Data Chunks (index 1..N) ──────────────────────────────────────
        for (i in 1..totalDataChunks) {
            val startIdx = (i - 1) * chunkSize
            val endIdx = minOf(startIdx + chunkSize, fileBase64.length)
            val sliceStr = fileBase64.substring(startIdx, endIdx)
            val payloadBytes = sliceStr.toByteArray(Charsets.UTF_8)

            var flags = 0
            if (isCompressed) flags = flags or FLAG_COMPRESSED.toInt()
            if (i == totalDataChunks) flags = flags or FLAG_LAST.toInt()

            val parity = ReedSolomon.rsEncode(payloadBytes)
            chunks.add(buildPacket(i, totalChunks, flags.toByte(), parity, payloadBytes))
        }

        return chunks
    }

    /**
     * Builds a Base64-encoded binary packet with a 13-byte big-endian header.
     *
     * Header layout (matches DataView in chunker.js):
     *  [0-1]  chunkIndex  uint16 BIG-ENDIAN
     *  [2-3]  totalChunks uint16 BIG-ENDIAN
     *  [4]    flags       uint8
     *  [5-12] RS parity   8 bytes
     *  [13+]  payload
     */
    private fun buildPacket(
        chunkIndex: Int,
        totalChunks: Int,
        flags: Byte,
        parity: ByteArray,
        payload: ByteArray
    ): String {
        val packet = ByteBuffer.allocate(13 + payload.size)
            .order(ByteOrder.BIG_ENDIAN)
        packet.putShort(chunkIndex.toShort())   // bytes 0-1, big-endian uint16
        packet.putShort(totalChunks.toShort())  // bytes 2-3, big-endian uint16
        packet.put(flags)                        // byte 4
        packet.put(parity)                       // bytes 5-12 (8 bytes)
        packet.put(payload)                      // bytes 13+
        return Base64.encodeToString(packet.array(), Base64.NO_WRAP)
    }

    /**
     * Parses and Reed-Solomon error-corrects a Base64-encoded binary packet.
     * Matches parseChunk() in web/src/core/chunker.js.
     */
    fun parseChunk(base64Packet: String): ParsedChunk {
        val packetBytes = Base64.decode(base64Packet, Base64.NO_WRAP)
        require(packetBytes.size >= 13) { "Invalid packet: too short to contain header" }

        val buf = ByteBuffer.wrap(packetBytes).order(ByteOrder.BIG_ENDIAN)
        val index = buf.short.toInt() and 0xFFFF       // uint16 big-endian
        val total = buf.short.toInt() and 0xFFFF       // uint16 big-endian
        val flags = buf.get()
        val parity = ByteArray(8).also { buf.get(it) }  // bytes 5-12
        val payload = packetBytes.copyOfRange(13, packetBytes.size)

        // Reed-Solomon error correction
        val correctedPayload = ReedSolomon.rsDecode(payload, parity)
        val payloadStr = correctedPayload.toString(Charsets.UTF_8)

        return ParsedChunk(index, total, flags, payloadStr)
    }
}

/** Computes the hex SHA-256 digest of [bytes]. */
fun sha256Hex(bytes: ByteArray): String {
    val digest = MessageDigest.getInstance("SHA-256")
    return digest.digest(bytes).joinToString("") { "%02x".format(it.toInt() and 0xFF) }
}
```
</action>

<acceptance_criteria>
- `android/app/src/main/java/com/aircode/core/Chunker.kt` exists
- File contains `ByteOrder.BIG_ENDIAN` in `buildPacket`
- File contains `packet.putShort(chunkIndex.toShort())` and `packet.putShort(totalChunks.toShort())`
- File contains `Base64.NO_WRAP` in both encode and decode calls
- Flag constants match exactly: `0x80`, `0x40`, `0x20`, `0x10`
- `parseChunk` function exists and calls `ReedSolomon.rsDecode`
- `ManifestFrame` data class has all 8 fields: name, size, total, sha256, session, ts, compressed, encrypted
- `sha256Hex` function uses `MessageDigest.getInstance("SHA-256")`
</acceptance_criteria>

---

## Task B2: Implement FileIngester.kt & TransferSession.kt

<read_first>
- android/app/src/main/java/com/aircode/core/Chunker.kt  ← just written, use createChunks()
- android/app/src/main/java/com/aircode/core/Compressor.kt  ← from Plan A, use compressIfBeneficial()
- .planning/phases/04-android-app-foundation-ingestion/04-CONTEXT.md  ← D-02 (500KB limit), D-03 (size check before load)
- .planning/phases/04-android-app-foundation-ingestion/04-RESEARCH.md  ← Section 2 (ContentResolver, coroutines)
</read_first>

<action>
Create `android/app/src/main/java/com/aircode/data/TransferSession.kt`:

```kotlin
package com.aircode.data

/**
 * Immutable result of a completed file ingestion and chunking pipeline.
 */
data class TransferSession(
    val sessionId: String,
    val fileName: String,
    val originalSizeBytes: Int,
    val isCompressed: Boolean,
    val sha256Hex: String,
    val totalChunks: Int,
    val chunks: List<String>  // Base64-encoded packet strings, index 0 = manifest
)
```

Create `android/app/src/main/java/com/aircode/core/FileIngester.kt`:

```kotlin
package com.aircode.core

import android.content.ContentResolver
import android.net.Uri
import com.aircode.data.TransferSession
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.IOException
import java.util.UUID

/**
 * Maximum file size in bytes (500 KB).
 * Files exceeding this are rejected before loading into memory.
 */
const val MAX_FILE_SIZE_BYTES = 500 * 1024L  // 500 KB

class FileTooLargeException(message: String) : IOException(message)

/**
 * Orchestrates the full byte-pipeline:
 *   ContentResolver → size check → read bytes → magic detection
 *   → conditional compression → chunking → TransferSession
 *
 * All operations are coroutine-safe and must be called from Dispatchers.IO.
 */
class FileIngester(private val contentResolver: ContentResolver) {

    /**
     * Ingests the file at [uri] through the full pipeline and returns a [TransferSession].
     *
     * @throws FileTooLargeException if file exceeds 500 KB
     * @throws IOException on file read errors
     */
    suspend fun ingest(uri: Uri, fileName: String): TransferSession =
        withContext(Dispatchers.IO) {
            // ── 1. Size check before loading bytes ──────────────────────────
            val fileSizeBytes = getFileSizeBytes(uri)
            if (fileSizeBytes > MAX_FILE_SIZE_BYTES) {
                throw FileTooLargeException(
                    "File '$fileName' is ${fileSizeBytes / 1024}KB — " +
                    "exceeds the 500KB maximum. Choose a smaller file."
                )
            }

            // ── 2. Read raw bytes ────────────────────────────────────────────
            val rawBytes: ByteArray = contentResolver.openInputStream(uri)?.use { stream ->
                stream.readBytes()
            } ?: throw IOException("Cannot open file stream for: $uri")

            // ── 3. SHA-256 of original bytes (before compression) ────────────
            val sha256 = sha256Hex(rawBytes)

            // ── 4. Conditional compression ───────────────────────────────────
            val compressResult = Compressor.compressIfBeneficial(rawBytes)
            val processedBytes = compressResult.bytes
            val isCompressed = compressResult.compressed

            // ── 5. Chunk + RS encode ──────────────────────────────────────────
            val sessionId = UUID.randomUUID().toString()
            val chunks = Chunker.createChunks(
                fileBytes = processedBytes,
                chunkSize = 1200,           // Fixed per CONTEXT.md D-08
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
     * Returns the file size in bytes without loading the full content.
     * Uses ParcelFileDescriptor.statSize for efficiency.
     */
    private fun getFileSizeBytes(uri: Uri): Long {
        return contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
            pfd.statSize
        } ?: -1L
    }
}
```
</action>

<acceptance_criteria>
- `android/app/src/main/java/com/aircode/data/TransferSession.kt` exists with all 7 fields
- `android/app/src/main/java/com/aircode/core/FileIngester.kt` exists
- `FileIngester` contains `const val MAX_FILE_SIZE_BYTES = 500 * 1024L`
- `FileTooLargeException` class is declared
- `ingest()` calls `getFileSizeBytes(uri)` BEFORE calling `openInputStream`
- `ingest()` calls `Compressor.compressIfBeneficial(rawBytes)` 
- `ingest()` calls `sha256Hex(rawBytes)` on the original (pre-compression) bytes
- `ingest()` is a `suspend` function and wraps work in `withContext(Dispatchers.IO)`
- `Chunker.createChunks` is called with `chunkSize = 1200`
</acceptance_criteria>

---

## Task B3: Implement SenderViewModel.kt & MainActivity.kt stub

<read_first>
- android/app/src/main/java/com/aircode/core/FileIngester.kt  ← just written, use ingest()
- android/app/src/main/AndroidManifest.xml  ← check MainActivity registration
- .planning/phases/04-android-app-foundation-ingestion/04-CONTEXT.md  ← D-02 (ACTION_OPEN_DOCUMENT), D-03 (size check)
- .planning/phases/04-android-app-foundation-ingestion/04-RESEARCH.md  ← Section 2 (file picker setup)
</read_first>

<action>
Create `android/app/src/main/java/com/aircode/ui/SenderViewModel.kt`:

```kotlin
package com.aircode.ui

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.aircode.core.FileTooLargeException
import com.aircode.core.FileIngester
import com.aircode.data.TransferSession
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

sealed class SenderUiState {
    object Idle : SenderUiState()
    object Processing : SenderUiState()
    data class Ready(val session: TransferSession) : SenderUiState()
    data class Error(val message: String) : SenderUiState()
}

/**
 * ViewModel for the Sender screen.
 * Wires the file picker ActivityResult to the FileIngester pipeline.
 * Exposes ingestion state as StateFlow for the UI layer (Phase 5 Compose UI).
 */
class SenderViewModel(application: Application) : AndroidViewModel(application) {

    private val fileIngester = FileIngester(application.contentResolver)

    private val _uiState = MutableStateFlow<SenderUiState>(SenderUiState.Idle)
    val uiState: StateFlow<SenderUiState> = _uiState.asStateFlow()

    /**
     * Called when the user picks a file via ACTION_OPEN_DOCUMENT.
     * Triggers the full ingestion pipeline on IO dispatcher.
     */
    fun onFilePicked(uri: Uri, displayName: String) {
        _uiState.value = SenderUiState.Processing
        viewModelScope.launch {
            _uiState.value = try {
                val session = fileIngester.ingest(uri, displayName)
                SenderUiState.Ready(session)
            } catch (e: FileTooLargeException) {
                SenderUiState.Error(e.message ?: "File too large")
            } catch (e: Exception) {
                SenderUiState.Error("Failed to process file: ${e.message}")
            }
        }
    }

    /** Resets state back to Idle (e.g., when user wants to pick a different file). */
    fun reset() {
        _uiState.value = SenderUiState.Idle
    }
}
```

Create `android/app/src/main/java/com/aircode/ui/MainActivity.kt` (stub — full UI in Phase 5):

```kotlin
package com.aircode.ui

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.aircode.core.SenderUiState
import kotlinx.coroutines.launch

/**
 * Main entry point. Hosts file picker logic and observes SenderViewModel.
 * Full Compose UI will replace this stub in Phase 5.
 */
class MainActivity : AppCompatActivity() {

    private val viewModel: SenderViewModel by viewModels()

    private val pickFileLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            val displayName = getDisplayName(uri) ?: uri.lastPathSegment ?: "unknown"
            viewModel.onFilePicked(uri, displayName)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Observe ViewModel state
        lifecycleScope.launch {
            viewModel.uiState.collect { state ->
                when (state) {
                    is SenderUiState.Idle -> { /* waiting for user */ }
                    is SenderUiState.Processing -> {
                        Toast.makeText(this@MainActivity, "Processing file...", Toast.LENGTH_SHORT).show()
                    }
                    is SenderUiState.Ready -> {
                        Toast.makeText(
                            this@MainActivity,
                            "Ready: ${state.session.totalChunks} chunks (Session: ${state.session.sessionId.take(8)}...)",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                    is SenderUiState.Error -> {
                        Toast.makeText(this@MainActivity, "Error: ${state.message}", Toast.LENGTH_LONG).show()
                    }
                }
            }
        }

        // Auto-launch file picker for Phase 4 testing
        pickFileLauncher.launch(arrayOf("*/*"))
    }

    /** Resolves the display name for a content URI using ContentResolver. */
    private fun getDisplayName(uri: Uri): String? {
        return contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor ->
                if (cursor.moveToFirst()) {
                    cursor.getString(cursor.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME))
                } else null
            }
    }
}
```
</action>

<acceptance_criteria>
- `android/app/src/main/java/com/aircode/ui/SenderViewModel.kt` exists
- File contains `sealed class SenderUiState` with Idle, Processing, Ready, Error states
- `SenderViewModel` extends `AndroidViewModel`
- `_uiState` is `MutableStateFlow<SenderUiState>` initialized to `SenderUiState.Idle`
- `onFilePicked` calls `fileIngester.ingest(uri, displayName)` inside a coroutine scope
- `android/app/src/main/java/com/aircode/ui/MainActivity.kt` exists
- `MainActivity` uses `registerForActivityResult(ActivityResultContracts.OpenDocument())` 
- `pickFileLauncher.launch(arrayOf("*/*"))` is called (any file type)
</acceptance_criteria>

---

## Task B4: Write Chunker Unit Tests

<read_first>
- android/app/src/main/java/com/aircode/core/Chunker.kt  ← test this file
- web/src/core/chunker.js  ← verify flag values and header byte positions
- .planning/phases/04-android-app-foundation-ingestion/04-RESEARCH.md  ← Section 8 (test matrix)
</read_first>

<action>
Create `android/app/src/test/java/com/aircode/core/ChunkerTest.kt`:

```kotlin
package com.aircode.core

import android.util.Base64
import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

class ChunkerTest {

    private val sampleSessionId = "test-session-uuid-1234"
    private val sampleFileName = "test.txt"
    private val sampleBytes = "Hello, AirCode! This is a test file content.".toByteArray()

    // ── Header byte layout tests ──────────────────────────────────────────────

    @Test
    fun `manifest chunk has index 0 in bytes 0-1 big-endian`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sha256Hex(sampleBytes)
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
            sha256Hash = sha256Hex(sampleBytes)
        )

        val manifestPacket = Base64.decode(chunks[0], Base64.NO_WRAP)
        val buf = ByteBuffer.wrap(manifestPacket).order(ByteOrder.BIG_ENDIAN)
        buf.short // skip index
        val totalFromHeader = buf.short.toInt() and 0xFFFF
        assertEquals("Header totalChunks must match list size", chunks.size, totalFromHeader)
    }

    @Test
    fun `data chunk index increments correctly in big-endian header`() {
        // Use small chunk size to force multiple chunks
        val largeContent = "A".repeat(5000).toByteArray()
        val chunks = Chunker.createChunks(
            fileBytes = largeContent,
            chunkSize = 100,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sha256Hex(largeContent)
        )

        assertTrue("Must produce multiple chunks", chunks.size > 2)

        for (i in 1 until chunks.size) {
            val packet = Base64.decode(chunks[i], Base64.NO_WRAP)
            val buf = ByteBuffer.wrap(packet).order(ByteOrder.BIG_ENDIAN)
            val index = buf.short.toInt() and 0xFFFF
            assertEquals("Data chunk index must match position", i, index)
        }
    }

    // ── Flag byte tests ───────────────────────────────────────────────────────

    @Test
    fun `manifest flag bit 4 (0x10) is always set`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sha256Hex(sampleBytes)
        )
        val manifestPacket = Base64.decode(chunks[0], Base64.NO_WRAP)
        val flags = manifestPacket[4].toInt() and 0xFF
        assertTrue("Manifest flag 0x10 must be set", flags and 0x10 != 0)
    }

    @Test
    fun `compressed flag bit 7 (0x80) is set when isCompressed=true`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = true,  // Force compressed flag
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sha256Hex(sampleBytes)
        )
        val manifestPacket = Base64.decode(chunks[0], Base64.NO_WRAP)
        val flags = manifestPacket[4].toInt() and 0xFF
        assertTrue("Compressed flag 0x80 must be set", flags and 0x80 != 0)
    }

    @Test
    fun `last chunk flag bit 5 (0x20) is set on final data chunk`() {
        val largeContent = "B".repeat(5000).toByteArray()
        val chunks = Chunker.createChunks(
            fileBytes = largeContent,
            chunkSize = 100,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sha256Hex(largeContent)
        )
        val lastPacket = Base64.decode(chunks.last(), Base64.NO_WRAP)
        val flags = lastPacket[4].toInt() and 0xFF
        assertTrue("Last chunk flag 0x20 must be set on final chunk", flags and 0x20 != 0)
    }

    // ── RS Parity Presence ────────────────────────────────────────────────────

    @Test
    fun `each packet has at least 13 header bytes`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sha256Hex(sampleBytes)
        )
        for (chunk in chunks) {
            val packet = Base64.decode(chunk, Base64.NO_WRAP)
            assertTrue("Every packet must have ≥13 header bytes", packet.size >= 13)
        }
    }

    // ── Manifest JSON Content ────────────────────────────────────────────────

    @Test
    fun `manifest payload decodes to JSON with required fields`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = "abc123"
        )
        val parsed = Chunker.parseChunk(chunks[0])
        // Manifest payload = Base64(JSON) — decode it
        val jsonStr = String(Base64.decode(parsed.payloadStr, Base64.NO_WRAP), Charsets.UTF_8)
        assertTrue("Must contain 'name' field", jsonStr.contains("\"name\""))
        assertTrue("Must contain 'sha256' field", jsonStr.contains("\"sha256\""))
        assertTrue("Must contain 'session' field", jsonStr.contains("\"session\""))
        assertTrue("Must contain 'total' field", jsonStr.contains("\"total\""))
        assertTrue("Must contain 'compressed' field", jsonStr.contains("\"compressed\""))
        assertTrue("Filename must appear in JSON", jsonStr.contains(sampleFileName))
        assertTrue("Session ID must appear in JSON", jsonStr.contains(sampleSessionId))
    }

    // ── Round-Trip Test ────────────────────────────────────────────────────────

    @Test
    fun `parseChunk round-trips createChunks without error`() {
        val chunks = Chunker.createChunks(
            fileBytes = sampleBytes,
            isCompressed = false,
            sessionId = sampleSessionId,
            fileName = sampleFileName,
            sha256Hash = sha256Hex(sampleBytes)
        )
        // Parse all chunks — must not throw
        for (chunk in chunks) {
            val parsed = Chunker.parseChunk(chunk)
            assertEquals("Total must match", chunks.size, parsed.total)
        }
    }
}
```
</action>

<acceptance_criteria>
- `android/app/src/test/java/com/aircode/core/ChunkerTest.kt` exists
- File contains `manifest chunk has index 0 in bytes 0-1 big-endian` test using `ByteOrder.BIG_ENDIAN`
- File contains `compressed flag bit 7 (0x80) is set` test
- File contains `manifest flag bit 4 (0x10) is always set` test
- File contains `last chunk flag bit 5 (0x20) is set` test
- File contains `manifest payload decodes to JSON with required fields` test checking all 5 field names
- File contains round-trip test using both `createChunks` and `parseChunk`
</acceptance_criteria>

---

## Task B5: Write FileIngester Unit Tests

<read_first>
- android/app/src/main/java/com/aircode/core/FileIngester.kt  ← test this file
- android/app/src/main/java/com/aircode/data/TransferSession.kt  ← result type to assert on
</read_first>

<action>
Create `android/app/src/test/java/com/aircode/core/FileIngesterTest.kt`.

Note: `FileIngester` requires a `ContentResolver`. For unit tests, mock it using a fake or use Robolectric. Since this plan targets JVM unit tests (not instrumented tests), create a testable version by extracting the core pipeline as a pure function:

```kotlin
package com.aircode.core

import org.junit.Assert.*
import org.junit.Test

/**
 * Tests the FileIngester pipeline logic using test-accessible overloads.
 * ContentResolver-dependent paths are tested via integration/instrumented tests in Phase 5.
 *
 * These tests call ingestBytes() directly (bypassing ContentResolver) to test
 * the compression + chunking pipeline end-to-end.
 */
class FileIngesterTest {

    /**
     * Test-accessible ingest overload that takes raw bytes directly.
     * This mirrors what FileIngester.ingest() does after ContentResolver loading.
     */
    private fun ingestBytes(
        rawBytes: ByteArray,
        fileName: String,
        sessionId: String = "test-session"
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

    @Test
    fun `pipeline produces correct chunk count for small file`() {
        val content = "Hello, AirCode! ".repeat(10).toByteArray()
        val session = ingestBytes(content, "hello.txt")
        // 1 manifest + ceil(base64Length / 1200) data chunks
        assertTrue("Must have at least 2 chunks (1 manifest + 1 data)", session.totalChunks >= 2)
        assertEquals("totalChunks in session must match chunks list size", session.totalChunks, session.chunks.size)
    }

    @Test
    fun `pipeline sets isCompressed=false for JPEG magic bytes`() {
        val jpegBytes = ByteArray(1000).also { arr ->
            arr[0] = 0xFF.toByte(); arr[1] = 0xD8.toByte(); arr[2] = 0xFF.toByte()
        }
        val session = ingestBytes(jpegBytes, "photo.jpg")
        assertFalse("JPEG pipeline must not compress", session.isCompressed)
    }

    @Test
    fun `pipeline sets isCompressed=true for compressible text`() {
        // Highly repetitive text should compress smaller than raw
        val textBytes = "The quick brown fox ".repeat(100).toByteArray()
        val session = ingestBytes(textBytes, "story.txt")
        assertTrue("Repetitive text pipeline should compress", session.isCompressed)
    }

    @Test
    fun `sha256Hex in session matches original bytes not compressed bytes`() {
        val original = "Hello, SHA-256 test!".toByteArray()
        val expectedSha = sha256Hex(original)
        val session = ingestBytes(original, "test.txt")
        assertEquals("SHA-256 must be of original bytes", expectedSha, session.sha256Hex)
    }

    @Test
    fun `pipeline returns correct filename in session`() {
        val bytes = "content".toByteArray()
        val session = ingestBytes(bytes, "myfile.pdf")
        assertEquals("myfile.pdf", session.fileName)
    }

    @Test
    fun `large file creates proportional chunk count`() {
        // 400KB of text should create many chunks
        val largeBytes = "X".repeat(400 * 1024).toByteArray()
        val session = ingestBytes(largeBytes, "large.txt")
        assertTrue("400KB file must produce many chunks", session.totalChunks > 100)
    }
}
```
</action>

<acceptance_criteria>
- `android/app/src/test/java/com/aircode/core/FileIngesterTest.kt` exists
- File contains `pipeline sets isCompressed=false for JPEG magic bytes` test
- File contains `pipeline sets isCompressed=true for compressible text` test
- File contains `sha256Hex in session matches original bytes not compressed bytes` test
- File contains `large file creates proportional chunk count` test
- File contains `totalChunks in session must match chunks list size` assertion
</acceptance_criteria>

---

<verification>
## Verification

After completing all tasks in this plan:

1. **File existence check:**
   ```powershell
   @(
     "android/app/src/main/java/com/aircode/core/Chunker.kt",
     "android/app/src/main/java/com/aircode/core/FileIngester.kt",
     "android/app/src/main/java/com/aircode/data/TransferSession.kt",
     "android/app/src/main/java/com/aircode/ui/SenderViewModel.kt",
     "android/app/src/main/java/com/aircode/ui/MainActivity.kt",
     "android/app/src/test/java/com/aircode/core/ChunkerTest.kt",
     "android/app/src/test/java/com/aircode/core/FileIngesterTest.kt"
   ) | ForEach-Object { Test-Path $_ }
   ```

2. **BIG_ENDIAN presence in Chunker:**
   ```powershell
   Select-String -Pattern "BIG_ENDIAN" android/app/src/main/java/com/aircode/core/Chunker.kt
   ```

3. **NO_WRAP presence (no line-break Base64):**
   ```powershell
   Select-String -Pattern "NO_WRAP" android/app/src/main/java/com/aircode/core/Chunker.kt
   ```
   Must appear at every Base64 encode/decode call.

4. **500KB limit in FileIngester:**
   ```powershell
   Select-String -Pattern "500 \* 1024" android/app/src/main/java/com/aircode/core/FileIngester.kt
   ```

5. **StateFlow in SenderViewModel:**
   ```powershell
   Select-String -Pattern "StateFlow" android/app/src/main/java/com/aircode/ui/SenderViewModel.kt
   ```

6. **SHA-256 on original bytes (before compression):**
   ```powershell
   Select-String -Pattern "sha256Hex\(rawBytes\)" android/app/src/main/java/com/aircode/core/FileIngester.kt
   ```
   Must appear BEFORE `compressIfBeneficial`.

7. **ManifestFrame has all 8 required fields:**
   ```powershell
   Select-String -Pattern "val name|val size|val total|val sha256|val session|val ts|val compressed|val encrypted" android/app/src/main/java/com/aircode/core/Chunker.kt
   ```
   All 8 must match.
</verification>
