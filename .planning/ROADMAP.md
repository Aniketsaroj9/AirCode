# Roadmap: AirCode

## Overview

This roadmap lays out the development of AirCode, a screen-to-camera offline file transfer utility. The project is structured into three coarse-grained phases, transitioning from core compression and chunking logic to the visual QR interface, and finally implementing adaptive flow control and offline recovery.

## Phases

- [x] **Phase 1: Foundation & Processing** - Implement file reading, magic byte detection, GZip compression/skipping, chunk packetization, and Reed-Solomon encoding. (completed 2026-07-14)
- [x] **Phase 2: Visual Transmission & Reception** - Implement requestAnimationFrame QR sequence animation, 720p receiver scanning, decoding, RS correction, session tracking, and reassembled file download. (completed 2026-07-14)
- [x] **Phase 3: Flow Control & Offline Recovery** - Implement adaptive framerates, ROI region locking, autofocus locking, and the bidirectional offline/online chunk recovery protocol. (completed 2026-07-14)

---

## Phase Details

### Phase 1: Foundation & Processing
**Goal**: Build the core byte transformation layer for encoding.
**Depends on**: Nothing
**Requirements**: ING-01, ING-02, PROC-01, PROC-02, PROC-03
**Success Criteria**:
  1. User can pick any file up to 500KB and the tool reads its raw bytes and detects type.
  2. GZip compression is successfully executed on compressible types (text, pdf) and skipped for media types.
  3. Binary chunk packetization formats 13-byte headers with index, total, flags, and 8-byte Reed-Solomon parity correctly.
**Plans**: 2 plans

Plans:
- [x] 01-01: Implement file ingestion, magic byte verification, and GZip compression engine.
- [x] 01-02: Implement chunk packetization and Reed-Solomon parity byte generation.

### Phase 2: Visual Transmission & Reception
**Goal**: Establish visual transmission link, decoding, and file restoration.
**Depends on**: Phase 1
**Requirements**: TX-01, TX-02, RX-01, RX-04, ASM-01, ASM-02, ASM-04, ASM-05
**Success Criteria**:
  1. File chunks are animated on the sender display as Version 40 QR codes (Level M ECC) using requestAnimationFrame.
  2. The receiver camera accesses the feed at 720p and decodes QR packets within 200ms using jsQR (web) / ML Kit (Android).
  3. Decoded frames undergo RS error correction, get reassembled in index order, and the original file is saved locally with integrity.
**Plans**: 2 plans

Plans:
- [x] 02-01: Create sender UI and animated QR generator.
- [x] 02-02: Create receiver camera scanner, decoder, RS corrector, and file downloader.

### Phase 3: Flow Control & Offline Recovery
**Goal**: Add smart adaptive channel parameters and recovery pathways.
**Depends on**: Phase 2
**Requirements**: TX-03, RX-02, RX-03, FLOW-01, FLOW-02, ASM-03
**Success Criteria**:
  1. Frame display rate varies between 1-2 fps depending on the receiver's capture performance.
  2. Camera lock-on (ROI tracking) ignores background noise and autofocus locks onto the sender screen.
  3. Bidirectional recovery enables resending missed chunks (both via screen-to-camera scanning in offline mode and via socket.io signaling in same-WiFi mode).
**Plans**: 2 plans

Plans:
- [x] 03-01: Implement Region of Interest (ROI) tracking and autofocus lock.
- [x] 03-02: Implement online Socket.io and offline visual back-channel recovery protocols.

---

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation & Processing | 2/2 | Complete    | 2026-07-14 |
| 2. Visual Transmission & Reception | 2/2 | Complete    | 2026-07-14 |
| 3. Flow Control & Offline Recovery | 2/2 | Complete    | 2026-07-14 |
