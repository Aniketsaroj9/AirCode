# AirCode — System Architecture

## 1. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         SENDER DEVICE                           │
│                                                                 │
│  File Input → Compress → Encode → Chunk → QR Gen → Display     │
└────────────────────────────────┬────────────────────────────────┘
                                 │
                          VISUAL CHANNEL
                        (screen → camera)
                                 │
┌────────────────────────────────▼────────────────────────────────┐
│                        RECEIVER DEVICE                          │
│                                                                 │
│  Camera → Detect QR → Decode → Track → Reassemble → Save File  │
└─────────────────────────────────────────────────────────────────┘
                                 │
                    (optional — same WiFi only)
                                 │
┌────────────────────────────────▼────────────────────────────────┐
│                           BACKEND                               │
│                                                                 │
│          Node.js + Express + Socket.io + MongoDB + Redis        │
│          (session logs, ACK signaling, transfer history)        │
└─────────────────────────────────────────────────────────────────┘
```

---

## 2. Complete Data Flow Pipeline

### Phase 1 — File Ingestion
```
User selects file
      ↓
Read as ArrayBuffer (Web) / ByteArray (Android)
      ↓
Detect file type via magic bytes (first 4–8 bytes)
      ↓
Decision: compress?
├── Text / PDF / DOC → GZip compress
├── PNG / JPG / MP4 → skip (already compressed)
└── Unknown → try compress, use smaller result
      ↓
Result: optimized raw bytes
```

### Phase 2 — Encoding Pipeline
```
Raw bytes
      ↓
AES-256-GCM encrypt (with session key from key exchange)
      ↓
Base64 encode (QR handles text better than raw binary)
      ↓
Calculate optimal chunk size:
├── High light → 1800 bytes/chunk
├── Medium light → 1200 bytes/chunk
└── Low light → 800 bytes/chunk
      ↓
Split into N chunks
      ↓
Wrap each chunk with binary header:
  [2B: index][2B: total][1B: flags][data...]
      ↓
Apply Reed-Solomon parity bytes per chunk
      ↓
N encoded packets ready for QR generation
```

### Phase 3 — QR Display
```
Each packet
      ↓
Generate QR:
  Version: 40 (max capacity)
  ECC: Level M (15% recovery)
  Mode: Byte
  Quiet zone: 2 modules
      ↓
Display sequentially:
  Start: 1 fps
  ACK fast → 2 fps
  ACK slow / miss → 0.5 fps
```

### Phase 4 — Visual Channel
```
SENDER SCREEN ──[light]──► RECEIVER CAMERA

Bandwidth = chunk_size × frame_rate
Example: 1200B × 2fps = 2400 B/s ≈ 2.4 KB/s

Noise sources:
├── Low lighting → focus failure
├── Glare → distortion
├── Motion blur → shaky hands
└── Distance → QR too small
```

### Phase 5 — Camera Scanning
```
Camera at 720p (optimal — not 4K)
      ↓
Frame capture loop
├── Web: getUserMedia → canvas → ImageData
└── Android: CameraX → ImageProxy
      ↓
ROI detection:
├── First frame: full image scan
├── QR found: lock onto region only
└── QR lost: return to full scan
      ↓
QR decode:
├── Web: jsQR
└── Android: ML Kit Barcode (GPU)
      ↓
Parse binary header → extract chunk data
      ↓
Reed-Solomon error correction
      ↓
Store: chunks[index] = data
      ↓
Mark in tracking bitmap
```

### Phase 6 — Flow Control
```
After each chunk received:
      ↓
Update progress bar
      ↓
Any missing chunks?
├── Same WiFi: Socket.io ACK → "missing: [3,7,12]"
└── Offline: receiver shows "missing" QR
             sender scans it → resends only those
      ↓
Autofocus lock (after stable QR detected)
```

### Phase 7 — Reassembly
```
All chunks received
      ↓
Sort by index (handle out-of-order)
      ↓
Concatenate data strings
      ↓
Base64 decode → raw bytes
      ↓
AES-256-GCM decrypt
      ↓
Check flags → GZip decompress if needed
      ↓
Verify SHA-256 hash (from manifest QR frame 0)
      ↓
Match → save file ✅
No match → request resend ❌
      ↓
Web: Blob URL download
Android: MediaStore save to Downloads
      ↓
Log to MongoDB
```

---

## 3. Module Breakdown

| Module | ID | Responsibility |
|---|---|---|
| File Input | M1 | File picker, type detection, size validation |
| Compression Engine | M2 | GZip, adaptive algorithm by file type |
| Chunking & Framing | M3 | Split into packets, binary header construction |
| QR Generation | M4 | Version 40, Level M, animated display |
| Camera Scan | M5 | ML Kit / jsQR, ROI, autofocus lock |
| Reassembly & Output | M6 | Chunk tracking, sort, decode, save |

---

## 4. Security Architecture

### Key Exchange (before transfer)
```
Receiver generates random AES-256 session key
      ↓
Shows key encoded as QR (one-time)
      ↓
Sender scans key QR
      ↓
Both devices now share the same key
      ↓
Transfer begins with encrypted chunks
```

### Security Layers
```
Layer 1: AES-256-GCM encryption (file bytes)
Layer 2: SHA-256 integrity hash (embedded in frame 0)
Layer 3: Session token per transfer (UUID)
Layer 4: Timestamp per chunk (replay protection, 30s window)
Layer 5: Sequence number deduplication
```

---

## 5. Backend Architecture

```
Node.js + Express
      ├── /api/sessions     → create / end transfer sessions
      ├── /api/logs         → transfer history
      └── /api/stats        → throughput analytics

Socket.io (optional ACK channel — same WiFi only)
      ├── event: chunk_received  → sender adjusts fps
      ├── event: chunk_missing   → sender resends specific index
      └── event: transfer_done   → session cleanup

MongoDB Collections:
      ├── sessions    → {id, file_name, size, chunks, started_at}
      ├── logs        → {session_id, throughput, duration, missed}
      └── users       → {id, created_at, transfer_count}

Redis Keys:
      ├── session:{id}:chunks_received  → bitmap
      ├── session:{id}:missing          → array of indices
      └── session:{id}:fps              → current frame rate
```

---

## 6. Folder Structure

```
aircode/
├── web/                          # React web app
│   ├── src/
│   │   ├── components/
│   │   │   ├── Sender/
│   │   │   │   ├── FilePicker.jsx
│   │   │   │   ├── QRDisplay.jsx
│   │   │   │   └── ProgressBar.jsx
│   │   │   ├── Receiver/
│   │   │   │   ├── CameraView.jsx
│   │   │   │   ├── ChunkTracker.jsx
│   │   │   │   └── DownloadReady.jsx
│   │   │   └── shared/
│   │   │       ├── KeyExchange.jsx
│   │   │       └── TransferStats.jsx
│   │   ├── core/
│   │   │   ├── compression.js    # fflate GZip
│   │   │   ├── chunker.js        # split + binary headers
│   │   │   ├── qrGenerator.js    # qrcode.js wrapper
│   │   │   ├── qrScanner.js      # jsQR wrapper
│   │   │   ├── crypto.js         # AES-256-GCM
│   │   │   ├── reassembler.js    # chunk tracking + merge
│   │   │   └── reedSolomon.js    # RS error correction
│   │   ├── store/
│   │   │   └── transferStore.js  # Zustand state
│   │   ├── hooks/
│   │   │   ├── useCamera.js
│   │   │   ├── useTransfer.js
│   │   │   └── useSocket.js
│   │   └── App.jsx
│   └── package.json
│
├── android/                      # Kotlin Android app
│   └── app/src/main/
│       ├── java/com/aircode/
│       │   ├── ui/
│       │   │   ├── sender/
│       │   │   │   ├── SenderScreen.kt
│       │   │   │   ├── QRDisplayScreen.kt
│       │   │   │   └── SenderViewModel.kt
│       │   │   └── receiver/
│       │   │       ├── ReceiverScreen.kt
│       │   │       ├── CameraScreen.kt
│       │   │       └── ReceiverViewModel.kt
│       │   ├── core/
│       │   │   ├── Compressor.kt
│       │   │   ├── Chunker.kt
│       │   │   ├── QRGenerator.kt
│       │   │   ├── QRScanner.kt
│       │   │   ├── CryptoEngine.kt
│       │   │   └── Reassembler.kt
│       │   └── data/
│       │       ├── SessionRepository.kt
│       │       └── TransferLog.kt
│
├── backend/                      # Node.js server
│   ├── src/
│   │   ├── routes/
│   │   │   ├── sessions.js
│   │   │   ├── logs.js
│   │   │   └── stats.js
│   │   ├── socket/
│   │   │   └── ackHandler.js
│   │   ├── models/
│   │   │   ├── Session.js
│   │   │   └── Log.js
│   │   ├── middleware/
│   │   │   └── rateLimiter.js
│   │   └── app.js
│   └── package.json
│
├── optimization/                 # Python microservice
│   ├── main.py                   # FastAPI app
│   ├── detector.py               # file type via magic bytes
│   ├── compressor.py             # adaptive compression logic
│   └── requirements.txt
│
└── docs/                         # all .md files
    ├── PRD.md
    ├── ARCHITECTURE.md
    ├── DATAFLOW.md
    ├── TECHSTACK.md
    ├── SECURITY.md
    ├── OPTIMIZATION.md
    ├── MEMORY.md
    └── PROMPT.md
```

---

## 7. Data Transformation Chain

```
ORIGINAL FILE
      ↓ magic byte detection
      ↓ GZip (if beneficial)
      ↓ AES-256-GCM encrypt
      ↓ Base64 encode
      ↓ adaptive chunk split
      ↓ binary header wrap [2B+2B+1B+data]
      ↓ Reed-Solomon parity
      ↓ QR code generation
      ↓ ──── VISUAL CHANNEL ────
      ↓ QR decode
      ↓ RS error correction
      ↓ chunk store + track
      ↓ sort + concatenate
      ↓ Base64 decode
      ↓ AES-256-GCM decrypt
      ↓ GZip decompress
      ↓ SHA-256 verify
ORIGINAL FILE RESTORED ✅
```
