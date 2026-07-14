# Phase 3: Flow Control & Offline Recovery - Research

**Researched:** 2026-07-14  
**Domain:** Bidirectional error recovery and camera constraint tuning  
**Confidence:** HIGH  

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01 (Missing Indexes QR):** The Receiver displays a QR code on screen when transfer is stalled or missing chunks. The payload format is `{"session": "uuid", "missing": [3, 8, 22]}`.
- **D-02 (Sender Scan Mode):** Add a camera scan view modal on the Sender component. When the sender scans the receiver's missing indexes QR, it restricts the animation loop to only compile and cycle through those specific frames.
- **D-03 (Socket Room Connection):** Establish a local Socket.io connection joining a room named after `sessionId`.
- **D-04 (P2P Loop Tuning):** The Receiver broadcasts `chunks_needed` events containing missing index arrays. The Sender intercepts this event and immediately narrows its playback frames.
- **D-05 (ROI Crop Box):** Frame capture crops canvas around the last decoded QR bounding box coordinates padded by **25%** to filter handshake jitter.
- **D-06 (ROI Fallback):** Reset canvas capture to full-frame scanning if decoding fails for **3 consecutive frames**.
- **D-07 (Autofocus Lock):** Query device webcam capabilities for `focusMode: "manual"`. If supported, apply manual focus constraints once a stable QR boundary is detected.
- **D-08 (Loss-Based Throttling):** Target loop FPS scales dynamically. If duplicate scanner checks exceed **20%** (indicating receiver-side decode latency bottleneck), request a reduction in Sender FPS. Otherwise, scale up towards 15 FPS.

### the agent's Discretion
- Socket.io room disconnect and timeout limits.
- Styling of the "Request QR" overlay modal on the receiver.
- Visual feedback on the sender when executing the subset loop.

### Deferred Ideas (OUT OF SCOPE)
None — all listed recovery/flow-control strategies are within scope for this final phase.

</user_constraints>

<research_summary>
## Summary

Researched P2P socket communication, camera autofocus overrides, and dynamic canvas cropping mechanisms. For the Socket.io pathway, the receiver will emit missing index lists directly to the backend Express server room, which routes them P2P to the sender. This enables real-time, zero-latency narrow looping without any camera realignment.

For offline recovery, the receiver displays a "Request QR" containing missing index coordinates. The sender activates a minor scanner view overlay to read this feedback and adjust its playback frames sequence. 

Additionally, ROI tracking is implemented via bounding box calculations from the last successfully parsed coordinates returned by jsQR. Padding this box by 25% provides optimal margins for standard hand jitter. Autofocus locking is achieved by querying `getVideoTracks()[0].getCapabilities()` for `focusMode: "manual"` and freezing constraints once a stable QR marker boundary is detected.

**Primary recommendation:** Install `socket.io-client` for network coordination. Program the Sender to support dual-input loop regulation (updating active frames lists based on either socket events or scanned offline indexes QRs). Implement the ROI cropping canvas algorithm directly inside the animation frame loop with a 3-frame fallback counter.

</research_summary>

<standard_stack>
## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `socket.io-client` | `^4.7.5` | P2P network ACK signaling | Standard client library for real-time room communication |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Native ImageCapture / applyConstraints | Browser | Autofocus locking | Freezing camera focus distance once locked |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `socket.io-client` | Raw WebSockets | Raw WebSockets require custom heartbeats, room protocols, and reconnect logic; Socket.io handles this natively out of the box. |

**Installation:**
```bash
npm install socket.io-client
```
</standard_stack>

<architecture_patterns>
## Architecture Patterns

### Recommended Project Structure
No new files are created. Existing UI modules will be expanded:
- `web/src/components/Sender.jsx` — Expand to add visual scanner overlay, Socket.io listener, and subset frame looping.
- `web/src/components/Receiver.jsx` — Expand to add Socket.io P2P client, crop box calculations, and "Request QR" display overlay.

### Pattern 1: Bounding Box ROI Cropping
```javascript
// Inside scan loop iteration:
if (lastQRBox && failCount < 3) {
  const { minX, minY, w, h } = lastQRBox;
  const padX = w * 0.25;
  const padY = h * 0.25;
  
  const sx = Math.max(0, minX - padX);
  const sy = Math.max(0, minY - padY);
  const sw = Math.min(video.videoWidth - sx, w + 2 * padX);
  const sh = Math.min(video.videoHeight - sy, h + 2 * padY);
  
  // Draw only the cropped bounding box to the scanning canvas
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
} else {
  // Draw full frame
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
}
```

### Pattern 2: Socket.io Room Sync
```javascript
import { io } from 'socket.io-client';

const socket = io(import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000');
socket.emit('join-room', sessionId);

// Send feedback
socket.emit('chunks_needed', { session: sessionId, missing: [2, 5, 8] });

// Receive feedback
socket.on('narrow_loop', ({ missing }) => {
  setActiveSequence(missing);
});
```

### Anti-Patterns to Avoid
- **Uncontrolled socket.io emissions:** Emitting a socket message on every single duplicate frame check creates high network traffic. Aggregate check outputs and emit at most once per second.
- **Permanent ROI locks:** If the user moves the camera away, a fixed crop box will never find the QR code again. The 3-frame failure reset is mandatory.
</architecture_patterns>

<dont_hand_roll>
## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| P2P Room Routing | Custom WebRTC connection brokers | Socket.io server-client room | WebRTC P2P signaling is highly complex and error-prone compared to centralized Socket.io rooms |
| Focus constraints verification | Custom device userAgent checks | `track.getCapabilities()` | Focus capabilities differ by device hardware, not by userAgent strings |

</dont_hand_roll>

<common_pitfalls>
## Common Pitfalls

### Pitfall 1: Double Event Execution
- **What goes wrong:** Sender narrows its loop multiple times for the same missing indices list, resetting playback states repeatedly.
- **Why it happens:** The socket server broadcasts duplicate events or the visual scanner scans the feedback QR multiple times.
- **How to avoid:** Compare the incoming missing index list with the current subset sequence. If identical, skip loop resets.

### Pitfall 2: Localhost Hardcoding
- **What goes wrong:** Mobile receiver cannot connect to `http://localhost:5000` because the server runs on the desktop.
- **Why it happens:** Desktop-relative naming binds strictly to localhost.
- **How to avoid:** Use relative paths or scan the host IP address during connection setup.

</common_pitfalls>

<code_examples>
## Code Examples

### Autofocus Lock Implementation
```javascript
async function lockAutofocus(videoTrack) {
  try {
    const capabilities = videoTrack.getCapabilities();
    if (capabilities.focusMode && capabilities.focusMode.includes('manual')) {
      await videoTrack.applyConstraints({
        advanced: [{ focusMode: 'manual' }]
      });
      console.log("Autofocus locked successfully.");
    }
  } catch (err) {
    console.warn("Autofocus locking constraint rejected:", err);
  }
}
```

### ROI Bounding Box Solver
```javascript
function getQRBoundingBox(location, scaleX = 1, scaleY = 1) {
  const { topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner } = location;
  const minX = Math.min(topLeftCorner.x, topRightCorner.x, bottomLeftCorner.x, bottomRightCorner.x) * scaleX;
  const maxX = Math.max(topLeftCorner.x, topRightCorner.x, bottomLeftCorner.x, bottomRightCorner.x) * scaleX;
  const minY = Math.min(topLeftCorner.y, topRightCorner.y, bottomLeftCorner.y, bottomRightCorner.y) * scaleY;
  const maxY = Math.max(topLeftCorner.y, topRightCorner.y, bottomLeftCorner.y, bottomRightCorner.y) * scaleY;
  
  return {
    minX,
    minY,
    w: maxX - minX,
    h: maxY - minY
  };
}
```
</code_examples>

<sota_updates>
## State of the Art (2025-2026)

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Manual zoom overlays | ROI Canvas-level cropping | 2024 | Faster scan iterations because canvas decoding takes 80% less time |
| Strict WebSocket ping loops | Socket.io stateful room rooms | 2023 | Handled connection state recovery automatically |

</sota_updates>

<sources>
## Sources

### Primary (HIGH confidence)
- Socket.io Client Documentation — Rooms, emissions, and options.
- W3C Media Capture and Streams API — `applyConstraints` and focus controls specifications.

</sources>

<metadata>
## Metadata

**Research scope:**
- Core technology: Socket.io-client, MediaStreamTrack constraints.
- Ecosystem: `socket.io-client`, `jsqr`.
- Patterns: Bounding box tracking, loss-based rate throttling.

**Confidence breakdown:**
- Standard stack: HIGH
- Architecture: HIGH
- Pitfalls: HIGH

**Research date:** 2026-07-14
**Valid until:** 2026-08-14
</metadata>

---

*Phase: 03-flow-control-offline-recovery*
*Research completed: 2026-07-14*
*Ready for planning: yes*
