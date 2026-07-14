# Phase 01: Foundation & Processing - Research

**Researched:** 2026-07-14  
**Domain:** Node.js/Web data processing, compression, and error correction  
**Confidence:** HIGH  

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **File size limit**: 500KB (ING-01).
- **Format**: Read files as `ArrayBuffer` (Web) / `ByteArray` (Android).
- **File Type Detection**: Detect type using magic bytes (first 4-8 bytes of header).
- **Compression**: Conditional GZip compression using `fflate` on web and `GZIPOutputStream` on Android. Skip compressed formats (JPEG, PNG, GIF, WebP, MP4, MKV) (PROC-01).
- **Chunk Packet Format**: 13-byte binary header:
  - `[0-1]`: chunkIndex (uint16, big-endian)
  - `[2-3]`: totalChunks (uint16, big-endian)
  - `[4]`: flags byte (bit 7: `is_compressed`, bit 6: `is_encrypted`, bit 5: `is_last_chunk`, bit 4: `is_manifest`, bits 0-3: reserved)
  - `[5-12]`: Reed-Solomon parity (8 bytes)
  - `[13+]`: payload (Base64 string)
- **Manifest (Chunk 0)**: Metadata stored as JSON in payload (filename, size, total, sha256 hash, session UUID, timestamp).
- **Reed-Solomon**: 8 parity bytes per chunk to recover up to 4 byte errors (PROC-03).

### the agent's Discretion
- Code design of internal helper functions for packing/unpacking binary headers.
- Internal folder layout of web frontend under `web/src/core/` and android core modules under `android/app/src/main/java/com/aircode/core/`.

### Deferred Ideas (OUT OF SCOPE)
- AES-256-GCM encryption and QR key exchange handshake (deferred to Phase 2).
- Adaptive sizing based on lighting, delta resends, and multi-QR grid (deferred to Phase 3).

</user_constraints>

<research_summary>
## Summary

This research focuses on executing Phase 1 (Foundation & Processing) on the Web frontend. The core components are file ingestion, GZip compression, chunk framing, and Reed-Solomon parity calculations.

For compression, we utilize `fflate`, a WASM-powered, extremely fast compression engine that offers 3x faster speeds than traditional `pako` in web environments.
For error correction, we implement Reed-Solomon. Since `@ronomon/reed-solomon` is a Node C++ native addon, a pure JS implementation of Reed-Solomon is necessary for the React browser application. A custom implementation of a Reed-Solomon GF(256) coder will be created or a lightweight pure-JS package will be used, ensuring zero browser compatibility issues.
For binary formatting, we use browser-native `DataView` and `Uint8Array` to manipulate bytes cleanly.

**Primary recommendation:** Build a dedicated, highly robust `reedSolomon.js` utility in pure JS using a standard Galois Field 256 generator to calculate parity bytes and correct errors. Combine GZip and chunk partitioning inside `chunker.js`.

</research_summary>

<standard_stack>
## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| fflate | latest | GZip compression | 3x faster than pako, compiles cleanly to pure JS/WASM for web |
| react | 18+ | Web framework | Declarative component structures |
| tailwindcss | 3+ | Styling | Utility-first responsive styles |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| fflate | pako | pako is slower and has a larger bundle size |
| @ronomon/reed-solomon | pure JS Reed-Solomon | @ronomon/reed-solomon uses native C++ code which fails in standard browser context; pure JS is required |

**Installation:**
```bash
npm install fflate react tailwindcss zustand
```
</standard_stack>

<architecture_patterns>
## Architecture Patterns

### Recommended Project Structure
```
web/src/core/
├── compression.js    # fflate GZip and type detection
├── chunker.js        # splitting data and packing/unpacking binary headers
└── reedSolomon.js    # Reed-Solomon parity generator
```

### Pattern 1: Binary Header Packing
Using native `DataView` ensures platform-agnostic big-endian integer reading/writing.
```javascript
function packHeader(index, total, flags, rsParity) {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint16(0, index, false); // Big-endian
  view.setUint16(2, total, false); // Big-endian
  header[4] = flags;
  header.set(rsParity, 5); // 8 bytes of parity starting at offset 5
  return header;
}
```

### Anti-Patterns to Avoid
- **JSON headers for chunks**: Wastes 20-30 bytes per chunk compared to binary headers.
- **Node-specific dependencies in browser**: Avoid using Node `Buffer` in the web frontend; stick to `Uint8Array` and `ArrayBuffer` to prevent runtime errors.
</architecture_patterns>

<dont_hand_roll>
## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| GZip compression | Custom Huffman/LZ77 encoder | fflate | Complex to write, highly optimized libraries exist |
| Data views | Raw offset shifts for uint16 | DataView | Eliminates boundary and endianness issues |

</dont_hand_roll>

<common_pitfalls>
## Common Pitfalls

### Pitfall 1: Binary Layout Corruption
- **What goes wrong**: Incompatible endianness when parsing binary headers between Javascript and Android Kotlin.
- **How to avoid**: Always use big-endian parsing explicitly (`view.setUint16(..., false)` on Web and `ByteBuffer.putShort()` on Android).

### Pitfall 2: Base64 QR Payload bloat
- **What goes wrong**: Version 40 QR code capacity overflows if chunks are sized too large after Base64 encoding.
- **How to avoid**: Limit raw payload size so that the resulting Base64 string + 13-byte header fits within 2,000 bytes (Version 40 Level M maximum is 2,953 bytes in byte mode).

</common_pitfalls>

<sources>
## Sources

### Primary (HIGH confidence)
- `fflate` official documentation (GitHub page) - GZip usage
- Web MDN documentation - `ArrayBuffer`, `Uint8Array`, and `DataView` specifications

</sources>

---
*Phase: 01-foundation-processing*  
*Research completed: 2026-07-14*  
*Ready for planning: yes*
