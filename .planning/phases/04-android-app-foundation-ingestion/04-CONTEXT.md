# Phase 04: Android App: Foundation & Ingestion - Context

**Gathered:** 2026-07-14  
**Status:** Ready for planning  
**Source:** Interactive discussion (gsd-discuss-phase 4)

<domain>
## Phase Boundary

Implement the native Kotlin Android byte-level pipeline from file selection through to chunked RS-encoded packets ready for QR display. This includes:
- Android file picker via system intent, reading any file type up to 500KB into a ByteArray.
- File type identification via magic bytes (first 4-8 bytes).
- Conditional GZIPOutputStream compression (skip for compressed media, try-and-pick-smaller for unknowns).
- Splitting bytes into fixed 1200-byte chunks with big-endian binary 13-byte headers.
- Reed-Solomon parity encoding (8 bytes per chunk) ported from the web's GF(256) reedSolomon.js.

</domain>

<decisions>
## Implementation Decisions

### Project Structure
- **D-01 (Module Layout):** Single-module Android project. Packages mirror the web layout:
  - `com.aircode.core` — `Compressor.kt`, `Chunker.kt`, `ReedSolomon.kt`
  - `com.aircode.ui` — `SenderScreen.kt`, `ReceiverScreen.kt`, `SenderViewModel.kt`, `ReceiverViewModel.kt`
  - `com.aircode.data` — `SessionRepository.kt`, `TransferLog.kt`

### File Picker
- **D-02 (System Intent):** Use Android `ACTION_OPEN_DOCUMENT` intent with MIME type `*/*` to allow any file type. Consistent with the web's "any file" goal. Works across Files, Drive, Downloads, and third-party apps.
- **D-03 (Size Validation):** After selecting, read the file size via `ContentResolver` and reject files > 500KB with a Toast/Snackbar error message.

### Compression
- **D-04 (Skip List):** Skip GZip for JPEG, PNG, GIF, WebP, MP4, MKV (inherently compressed). Detected via magic bytes.
- **D-05 (Adaptive Choice):** For unknown file types, compress and keep whichever result is smaller (raw vs compressed).
- **D-06 (Implementation):** Use Java built-in `GZIPOutputStream` — no extra dependency.
- **D-07 (Flags):** Set `flags.is_compressed` bit (Bit 7) in the chunk header accordingly.

### Binary Chunk Header Format (locked from Phase 1)
- `[0-1]`: chunkIndex (uint16, big-endian)
- `[2-3]`: totalChunks (uint16, big-endian)
- `[4]`:   flags byte
  - Bit 7: `is_compressed`
  - Bit 6: `is_encrypted` (false for Phase 4, reserved for later)
  - Bit 5: `is_last_chunk`
  - Bit 4: `is_manifest`
  - Bits 0-3: reserved (0)
- `[5-12]`: Reed-Solomon parity (8 bytes)
- `[13+]`:  payload (Base64-encoded chunk data)
- Use `ByteBuffer` with `ByteOrder.BIG_ENDIAN` for header packing — matches web client's `DataView` big-endian layout.

### Chunk Size
- **D-08 (Fixed for Phase 4):** Fixed 1200 bytes per payload chunk (medium-light default matching the web). Adaptive sizing based on camera feedback will be added in Phase 6 when CameraX is integrated.

### Manifest Frame (locked from Phase 1)
- Frame 0 carries JSON manifest payload:
  ```json
  {
    "name": "filename.ext",
    "size": 102400,
    "total": 120,
    "sha256": "hash_hex",
    "session": "uuid-v4",
    "ts": 1720000000000,
    "compressed": true,
    "encrypted": false
  }
  ```

### Reed-Solomon
- **D-09 (Kotlin Port):** Port the web's `reedSolomon.js` GF(256) implementation to Kotlin manually.
  - This ensures byte-for-byte compatibility between the Android encoder and the web/Android decoder.
  - Critical: the same generator polynomial, GF table, and 8-parity-byte output must be preserved exactly.
  - Source to port: `web/src/core/reedSolomon.js`.
- **D-10 (Parity Count):** 8 parity bytes per chunk, corrects up to 4 byte errors (consistent with Phase 1).

### Agent's Discretion
- Internal helper functions for ByteArray ↔ Base64 conversions.
- Coroutine dispatcher choice for compression and chunking (IO dispatcher on background thread).
- Snackbar vs Dialog for file size rejection UX.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Source to Port
- [web/src/core/reedSolomon.js](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/web/src/core/reedSolomon.js) — GF(256) RS implementation to be ported to Kotlin
- [web/src/core/chunker.js](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/web/src/core/chunker.js) — Chunk framing reference
- [web/src/core/compression.js](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/web/src/core/compression.js) — Compression logic reference

### Specifications and Architecture
- [ARCHITECTURE.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/ARCHITECTURE.md) — Android module structure (Section 6)
- [DATAFLOW.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/DATAFLOW.md) — Exact chunk header byte layout and compression rules
- [TECHSTACK.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/TECHSTACK.md) — Android library choices (ZXing, ML Kit, CameraX, Kotlin Coroutines)
- [MEMORY.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/MEMORY.md) — Naming conventions: chunkIndex, totalChunks, chunkData, chunkSize
- [SECURITY.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/SECURITY.md) — Security layers overview

### Phase Requirements
- `.planning/REQUIREMENTS.md` — AND-INGEST, AND-CHUNK requirements

</canonical_refs>

<specifics>
## Specific Ideas

- The Android `ReedSolomon.kt` port MUST produce identical output to `reedSolomon.js` for the same input — byte-for-byte cross-platform compatibility is non-negotiable for interoperability.
- Use `ByteBuffer.allocate(13 + base64Payload.length).order(ByteOrder.BIG_ENDIAN)` for header packing to guarantee endianness matches the web's `DataView.setUint16(..., false)`.
- File size check MUST happen before reading full bytes into memory (use `ContentResolver.openFileDescriptor` to get size without loading the file).

</specifics>

<deferred>
## Deferred Ideas

- **Adaptive Chunk Sizing (AND-ROI context):** Light-level based 1800/1200/800 byte chunk adaptation deferred to Phase 6 when CameraX integration is active.
- **AES-256-GCM Encryption:** `is_encrypted` flag stays `false` in Phase 4 — encryption deferred to a later security milestone.
- **QR Code Generation (ZXing):** Display of generated QR codes is Phase 5 scope. Phase 4 only produces the raw encoded packets.
- **Session UUID persistence:** For Phase 4, session IDs can be generated fresh per transfer. Persistent session logging is a Phase 7/backend concern.

</deferred>

---
*Phase: 04-android-app-foundation-ingestion*  
*Context gathered: 2026-07-14 via interactive discussion*
