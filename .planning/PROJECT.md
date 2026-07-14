# AirCode

## What This Is

AirCode is an offline file transfer system that enables users to share files between devices using only a camera and a screen — zero internet, zero Bluetooth, zero cables required. Files are encoded into animated QR code sequences on the sender's screen and decoded by the receiver's camera, reconstructing the original file with complete integrity.

## Core Value

Offline visual channel file transfer (screen-to-camera) with guaranteed 100% data integrity and zero network dependency.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] **M1-INPUT**: File picker supporting any file type up to 500KB
- [ ] **M2-COMPRESS**: File type detection via magic bytes and compression using fflate (web) / GZIP (Android)
- [ ] **M3-CHUNK**: Chunking data with binary packet headers (index, total, flags, parity)
- [ ] **M4-GEN**: Animated QR code generation (Version 40, Level M ECC, 1-2 fps)
- [ ] **M5-SCAN**: Camera-based QR scanning (720p, jsQR on web, ML Kit on Android)
- [ ] **M6-REASSEMBLY**: Chunk tracking, Reed-Solomon correction, reassembly, and download
- [ ] **OFFLINE**: Fully functional offline flow (airplane mode)

### Out of Scope

- **Large file transfer (>1MB)** — limited by QR transmission bandwidth
- **Video streaming** — requires higher continuous bandwidth than visual QRs support
- **Real-time chat** — out of scope for a file transfer utility
- **Multi-device broadcast** — restricted to 1-to-1 transfer for the MVP
- **iOS App** — Android is the only target mobile platform

## Context

- University project for a Computer Networks course.
- 6-month timeline.
- Plan includes a React.js Web App, a Kotlin Android App, a Node.js signaling/logging server, and a Python optimization microservice.
- A research paper (IEEE format) will be authored based on the visual channel flow control.

## Constraints

- **Web Frontend**: React 18, TailwindCSS 3, qrcode.js, jsQR, fflate, Zustand, Web Crypto API.
- **Android App**: Kotlin, Jetpack Compose, CameraX (720p), ML Kit Barcode scanning, ZXing (generation only).
- **Backend Node.js Server**: Node 20 LTS, Express, Socket.io, MongoDB, Redis (ioredis), Bull.
- **Python Microservice**: FastAPI, python-magic, reedsolo, uvicorn.
- **Transmission Channel**: Zero network packet requirements; visual-only transfer.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| QR Version 40 | Provides the maximum data capacity per QR frame (2,953 bytes) | — Pending |
| Level M ECC | Optimal balance between redundancy (15% error correction) and data density | — Pending |
| 720p Camera Resolution | CameraX captures fast enough for QR decode under 50ms without CPU bottleneck | — Pending |
| fflate for Web Compression | WASM-powered, 3x faster than pako in browser | — Pending |
| ML Kit for Android Scanning | GPU-accelerated and 3-5x faster than ZXing decoding | — Pending |
| Redis for Session State | Provides sub-millisecond reads for real-time visual flow control status tracking | — Pending |
| Binary Chunk Headers | Saves 20-30 bytes of overhead per chunk compared to JSON headers | — Pending |
| Base64 for QR Payloads | Guarantees cross-platform QR scanner reliability compared to raw binary | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-07-14 after initialization*
