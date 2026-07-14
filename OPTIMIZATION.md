# AirCode — Optimization Reference

## Optimization Priority Order
Implement in this order — highest impact first:

1. GZip compression (biggest gain, easiest)
2. Optimal QR settings (free performance)
3. Adaptive chunk sizing (environment-aware)
4. ML Kit / jsQR tuning (faster decode)
5. ROI scanning + autofocus lock (camera speed)
6. Binary headers (bytes saved per chunk)
7. Delta resend (UX improvement)
8. Reed-Solomon (reliability)

---

## Optimization 1 — Smart Compression

```
Rule: only compress if it reduces size

File type          Compress?    Expected reduction
─────────────────────────────────────────────────
Plain text         YES          70–80%
JSON / XML         YES          60–75%
HTML / CSS / JS    YES          60–70%
PDF                YES          20–40%
DOCX / XLSX        YES          20–35%
JPEG               NO           2–5% (not worth it)
PNG                NO           5–10% (not worth it)
MP4 / MOV          NO           1–3% (not worth it)
ZIP / RAR          NO           0–2% (not worth it)

Implementation:
  1. Detect type via magic bytes
  2. If compressible: compress, check if result < original
  3. If result < original: use compressed + set flag bit
  4. Else: use original + clear flag bit
```

---

## Optimization 2 — QR Code Settings

```
Setting           Value         Reason
─────────────────────────────────────────────────────────────
Version           40            Maximum data capacity (2953B max)
Error Correction  Level M       15% recovery — good enough with our RS layer
Encoding Mode     Byte          Handles Base64 correctly
Quiet Zone        2 modules     Minimum border — saves display space
Color             Black/White   Never use colors — camera detection degrades

AVOID:
- Level H ECC: wastes 30% capacity for redundancy we already have
- Version < 40: reduces data per QR unnecessarily
- Colored QRs: reduces scan reliability by 40%+
```

---

## Optimization 3 — Adaptive Chunk Sizing

```javascript
// Measure ambient light from camera frame
function measureBrightness(imageData) {
  let sum = 0
  for (let i = 0; i < imageData.data.length; i += 4) {
    sum += (imageData.data[i] + imageData.data[i+1] + imageData.data[i+2]) / 3
  }
  return sum / (imageData.data.length / 4)  // 0–255
}

function getChunkSize(brightness) {
  if (brightness > 180) return 1800
  if (brightness > 100) return 1200
  if (brightness > 50)  return 900
  return 800
}
```

---

## Optimization 4 — Camera Settings

```javascript
// Web — optimal getUserMedia constraints
const constraints = {
  video: {
    width: { ideal: 1280 },          // 720p — not 4K
    height: { ideal: 720 },
    facingMode: 'environment',        // back camera
    focusMode: 'continuous',          // start continuous
    // After first QR detected: switch to 'manual' to lock focus
  }
}

// Android — CameraX settings
val cameraSelector = CameraSelector.DEFAULT_BACK_CAMERA
val imageAnalysis = ImageAnalysis.Builder()
  .setTargetResolution(Size(1280, 720))   // 720p
  .setBackpressureStrategy(STRATEGY_KEEP_ONLY_LATEST)  // don't queue frames
  .build()
```

---

## Optimization 5 — ROI (Region of Interest) Scanning

```javascript
// Phase 1: full frame scan to find QR
let roi = null

function processFrame(imageData) {
  if (roi === null) {
    // Scan full frame
    const result = jsQR(imageData.data, imageData.width, imageData.height)
    if (result) {
      // Lock ROI to QR location with 20% padding
      roi = {
        x: result.location.topLeftCorner.x * 0.8,
        y: result.location.topLeftCorner.y * 0.8,
        w: (result.location.topRightCorner.x - result.location.topLeftCorner.x) * 1.4,
        h: (result.location.bottomLeftCorner.y - result.location.topLeftCorner.y) * 1.4
      }
    }
  } else {
    // Scan only ROI region — much faster
    const cropped = cropImageData(imageData, roi)
    const result = jsQR(cropped.data, cropped.width, cropped.height)
    if (!result) roi = null  // lost QR — return to full scan
  }
}
```

---

## Optimization 6 — Binary Headers vs JSON

```
JSON header (typical):
{"i":5,"n":120,"d":"<data>"}
= ~20 bytes of overhead per chunk

Binary header (our approach):
[0x00][0x05][0x00][0x78][0x20][<data>]
= 5 bytes of overhead per chunk

Saving: 15 bytes per chunk
At 120 chunks: 1800 bytes saved = ~2 fewer QR codes
```

---

## Optimization 7 — Adaptive Frame Rate

```javascript
class FrameRateController {
  constructor() {
    this.fps = 1.0
    this.missedInWindow = 0
    this.windowSize = 5
    this.chunksSinceAdjust = 0
  }

  onChunkAcked() {
    this.chunksSinceAdjust++
    if (this.chunksSinceAdjust >= this.windowSize) {
      if (this.missedInWindow === 0) {
        this.fps = Math.min(this.fps + 0.5, 3.0)  // speed up
      } else if (this.missedInWindow > 2) {
        this.fps = Math.max(this.fps - 0.5, 0.5)  // slow down
      }
      this.missedInWindow = 0
      this.chunksSinceAdjust = 0
    }
  }

  onChunkMissed() {
    this.missedInWindow++
  }

  getIntervalMs() {
    return Math.round(1000 / this.fps)
  }
}
```

---

## Performance Benchmarks (Expected)

### Unoptimized baseline
```
100KB file → 125 QR frames → ~4 minutes
Chunk size: 800B fixed
Frame rate: 1 fps fixed
No compression
```

### With all optimizations
```
100KB file (text) → 40 QR frames → ~80 seconds
Chunk size: 1200B adaptive
Frame rate: 2 fps adaptive
GZip: 60% reduction on text files
```

### Improvement breakdown
```
Compression alone:        -60% QR count (text files)
Adaptive chunk size:      -30% QR count
Adaptive frame rate:      -50% transfer time
ROI + autofocus lock:     -20% per-frame scan time
Binary headers:           -2 QR codes per 100 chunks
```

---

## Things That Do NOT Help Performance

- Higher camera resolution (actually hurts — slower processing)
- Level H ECC (hurts — wastes QR data capacity)
- JSON headers (wastes bytes vs binary)
- setInterval for display (jittery vs requestAnimationFrame)
- Synchronous compression (blocks UI thread — use Web Worker)
