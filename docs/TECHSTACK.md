# AirCode — Technology Stack

## Decision Rationale
Every technology choice below has a specific reason. When writing code, always use these exact libraries — do not substitute alternatives.

---

## Web Frontend

| Purpose | Library | Version | Why This Specifically |
|---|---|---|---|
| UI Framework | React.js | 18+ | Component model fits sender/receiver split perfectly |
| Styling | TailwindCSS | 3+ | Utility-first, fast iteration, dark theme easy |
| QR Generation | qrcode.js | latest | Supports Version 40, Level M, byte mode |
| QR Scanning | jsQR | latest | Pure JS, no native deps, fastest web QR decoder |
| Compression | fflate | latest | 3x faster than pako in browser, WASM-powered |
| State Management | Zustand | latest | Lightweight, no Redux boilerplate |
| WebSocket Client | socket.io-client | latest | ACK signaling when on same WiFi |
| Camera Access | WebRTC getUserMedia | native | Built-in browser API, no library needed |
| Crypto | Web Crypto API | native | Browser-native AES-256-GCM, hardware accelerated |
| Frame Timing | requestAnimationFrame | native | Sync with display refresh, smoother than setInterval |

---

## Android

| Purpose | Library | Why This Specifically |
|---|---|---|
| Language | Kotlin | Modern, coroutines for async, concise |
| UI | Jetpack Compose | Declarative, easier state management |
| QR Generation | ZXing | Industry standard, Version 40 support |
| QR Scanning | ML Kit Barcode | GPU-accelerated, 3–5x faster than ZXing decode |
| Camera | CameraX | Autofocus lock API, ROI scanning, lifecycle aware |
| Compression | Java GZIPOutputStream | Built-in, no extra dependency |
| Binary Packing | ByteBuffer | Built-in, precise byte-level control |
| Async | Kotlin Coroutines | Non-blocking frame processing |
| Crypto | Android Keystore + Cipher | Hardware-backed AES-256-GCM |
| File Save | MediaStore API | Correct way to save to Downloads on Android 10+ |

---

## Backend

| Purpose | Library | Why This Specifically |
|---|---|---|
| Runtime | Node.js 20 LTS | Non-blocking I/O, same language as frontend |
| Framework | Express.js | Minimal, well-known, fast to build |
| WebSocket | Socket.io | Rooms support for session-based ACK |
| File Upload | Multer | Multipart form handling |
| Job Queue | Bull | Redis-backed, for background processing |
| Compression | zlib (built-in) | Node native, no extra dep |
| Validation | Joi | Schema validation for API inputs |
| API Docs | Swagger (swagger-jsdoc) | Auto-generated from JSDoc comments |

---

## Database & Cache

| Purpose | Tech | Why |
|---|---|---|
| Primary DB | MongoDB | Flexible schema for transfer logs, easy to iterate |
| ODM | Mongoose | Schema validation, clean model definitions |
| Cache | Redis | <1ms reads for active session chunk tracking |
| Redis Client | ioredis | Better than redis package, supports cluster |

---

## Optimization Microservice (Python)

| Purpose | Library | Why |
|---|---|---|
| Framework | FastAPI | Async, auto OpenAPI docs, fast |
| File Type Detection | python-magic | Magic byte detection, more reliable than extension |
| Compression | gzip (built-in) | Standard, available everywhere |
| Error Correction | reedsolo | Pure Python RS codec |
| Server | Uvicorn | ASGI, production-ready |

---

## DevOps & Tooling

| Purpose | Tool |
|---|---|
| Version Control | Git + GitHub |
| Containerization | Docker + Docker Compose |
| API Testing | Postman |
| Code Editor | VS Code / Cursor |
| Android Testing | Android Studio Emulator + physical device |
| Web Testing | Chrome DevTools |
| Lint (Web) | ESLint + Prettier |
| Lint (Android) | ktlint |

---

## Key Technical Decisions Explained

### Why Base64 over raw binary for QR?
QR byte mode handles ASCII/Base64 reliably. Raw binary bytes can include values that QR encoders mishandle across different implementations. Base64 adds 33% size but guarantees reliability.

### Why Level M ECC not Level H?
Level H adds 30% redundancy overhead — it means 30% less data per QR. We add our own Reed-Solomon layer on top, so we don't need QR's highest ECC. Level M (15%) is the optimal balance.

### Why 720p camera resolution?
4K frames take ~4x longer to process for QR detection. 720p gives enough resolution for Version 40 QR while keeping frame processing under 50ms.

### Why Redis for session state?
Active chunk tracking requires reads after every scanned frame. MongoDB round-trips are 5–20ms. Redis is <1ms. At 2 frames/sec this difference compounds significantly.

### Why fflate over pako?
fflate uses WASM internally, runs compression off the main thread, and is consistently 2–3x faster than pako in benchmarks. For our use case (compress once before transfer), this saves 200–800ms on larger files.

### Why ML Kit over ZXing for Android scanning?
ML Kit uses the device GPU for barcode detection. On mid-range phones this is 3–5x faster than ZXing's CPU-based approach. Faster decode = higher effective frame rate = faster transfers.

---

## What NOT to Use

| Don't Use | Use Instead | Reason |
|---|---|---|
| pako | fflate | Slower, CPU-only |
| ZXing decode on Android | ML Kit | CPU-only, 3–5x slower |
| 4K camera resolution | 720p | Too slow to process |
| JSON chunk headers | Binary headers | Wastes 20–30 bytes per chunk |
| setInterval for QR animation | requestAnimationFrame | Jittery, not display-synced |
| localStorage for state | Zustand in-memory | Unnecessary persistence |
| axios | fetch API | Native, no extra bundle size |
