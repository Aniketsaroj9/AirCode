# AirCode — Product Requirements Document (PRD)

## 1. Product Overview

**Product Name:** AirCode  
**Tagline:** Transmitting Data Through Light  
**Type:** Cross-platform file transfer system  
**Platforms:** Web Application + Android  
**Course:** Computer Networks  
**Team Size:** 2–3 members  
**Timeline:** 6 months  

### What is AirCode?
AirCode is an offline file transfer system that enables users to share files between devices using only a camera and a screen — zero internet, zero Bluetooth, zero cables required. Files are encoded into animated QR code sequences on the sender's screen and decoded by the receiver's camera, reconstructing the original file with complete integrity.

---

## 2. Problem Statement

Conventional file transfer methods rely heavily on network infrastructure:
- Wi-Fi requires both devices on the same network
- Bluetooth requires pairing and proximity
- Cables require physical connectors
- Cloud services require internet access

In environments where connectivity is restricted, unavailable, or untrusted — remote areas, secure facilities, disaster zones, air-gapped systems — transferring even a small file becomes a significant challenge.

**AirCode eliminates this dependency entirely.**

---

## 3. Target Users

| User Type | Use Case |
|---|---|
| Students | Share notes, assignments offline in classroom |
| Professionals | Transfer files in secure/restricted environments |
| General users | Quick offline sharing without pairing or setup |
| Researchers | Air-gapped system data transfer |

---

## 4. Core Features

### MVP (Must Have)
- [ ] File picker supporting any file type
- [ ] File compression before encoding
- [ ] Chunking with binary packet headers
- [ ] QR code generation (Version 40, Level M ECC)
- [ ] Animated QR frame display (1–2 fps)
- [ ] Camera-based QR scanning on receiver
- [ ] Chunk tracking and progress display
- [ ] File reassembly and download
- [ ] Works fully offline (airplane mode)

### V2 (Should Have)
- [ ] AES-256-GCM encryption
- [ ] SHA-256 file integrity verification
- [ ] Key exchange QR handshake
- [ ] Adaptive chunk size based on lighting
- [ ] Delta resend for missed chunks
- [ ] Session token + replay protection
- [ ] Transfer history logging

### V3 (Nice to Have)
- [ ] Multi-QR grid display (parallel transfer)
- [ ] Transfer speed measurement (KB/s)
- [ ] Ambient light detection for auto chunk sizing
- [ ] Web share API integration
- [ ] PWA support for web app

---

## 5. Non-Functional Requirements

| Requirement | Target |
|---|---|
| Transfer speed | ~2.4 KB/s average |
| Chunk success rate | >95% first-scan success |
| Max practical file size | 500 KB |
| QR decode latency | <200ms per frame |
| Encryption overhead | <5ms (one-time) |
| Supported file types | All (images, docs, text, small video) |
| Minimum Android version | API 26 (Android 8.0) |
| Browser support | Chrome 80+, Firefox 75+, Safari 14+ |

---

## 6. Out of Scope

- Large file transfer (>1MB not recommended)
- Video streaming
- Real-time chat
- Multi-device broadcast (one sender, one receiver only in MVP)
- iOS app (Android only for mobile)

---

## 7. Success Metrics

- File transferred successfully with 100% integrity
- Transfer completes in airplane mode (verified)
- Demo works live in under 2 minutes for a 50KB file
- Zero network packets sent during transfer (verified via network monitor)

---

## 8. Constraints

- No internet connection during transfer
- Both devices need a camera and screen
- File size limited by QR data capacity and transfer speed
- Ambient lighting affects scan reliability
