# AirCode — Project Memory

## What This Project Is
AirCode is an offline file transfer system for a Computer Networks university project. Files are transferred using QR codes as the visual transmission medium — no internet, no Bluetooth, no cables. The sender displays animated QR codes on screen; the receiver's camera scans them and reconstructs the original file.

## Core Principle
**The QR code IS the network.** Screen → camera is the transmission channel. All networking concepts (packetization, framing, error correction, flow control, reassembly) are implemented visually.

---

## What We Are Building

### Platforms
- Web App (React.js) — sender + receiver in browser
- Android App (Kotlin) — sender + receiver on mobile
- Node.js Backend — session logging, ACK signaling (optional)
- Python microservice — file type detection, compression decisions

### NOT building
- iOS app
- Desktop app
- Real-time chat
- Large file (>1MB) support

---

## Team Context
- University project, Computer Networks course
- Team of 2–3 students
- 6-month timeline
- Will write a research paper alongside the project (IEEE conference paper)
- Will submit to guide/professor for review

---

## Key Technical Decisions (Do Not Change These)

| Decision | Value | Reason |
|---|---|---|
| QR Version | 40 | Maximum data capacity |
| QR ECC Level | M (not H) | Level H wastes 30% capacity |
| Chunk size | 800–1800B adaptive | Based on ambient light |
| Camera resolution | 720p | Optimal speed/quality balance |
| Compression | fflate (web), GZIPOutputStream (Android) | Fastest |
| QR decode web | jsQR | Pure JS, fastest web decoder |
| QR decode Android | ML Kit | GPU-accelerated, 3–5x faster |
| State management | Zustand | Lightweight, no Redux |
| Encryption | AES-256-GCM | Hardware-accelerated, authenticated |
| Hash | SHA-256 | Integrity verification |
| Cache | Redis | <1ms reads for chunk tracking |
| DB | MongoDB | Flexible schema for logs |

---

## Module IDs (Use These Consistently)

| ID | Name | File Location |
|---|---|---|
| M1 | File Input | web/src/core/fileInput.js |
| M2 | Compression Engine | web/src/core/compression.js |
| M3 | Chunking & Framing | web/src/core/chunker.js |
| M4 | QR Generation | web/src/core/qrGenerator.js |
| M5 | Camera Scan | web/src/core/qrScanner.js |
| M6 | Reassembly & Output | web/src/core/reassembler.js |

---

## Naming Conventions

### Variables
```javascript
// Chunks
chunkIndex      // current chunk number (0-based)
totalChunks     // total number of chunks
chunkData       // Base64 string of chunk content
chunkSize       // bytes per chunk (adaptive)

// Transfer
sessionId       // UUID v4 for current transfer
sessionKey      // AES-256 CryptoKey object
transferStart   // Date.now() when transfer began

// Tracking
receivedBitmap  // boolean[] — which chunks received
missingIndices  // number[] — indices not yet received
```

### Components
```
Sender/        — all sender-side components
Receiver/      — all receiver-side components
shared/        — components used by both
```

### Events (Socket.io)
```
chunk_received    — receiver got a chunk
chunk_missing     — receiver needs specific chunks
transfer_complete — all chunks received
fps_update        — new frame rate from controller
```

---

## Data Formats

### Chunk Binary Header
```
Bytes 0–1:  chunk index (uint16, big-endian)
Bytes 2–3:  total chunks (uint16, big-endian)
Byte 4:     flags (bit field)
Bytes 5–12: Reed-Solomon parity (8 bytes)
Bytes 13+:  data payload
```

### Flags Byte
```
Bit 7: is_compressed
Bit 6: is_encrypted
Bit 5: is_last_chunk
Bit 4: is_manifest
Bits 0–3: reserved (0)
```

### Manifest Frame (index 0)
```json
{
  "name": "filename.ext",
  "size": 102400,
  "total": 120,
  "sha256": "hex_string_64_chars",
  "session": "uuid-v4",
  "ts": 1720000000000,
  "compressed": true,
  "encrypted": true
}
```

---

## Performance Targets

| Metric | Target |
|---|---|
| Chunk scan success rate | >95% first-try |
| Transfer speed | ~2.4 KB/s average |
| Max recommended file size | 500 KB |
| QR decode latency | <200ms per frame |
| Encryption overhead | <5ms total |
| Frame processing (720p) | <50ms |

---

## What Has Been Done

- [x] Full concept defined
- [x] Architecture designed
- [x] All 6 modules specified
- [x] Tech stack finalized with reasons
- [x] Security layers designed
- [x] Optimization techniques documented
- [x] Performance benchmarks established
- [x] 10-slide presentation created
- [x] Project description written
- [x] Research paper structure outlined
- [ ] Code — not started yet
- [ ] Research paper — not started yet
- [ ] Project report — not started yet

---

## Common Mistakes to Avoid

1. **Do not use Level H ECC** — wastes 30% QR data capacity
2. **Do not use 4K camera** — too slow to process frames
3. **Do not use JSON headers** — use binary headers instead
4. **Do not compress JPEG/PNG/MP4** — already compressed, wastes time
5. **Do not use setInterval for QR animation** — use requestAnimationFrame
6. **Do not store session state in MongoDB** — use Redis for active sessions
7. **Do not use pako** — use fflate (3x faster)
8. **Do not use ZXing for Android decode** — use ML Kit
9. **Do not skip ROI locking** — huge performance impact
10. **Do not forget the manifest frame** — receiver needs it to validate transfer
