# Phase 01: Foundation & Processing - Context

**Gathered:** 2026-07-14  
**Status:** Ready for planning  
**Source:** PRD Express Path (PRD.md)

<domain>
## Phase Boundary

Implement the core byte transformation layer for file encoding. This includes:
- File selection, reading, and size validation (up to 500KB).
- File type identification using magic bytes (first 4-8 bytes).
- Conditional GZip compression using `fflate` on web and Java `GZIPOutputStream` on Android.
- Splitting raw or compressed bytes into binary packets with a 13-byte header.
- Forward error correction encoding using Reed-Solomon (8 parity bytes per chunk).

</domain>

<decisions>
## Implementation Decisions

### File picker & Ingestion
- **ING-01**: Support selecting files of any type up to 500KB.
- **ING-02**: Read file bytes as `ArrayBuffer` on Web and `ByteArray` on Android.
- Identify file types via magic bytes (first 4-8 bytes of file headers).

### Compression
- **PROC-01**: Skip compression for inherently compressed types (JPEG, PNG, GIF, WebP, MP4, MKV).
- Conditionally apply GZip compression using `fflate` (web) and `GZIPOutputStream` (Android) for text-based files, PDFs, and general documents.
- If file type is unknown, attempt compression and keep whichever is smaller (raw vs compressed).

### Chunking & Formatting
- **PROC-02**: Split files into chunks.
- Build a 13-byte binary header for each chunk with the following layout:
  - `[0-1]`: chunkIndex (uint16, big-endian)
  - `[2-3]`: totalChunks (uint16, big-endian)
  - `[4]`: flags byte
    - Bit 7: `is_compressed`
    - Bit 6: `is_encrypted` (to be used in Phase 2)
    - Bit 5: `is_last_chunk`
    - Bit 4: `is_manifest`
    - Bits 0-3: reserved (set to 0)
  - `[5-12]`: Reed-Solomon parity (8 bytes)
  - `[13+]`: payload (Base64 string)
- Pack metadata into a Manifest Frame (Frame 0) as a JSON payload:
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

### Reed-Solomon Parity
- **PROC-03**: Prepend 8 bytes of Reed-Solomon parity to each chunk payload for forward error correction.
- Parity bytes must enable correcting up to 4 byte errors per chunk.

### the agent's Discretion
- Implementation details of internal helper functions for bitwise operations and array conversions.
- Organization of local module structures in `web/src/core/` and `android/app/src/main/java/com/aircode/core/`.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Specifications and Guidelines
- [PRD.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/PRD.md) — Product Requirements Document
- [ARCHITECTURE.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/ARCHITECTURE.md) — Complete System Architecture
- [DATAFLOW.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/DATAFLOW.md) — Exact data flow, packet byte layouts, and compression rules
- [TECHSTACK.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/TECHSTACK.md) — Rationale for library selections
- [MEMORY.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/MEMORY.md) — Coding conventions and naming rules
- [PROMPT.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/PROMPT.md) — Naming conventions and critical architectural rules

</canonical_refs>

<specifics>
## Specific Ideas

- Follow the naming conventions exactly as specified in [MEMORY.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/MEMORY.md): `chunkIndex`, `totalChunks`, `chunkData`, `chunkSize`.
- Module files: `compression.js`, `chunker.js`, `reedSolomon.js`.

</specifics>

<deferred>
## Deferred Ideas

- **SEC-01, SEC-02, SEC-03 (Encryption & Handshake)**: AES-256-GCM encryption and the key exchange QR handshake are deferred to Phase 2. The manifest encrypted flag will be set to `false` for Phase 1.
- **FLOW-01, FLOW-02 (Flow Control & Recovery)**: Chunk recovery flows and adaptive framerates are deferred to Phase 3.

</deferred>

---
*Phase: 01-foundation-processing*  
*Context gathered: 2026-07-14 via PRD Express Path*
