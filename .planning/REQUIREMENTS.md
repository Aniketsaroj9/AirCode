# Requirements: AirCode

**Defined:** 2026-07-14  
**Core Value:** Offline visual channel file transfer (screen-to-camera) with guaranteed 100% data integrity and zero network dependency.

## v1 Requirements

Checklist of core features for the MVP release.

### 1. File Ingestion & Processing

- [x] **ING-01**: User can select any file type via file picker (maximum size 500KB).
- [x] **ING-02**: File type is identified by reading magic bytes (first 4-8 bytes).
- [x] **PROC-01**: Conditionally compress file bytes using fflate (web) / GZIP (Android) — skip compressed types (JPEG, PNG, MP4, ZIP).
- [x] **PROC-02**: Generate binary packet headers for chunks containing chunkIndex (uint16), totalChunks (uint16), and flags (byte).
- [x] **PROC-03**: Calculate and append 8-byte Reed-Solomon parity to each chunk payload for forward error correction.

### 2. Visual Transmission (Sender)

- [x] **TX-01**: Generate Version 40 QR codes (byte mode, Level M ECC, 2-module quiet zone) for each data chunk.
- [x] **TX-02**: Display animated QR frame sequences smoothly using requestAnimationFrame synchronization.
- [x] **TX-03**: Dynamically adjust frame rate (1-2 fps) based on receiver feedback.

### 3. Camera Scanning & Decoding (Receiver)

- [x] **RX-01**: Capture camera feed at 720p resolution on both platforms.
- [x] **RX-02**: Perform Region of Interest (ROI) tracking to scan only the active QR screen region after the first successful frame.
- [x] **RX-03**: Lock autofocus automatically once a stable QR display boundary is detected.
- [x] **RX-04**: Decode QR codes in under 200ms using jsQR (web) / GPU-accelerated ML Kit Barcode API (Android).

### 4. Flow Control & Offline Recovery

- [x] **FLOW-01**: Re-request missing chunk indexes using visual feedback channel (receiver screen displays missing indices QR, sender scans and adjusts sequence).
- [x] **FLOW-02**: Same WiFi Socket.io ACK signaling channel (receiver broadcasts missing chunks; sender jumps sequence).

### 5. Assembly & Verification

- [x] **ASM-01**: Validate session ID, sequence number, and age (30-second replay window) for each incoming chunk.
- [x] **ASM-02**: Extract headers, apply Reed-Solomon error correction to fix up to 4 corrupted bytes in-place.
- [x] **ASM-03**: Show real-time transfer progress, estimated remaining time, and throughput (KB/s).
- [x] **ASM-04**: Concatenate, Base64 decode, decrypt (AES-256-GCM), and GZip decompress payloads to verify SHA-256 hash.
- [x] **ASM-05**: Save reassembled file via Blob URL download (web) or MediaStore Downloads API (Android).

---

## v2 Requirements

Deferred features for future iteration.

### Security & Key Exchange
- **SEC-01**: Key exchange handshake QR (receiver generates ephemeral AES-256 key, shows as QR; sender scans key to begin encrypted session).
- **SEC-02**: AES-256-GCM chunk payload encryption (using Web Crypto API / Android Keystore).
- **SEC-03**: SHA-256 file integrity verification signature embedded in Manifest frame (index 0).

### Advanced Flow & Performance
- **PERF-01**: Adaptive chunk sizing (800B to 1800B) based on ambient light lux levels.
- **PERF-02**: Transfer history logging and persistence.
- **PERF-03**: Multi-QR grid display for parallel camera-to-screen transfers.

---

## Out of Scope

| Feature | Reason |
|---------|--------|
| Large files (>1MB) | High visual latency makes transfers impractical |
| Video streaming | High continuous bandwidth exceeds QR capabilities |
| Real-time chat | Network-based feature, outside offline file transfer scope |
| iOS App | Standardized on Android for mobile implementation |

---

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| ING-01      | Phase 1 | Complete |
| ING-02      | Phase 1 | Complete |
| PROC-01     | Phase 1 | Complete |
| PROC-02     | Phase 1 | Complete |
| PROC-03     | Phase 1 | Complete |
| TX-01       | Phase 2 | Complete |
| TX-02       | Phase 2 | Complete |
| TX-03       | Phase 3 | Complete |
| RX-01       | Phase 2 | Complete |
| RX-02       | Phase 3 | Complete |
| RX-03       | Phase 3 | Complete |
| RX-04       | Phase 2 | Complete |
| FLOW-01     | Phase 3 | Complete |
| FLOW-02     | Phase 3 | Complete |
| ASM-01      | Phase 2 | Complete |
| ASM-02      | Phase 2 | Complete |
| ASM-03      | Phase 3 | Complete |
| ASM-04      | Phase 2 | Complete |
| ASM-05      | Phase 2 | Complete |

**Coverage:**
- v1 requirements: 18 total
- Mapped to phases: 18
- Unmapped: 0 ✓

---
*Requirements defined: 2026-07-14*  
*Last updated: 2026-07-14 after initial definition*
