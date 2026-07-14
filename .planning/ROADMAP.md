# Roadmap: AirCode

## Milestones

- ✅ **v1.0 MVP** — Phases 1-3 (shipped 2026-07-14)
- 🚧 **v2.0 Android & Backend Integration** — Phases 4-8 (in progress)

## Phases

<details>
<summary>✅ v1.0 MVP (Phases 1-3) — SHIPPED 2026-07-14</summary>

- [x] Phase 1: Foundation & Processing (2/2 plans) — completed 2026-07-14
- [x] Phase 2: Visual Transmission & Reception (2/2 plans) — completed 2026-07-14
- [x] Phase 3: Flow Control & Offline Recovery (2/2 plans) — completed 2026-07-14

</details>

- [ ] **Phase 4: Android App: Foundation & Ingestion**
- [x] **Phase 5: Android App: Visual Link (Transmission & Scanning)** (completed 2026-07-14)
- [x] **Phase 6: Android App: Advanced Flow & Reassembly** (completed 2026-07-14)
- [x] **Phase 7: Backend Server Integration** (completed 2026-07-14)
- [x] **Phase 8: Python Optimization Microservice** (completed 2026-07-14)

---

## Phase Details

### Phase 4: Android App: Foundation & Ingestion
**Goal**: Implement raw byte ingestion, GZIP compression, chunk framing, and Reed-Solomon arithmetic in Kotlin.
**Depends on**: Phase 1, Phase 2, Phase 3
**Requirements**: AND-INGEST, AND-CHUNK
**Success Criteria**:
  1. Kotlin ingestion successfully reads local files up to 500KB and detects magic bytes.
  2. GZIPOutputStream compress/skip logic correctly handles media vs text document types.
  3. Binary chunk packetization matches the big-endian format of the web client.
**Plans**: 2 plans

### Phase 5: Android App: Visual Link (Transmission & Scanning)
**Goal**: Establish the animated QR code generator and ML Kit camera scanning on Android.
**Depends on**: Phase 4
**Requirements**: AND-GEN, AND-SCAN
**Success Criteria**:
  1. Android generates and animates Version 40, Level M ECC QR codes using ZXing at 1-2 fps.
  2. CameraX captures 720p frame buffer feeds and ML Kit decodes QR packets in under 100ms.
**Plans**: 2 plans

### Phase 6: Android App: Advanced Flow & Reassembly
**Goal**: Add smart ROI cropping, camera focus locks, chunk reassembly, AES decryption, and saving via MediaStore.
**Depends on**: Phase 5
**Requirements**: AND-ROI, AND-REASSEMBLY
**Success Criteria**:
  1. Android app dynamically locks Region of Interest and autofocuses on the sender screen.
  2. Chunks are reassembled in sequence, decrypted (AES-256-GCM), integrity-verified (SHA-256), and saved to Downloads using MediaStore.
**Plans**: 2 plans

### Phase 7: Backend Server Integration
**Goal**: Build the Express Socket.io server to coordinate rooms for local WiFi signaling and throughput logging.
**Depends on**: Phase 3
**Requirements**: SRV-SOCKET
**Success Criteria**:
  1. Client socket connections establish successfully and join rooms mapped to session UUIDs.
  2. Web and Android clients broadcast missing chunk bitmaps over Socket.io, adjusting frame rate dynamically.
**Plans**: 2 plans

### Phase 8: Python Optimization Microservice
**Goal**: Implement the FastAPI service for magic byte checks and reedsolo correction logs.
**Depends on**: Phase 7
**Requirements**: PY-OPT
**Success Criteria**:
  1. FastAPI endpoint analyzes file magic bytes and returns results in under 50ms.
  2. Parity analysis logs Reed-Solomon correction rates accurately.
**Plans**: 1 plan

---

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Foundation & Processing | v1.0 | 2/2 | Complete | 2026-07-14 |
| 2. Visual Transmission & Reception | v1.0 | 2/2 | Complete | 2026-07-14 |
| 3. Flow Control & Offline Recovery | v1.0 | 2/2 | Complete | 2026-07-14 |
| 4. Android App: Foundation & Ingestion | v2.0 | 2/2 | Complete   | 2026-07-14 |
| 5. Android App: Visual Link | v2.0 | 2/2 | Complete   | 2026-07-14 |
| 6. Android App: Advanced Flow & Reassembly | v2.0 | 2/2 | Complete   | 2026-07-14 |
| 7. Backend Server Integration | v2.0 | 2/2 | Complete   | 2026-07-14 |
| 8. Python Optimization Microservice | v2.0 | 1/1 | Complete   | 2026-07-14 |
