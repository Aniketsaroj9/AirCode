# Requirements: Milestone v2.0 Android & Backend Integration

## Overview
This document specifies the requirements for Milestone v2.0 of AirCode, focused on implementing the native Kotlin Android application, the Node.js Socket.io signaling server, and the Python FastAPI microservice.

## Requirements

### Android Application Ingestion & Processing
- [ ] **AND-INGEST**: Android File Picker and Ingestion
  - Read files of any type up to 500KB.
  - Detect magic bytes to determine file type.
  - Apply Java GZIPOutputStream compression conditionally (only for compressible text and document types, skip for compressed media types like JPEG, PNG, MP4, ZIP).
- [ ] **AND-CHUNK**: Big-Endian Header and Reed-Solomon Encoding
  - Split compressed bytes into chunks.
  - Build big-endian 13-byte binary headers: `[2B: index][2B: total][1B: flags][8B: Reed-Solomon parity]`.
  - Ensure compatibility with big-endian byte layouts used on the Web client.

### Android Application QR Display
- [ ] **AND-GEN**: ZXing Animated QR Code Display
  - Support Version 40, Level M ECC QR generation using ZXing.
  - Animate QR sequences on screen using requestAnimationFrame equivalent frame cycles (1-2 fps).

### Android Application QR Scanning & Reassembly
- [ ] **AND-SCAN**: CameraX 720p QR Capture with GPU-accelerated ML Kit
  - Implement CameraX preview and frame analysis loop at 720p resolution.
  - Decode QR frames using GPU-accelerated ML Kit Barcode API.
  - Parse packet binary headers and perform Reed-Solomon error correction.
- [ ] **AND-ROI**: Region of Interest Tracking and Focus Mode Locks
  - Implement a visual ROI overlay (bounding box) around detected QRs to crop and process subsequent camera frames, ignoring background noise.
  - Implement manual autofocus constraints lock.
- [ ] **AND-REASSEMBLY**: Reassembly, Integrity Check, and MediaStore Download Saving
  - Reassemble chunks in order, decrypt using session key (AES-256-GCM), and decompress.
  - Verify SHA-256 integrity hash of the reassembled file.
  - Save successfully restored files to the user's Downloads directory using Android MediaStore API.

### Signaling Server & Microservice
- [ ] **SRV-SOCKET**: Node.js Socket.io Signaling Server
  - Create a Node.js + Express backend with Socket.io rooms.
  - Implement P2P rooms using session UUIDs to broadcast chunk acknowledgment bitmaps, adjusting animation frame rates (1-2 fps) dynamically based on loss feedback.
- [ ] **PY-OPT**: Python FastAPI Microservice
  - Create a FastAPI server with endpoints for magic-byte file type analysis (`python-magic`) and Reed-Solomon parity analytics (`reedsolo`).

---

## Traceability Matrix

| Req ID | Target Phase | Status |
|--------|--------------|--------|
| **AND-INGEST** | Phase 4 | Pending |
| **AND-CHUNK** | Phase 4 | Pending |
| **AND-GEN** | Phase 5 | Pending |
| **AND-SCAN** | Phase 5 | Pending |
| **AND-ROI** | Phase 6 | Pending |
| **AND-REASSEMBLY** | Phase 6 | Pending |
| **SRV-SOCKET** | Phase 7 | Pending |
| **PY-OPT** | Phase 8 | Pending |
