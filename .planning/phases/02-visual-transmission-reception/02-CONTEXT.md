# Phase 2: Visual Transmission & Reception - Context

**Gathered:** 2026-07-14  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Establish the visual screen-to-camera transmission link and complete client-side file restoration. This includes:
- Animated QR code display of binary chunks using `requestAnimationFrame`.
- Camera feed capture, frame scanning using `jsQR`, packet header validation, duplicate suppression, and error correction.
- File reassembly verification and browser blob download.

</domain>

<decisions>
## Implementation Decisions

### Framerate & Playback Controls
- **D-01 (Default Framerate):** Loop animated QR codes at a default of **5 FPS** (200ms per frame) to ensure reliable capturing on standard cameras.
- **D-02 (Manual Override Slider):** Provide a manual FPS speed slider supporting adjustment between **1 FPS and 15 FPS** so users can tune transmission rates.
- **D-03 (Playback States):** Implement Play, Pause, and Reset buttons for the loop animation.
- **D-04 (Frame-by-Frame Steps):** Include Next Frame and Prev Frame step buttons, allowing users to freeze and step through sequence frames for troubleshooting.

### QR Code Generation
- **D-05 (Generation Library):** Use the standard npm `qrcode` library to generate canvas-based QR codes.
- **D-06 (Format Standards):** Enforce Version 40, Level M Error Correction (ECC), and a 2-module margin/quiet zone.

### Camera feed & Scanning
- **D-07 (Constraints):** Request a `1280x720` (720p) video stream with `facingMode: "environment"` to capture fine details of Version 40 QRs.
- **D-08 (Webcam Fallback):** Fall back to standard `640x480` resolution constraints if the device rejects 720p settings.
- **D-09 (QR Scanner):** Integrate `jsQR` to decode frames drawn on an offscreen canvas, targeted to complete in under 200ms per frame.

### UI Progress Aesthetics
- **D-10 (Visual Progress Grid):** Display a premium interactive grid of small indicator boxes representing each chunk index (e.g. 0 to totalChunks-1). 
- **D-11 (State Colors):** Boxes start as light grey/outline, turn amber when being processed/retried, and turn green when successfully decoded, Reed-Solomon verified, and stored.

### the agent's Discretion
- Spacing and grid wrap configurations for chunk indicator boxes.
- CSS/Tailwind layouts for the sender/receiver tab view splits.
- Camera access request state indicators (e.g. loading spin/permission alert UX).

</decisions>

<canonical_refs>
## Canonical References

### Requirements & Goals
- `.planning/ROADMAP.md` — Phase 2 Success Criteria and goals.
- `.planning/REQUIREMENTS.md` — Requirements TX-01, TX-02, RX-01, RX-04, ASM-01, ASM-02, ASM-04, ASM-05.

### Data Formats & Protocols
- `DATAFLOW.md` — Detailed chunk header fields, flags, and sequence ordering logic.
- `TECHSTACK.md` — Library baseline configs and web conventions.

</canonical_refs>

<specifics>
## Specific Ideas

- "We want a visual progress experience that feels premium — a grid of chunk boxes turning green in real-time is highly informative and visually satisfying compared to a simple progress bar."
- Playback step controls will help users freeze on a specific frame to test camera capabilities or manually decode test segments.

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `web/src/core/chunker.js` — Provides `createChunks` and `parseChunk` to wrap and parse payloads.
- `web/src/core/reedSolomon.js` — Provides `rsDecode` to correct errors in parsed payloads.
- `web/src/core/compression.js` — Provides `gunzipSync` to restore GZipped binaries.

### Integration Points
- `web/src/App.jsx` — Will contain the primary interface with Tabs for "Sender" and "Receiver" views.

</code_context>

<deferred>
## Deferred Ideas

- **Adaptive Framerates:** Feedback-based speed scaling belongs to Phase 3.
- **Autofocus & ROI Locking:** Automatic focus/zoom optimization is deferred to Phase 3.
- **Encryption Handshake:** Ephemeral AES-256 handshake and decryption are deferred to v2 security iterations.

</deferred>

---

*Phase: 02-visual-transmission-reception*
*Context gathered: 2026-07-14*
