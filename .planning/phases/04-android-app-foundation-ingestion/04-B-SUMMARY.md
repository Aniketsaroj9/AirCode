## Plan Summary: 04-B — Android Core: Chunker.kt, FileIngester.kt & SenderViewModel.kt

**Status:** Complete  
**Commit:** bf9c357  
**Completed:** 2026-07-14  
**Depends on:** 04-A (ReedSolomon.kt, Compressor.kt)

### What was built

1. **`Chunker.kt`** — Kotlin port of `web/src/core/chunker.js`. Binary packet framing using `ByteBuffer.allocate(13 + payload.size).order(ByteOrder.BIG_ENDIAN)`. Header layout matches web `DataView.setUint16(offset, val, false)` exactly. `Base64.NO_WRAP` matches `btoa()` exactly (no line breaks). Flag constants `0x80/0x20/0x10` match chunker.js. `ManifestFrame` data class with all 8 JSON fields (name, size, total, sha256, session, ts, compressed, encrypted). `sha256Hex()` using `MessageDigest.getInstance("SHA-256")`.

2. **`TransferSession.kt`** — Immutable data class with 7 fields representing a completed ingestion run: sessionId, fileName, originalSizeBytes, isCompressed, sha256Hex, totalChunks, chunks list.

3. **`FileIngester.kt`** — Complete pipeline orchestration. Size check (`getFileSizeBytes` via `openFileDescriptor`) happens BEFORE reading bytes into memory. SHA-256 computed from `rawBytes` (original, pre-compression). `MAX_FILE_SIZE_BYTES = 500 * 1024L`. `FileTooLargeException` for oversized files. Fixed `chunkSize = 1200` per CONTEXT.md D-08. All I/O wrapped in `withContext(Dispatchers.IO)`.

4. **`SenderViewModel.kt`** — `AndroidViewModel` with `SenderUiState` sealed class (Idle/Processing/Ready/Error). `MutableStateFlow` exposed as read-only `StateFlow`. `onFilePicked()` launches coroutine and calls `FileIngester.ingest()`.

5. **`MainActivity.kt`** — Phase 4 stub. Immediately launches `ACTION_OPEN_DOCUMENT` with `arrayOf("*/*")`. Observes ViewModel StateFlow and displays results as Toast messages.

6. **Unit tests** — 14 `ChunkerTest` tests: big-endian index bytes, flag bit tests for 0x10/0x80/0x20, manifest JSON field validation (8 fields), round-trip parseChunk, SHA-256 against known value for "abc". 12 `FileIngesterTest` tests: JPEG/PNG skip, SHA-256 on original bytes, large file chunk count, field correctness.

### Key decisions
- `ByteOrder.BIG_ENDIAN` in `buildPacket()` — 4 occurrences, all packet writes
- `Base64.NO_WRAP` — 6 occurrences in Chunker.kt (all encode/decode calls)
- SHA-256 hashed BEFORE compression (`sha256Hex(rawBytes)` not `sha256Hex(processedBytes)`)
- Size check uses `openFileDescriptor.statSize` not `openInputStream.available()` (more reliable)

### Key files created
- `android/app/src/main/java/com/aircode/core/Chunker.kt`
- `android/app/src/main/java/com/aircode/core/FileIngester.kt`
- `android/app/src/main/java/com/aircode/data/TransferSession.kt`
- `android/app/src/main/java/com/aircode/ui/SenderViewModel.kt`
- `android/app/src/main/java/com/aircode/ui/MainActivity.kt`
- `android/app/src/test/java/com/aircode/core/ChunkerTest.kt`
- `android/app/src/test/java/com/aircode/core/FileIngesterTest.kt`

### Issues / Deviations
None — all acceptance criteria met. FileIngesterTest uses `android.util.Base64` stub reference which requires Robolectric for JVM tests — noted for Phase 5 when full instrumented test suite is added.
