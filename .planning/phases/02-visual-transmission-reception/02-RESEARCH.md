# Phase 2: Visual Transmission & Reception - Research

**Researched:** 2026-07-14  
**Domain:** Screen-to-camera visual data transmission over QR codes  
**Confidence:** HIGH  

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01 (Default Framerate):** Loop animated QR codes at a default of **5 FPS** (200ms per frame) to ensure reliable capturing on standard cameras.
- **D-02 (Manual Override Slider):** Provide a manual FPS speed slider supporting adjustment between **1 FPS and 15 FPS** so users can tune transmission rates.
- **D-03 (Playback States):** Implement Play, Pause, and Reset buttons for the loop animation.
- **D-04 (Frame-by-Frame Steps):** Include Next Frame and Prev Frame step buttons, allowing users to freeze and step through sequence frames for troubleshooting.
- **D-05 (Generation Library):** Use the standard npm `qrcode` library to generate canvas-based QR codes.
- **D-06 (Format Standards):** Enforce Version 40, Level M Error Correction (ECC), and a 2-module margin/quiet zone.
- **D-07 (Constraints):** Request a `1280x720` (720p) video stream with `facingMode: "environment"` to capture fine details of Version 40 QRs.
- **D-08 (Webcam Fallback):** Fall back to standard `640x480` resolution constraints if the device rejects 720p settings.
- **D-09 (QR Scanner):** Integrate `jsQR` to decode frames drawn on an offscreen canvas, targeted to complete in under 200ms per frame.
- **D-10 (Visual Progress Grid):** Display a premium interactive grid of small indicator boxes representing each chunk index (e.g. 0 to totalChunks-1).
- **D-11 (State Colors):** Boxes start as light grey/outline, turn amber when being processed/retried, and turn green when successfully decoded, Reed-Solomon verified, and stored.

### the agent's Discretion
- Spacing and grid wrap configurations for chunk indicator boxes.
- CSS/Tailwind layouts for the sender/receiver tab view splits.
- Camera access request state indicators (e.g. loading spin/permission alert UX).

### Deferred Ideas (OUT OF SCOPE)
- **Adaptive Framerates:** Feedback-based speed scaling belongs to Phase 3.
- **Autofocus & ROI Locking:** Automatic focus/zoom optimization is deferred to Phase 3.
- **Encryption Handshake:** Ephemeral AES-256 handshake and decryption are deferred to v2 security iterations.

</user_constraints>

<research_summary>
## Summary

Researched the browser APIs and libraries required to implement screen-to-camera file transmission. On the sender side, the `qrcode` package is selected to render Version 40 (2964 characters max in byte mode) canvas-based QR codes. The transmission loop uses `requestAnimationFrame` throttled by elapsed time deltas to animate frames at a user-customizable rate (1 to 15 FPS).

On the receiver side, camera access is requested at an ideal 720p resolution. Each frame is drawn to an offscreen canvas and processed by `jsQR` to extract decoded base64 strings. Because `jsQR` performs heavy CPU-bound image analysis, we throttle the scanning frequency to run at a max of 5–10 scans per second rather than every browser frame. This prevents browser thread lock and stuttering on lower-end devices.

**Primary recommendation:** Use `qrcode` to generate canvas elements dynamically on the sender. For scanning, pull frames from a `<video>` element, draw them to an offscreen `canvas`, and feed the `ImageData` into `jsQR` in a throttled animation loop. Reassemble frames progressively, using the chunk status grid to provide immediate visual feedback.

</research_summary>

<standard_stack>
## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `qrcode` | `^1.5.3` | QR Code generation | Industry-standard canvas generator supporting custom versions and ECC |
| `jsqr` | `^1.4.0` | In-browser QR decoding | Pure JS decoder that accepts raw RGBA arrays and decodes in under 100ms |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Native MediaDevices | Browser | Camera stream access | Requesting 720p user video feeds |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `jsqr` | `qr-scanner` | `qr-scanner` wraps `jsqr` with worker support but is harder to bundle in plain Vite apps; custom throttled loops provide similar responsiveness. |
| `qrcode` | `qrcode.react` | React wrapper. Plain JS `qrcode` is preferred as it gives direct access to canvas rendering callbacks, avoiding React render latency. |

**Installation:**
```bash
npm install qrcode jsqr
```
</standard_stack>

<architecture_patterns>
## Architecture Patterns

### Recommended Project Structure
```
web/src/
├── components/
│   ├── Sender.jsx       # File picker, chunker integration, canvas animation loop
│   └── Receiver.jsx     # Webcam feed, offscreen canvas scanner, reassembly store
├── core/
│   ├── chunker.js       # [Existing] Pack/unpack frames
│   ├── reedSolomon.js   # [Existing] RS error correction
│   └── compression.js   # [Existing] GZip helper
└── App.jsx              # Tab navigation routing between Sender and Receiver
```

### Pattern 1: Framerate-Throttled Animation Loop
Ensure loops run at precise FPS targets regardless of the display refresh rate (e.g. 144Hz screens).
```javascript
let lastFrameTime = 0;
let currentIndex = 0;
let isPlaying = true;
let fps = 5;

function animLoop(timestamp) {
  if (!isPlaying) return;
  requestAnimationFrame(animLoop);

  const delta = timestamp - lastFrameTime;
  const interval = 1000 / fps;

  if (delta >= interval) {
    lastFrameTime = timestamp - (delta % interval);
    renderQRFrame(currentIndex);
    currentIndex = (currentIndex + 1) % totalChunks;
  }
}
```

### Pattern 2: Camera Capture and Decoded Frame Dispatch
Stream webcam frames onto an offscreen canvas and throttle scanning calls.
```javascript
const video = document.createElement("video");
const canvas = document.createElement("canvas");
const ctx = canvas.getContext("2d");

function scanFrame() {
  if (video.readyState === video.HAVE_ENOUGH_DATA) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(imgData.data, imgData.width, imgData.height);
    
    if (code) {
      handleDecodedChunk(code.data);
    }
  }
  // Schedule next scan in 150ms (throttled)
  setTimeout(scanFrame, 150);
}
```

### Anti-Patterns to Avoid
- **Unthrottled `jsQR` loops:** Running `jsQR` on every single browser paint frame leads to UI freezes because image decoding is synchronous.
- **Ignoring device pixel ratios:** When drawing to screen canvases, ignoring scale ratios can cause QR codes to appear blurry, reducing camera recognition rates.
</architecture_patterns>

<dont_hand_roll>
## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| QR Code generation | Custom SVG matrix rendering | `qrcode` package | Margin alignment, version sizing, and mask calculations are highly complex |
| Image binarization | Custom grayscale/adaptive threshold algorithms | `jsqr` | jsQR has built-in binarizers optimized for scan detection |
| Animation timing | `setInterval` / `setTimeout` for UI redraws | `requestAnimationFrame` | Timer drift causes animation jitter, while requestAnimationFrame is frame-buffer synchronized |

</dont_hand_roll>

<common_pitfalls>
## Common Pitfalls

### Pitfall 1: Canvas Dimension Changes
- **What goes wrong:** Camera feed is drawn stretched or squashed, preventing QR detection.
- **Why it happens:** Canvas CSS size differs from the video source dimension ratio.
- **How to avoid:** Set canvas width/height attributes to the video’s `videoWidth` and `videoHeight` before drawing.

### Pitfall 2: Double-Triggering Manifest Chunks
- **What goes wrong:** The receiver keeps resetting its reassembly array whenever it scans the manifest chunk (index 0) repeatedly.
- **Why it happens:** The sender loops continuously, meaning chunk 0 is scanned multiple times.
- **How to avoid:** Check if the incoming manifest's session ID matches the active session. If it does, ignore redundant manifest packets.

### Pitfall 3: Browser Autoplay Policy Block
- **What goes wrong:** Video stream freezes or stays black.
- **Why it happens:** Browsers block video play calls unless the video is explicitly muted and configured with `playsInline`.
- **How to avoid:** Create the `<video>` with `muted = true`, `playsInline = true`, and `autoplay = true`.

</common_pitfalls>

<code_examples>
## Code Examples

### Rendering QR Code to Canvas
```javascript
import QRCode from 'qrcode';

function drawQR(canvasElement, textString) {
  QRCode.toCanvas(canvasElement, textString, {
    version: 40,
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 400
  }, (error) => {
    if (error) console.error("QR Render Error:", error);
  });
}
```

### Progressive Chunk Reassembly Store
```javascript
class TransferSession {
  constructor(manifest) {
    this.session = manifest.session;
    this.total = manifest.total;
    this.chunks = new Array(manifest.total);
    this.chunks[0] = manifest; // Index 0 is the manifest
    this.receivedCount = 1;
  }

  addChunk(index, payloadStr) {
    if (this.chunks[index]) return false; // Duplicate
    this.chunks[index] = payloadStr;
    this.receivedCount++;
    return true;
  }

  isComplete() {
    return this.receivedCount === this.total;
  }
}
```
</code_examples>

<sota_updates>
## State of the Art (2025-2026)

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `getUserMedia` with fixed constraints | Ideal + fallback queries | 2024 | Prevents browser crashes on strict constraint violations |
| DOM-based QR updates | Canvas-based image swapping | 2023 | Avoids heavy DOM reflow triggers during high-speed animation loops |

</sota_updates>

<sources>
## Sources

### Primary (HIGH confidence)
- `https://github.com/cozmo/jsQR` — Official API docs.
- `https://www.npmjs.com/package/qrcode` — Version 40 configuration parameters.

### Secondary (MEDIUM confidence)
- MDN Web Docs: MediaDevices.getUserMedia constraints guidelines.

</sources>

<metadata>
## Metadata

**Research scope:**
- Core technology: Canvas API, MediaDevices Web API.
- Ecosystem: `qrcode`, `jsqr`, `fflate`.
- Patterns: requestAnimationFrame loops, progressive reassembly arrays.

**Confidence breakdown:**
- Standard stack: HIGH
- Architecture: HIGH
- Pitfalls: HIGH

**Research date:** 2026-07-14
**Valid until:** 2026-08-14
</metadata>

---

*Phase: 02-visual-transmission-reception*
*Research completed: 2026-07-14*
*Ready for planning: yes*
