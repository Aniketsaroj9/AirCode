# Phase 3: Flow Control & Offline Recovery - Context

**Gathered:** 2026-07-14  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Implement dynamic channel parameter tuning and bidirectional packet recovery mechanisms. This includes:
- Region of Interest (ROI) canvas-level bounding box lock-on and autofocus constraint locks.
- Bidirectional offline feedback: Receiver displays a "Request QR" with missing chunk indices; Sender scans this QR to narrow its animation loop.
- Bidirectional online feedback: Local Socket.io link syncs missing chunk indices and adjusts loop frames.
- Loss-based adaptive framerate auto-throttling.

</domain>

<decisions>
## Implementation Decisions

### Visual Offline Recovery
- **D-01 (Missing Indexes QR):** The Receiver displays a QR code on screen when transfer is stalled or missing chunks. The payload format is `{"session": "uuid", "missing": [3, 8, 22]}`.
- **D-02 (Sender Scan Mode):** Add a camera scan view modal on the Sender component. When the sender scans the receiver's missing indexes QR, it restricts the animation loop to only compile and cycle through those specific frames.

### Socket.io WiFi ACK Pathway
- **D-03 (Socket Room Connection):** Establish a local Socket.io connection joining a room named after `sessionId`.
- **D-04 (P2P Loop Tuning):** The Receiver broadcasts `chunks_needed` events containing missing index arrays. The Sender intercepts this event and immediately narrows its playback frames.

### ROI & Autofocus Locks
- **D-05 (ROI Crop Box):** Frame capture crops canvas around the last decoded QR bounding box coordinates padded by **25%** to filter handshake jitter.
- **D-06 (ROI Fallback):** Reset canvas capture to full-frame scanning if decoding fails for **3 consecutive frames**.
- **D-07 (Autofocus Lock):** Query device webcam capabilities for `focusMode: "manual"`. If supported, apply manual focus constraints once a stable QR boundary is detected.

### Adaptive display framerate
- **D-08 (Loss-Based Throttling):** Target loop FPS scales dynamically. If duplicate scanner checks exceed **20%** (indicating receiver-side decode latency bottleneck), request a reduction in Sender FPS. Otherwise, scale up towards 15 FPS.

### the agent's Discretion
- Socket.io room disconnect and timeout limits.
- Styling of the "Request QR" overlay modal on the receiver.
- Visual feedback on the sender when executing the subset loop.

</decisions>

<canonical_refs>
## Canonical References

### Requirements & Goals
- `.planning/ROADMAP.md` — Phase 3 Success Criteria and plans.
- `.planning/REQUIREMENTS.md` — Requirements TX-03, RX-02, RX-03, FLOW-01, FLOW-02, ASM-03.

### Data Formats & Protocols
- `DATAFLOW.md` — Bidirectional visual channel flow contracts.

</canonical_refs>

<specifics>
## Specific Ideas

- "Visual offline recovery ensures the screen-to-camera connection remains 100% network-independent, while same-WiFi Socket.io acts as a high-speed accelerator when local connectivity is available."
- Auto-resetting the crop region after 3 frames of failure is critical so the receiver doesn't get permanently lost if the user pulls their phone away.

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `web/src/components/Sender.jsx` — Animation loop and playback controller.
- `web/src/components/Receiver.jsx` — Camera feed streaming and canvas scanner.

### Integration Points
- Backend server Node.js Socket.io environment (port / config variables).

</code_context>

<deferred>
## Deferred Ideas

None — all listed recovery/flow-control strategies are within scope for this final phase.

</deferred>

---

*Phase: 03-flow-control-offline-recovery*
*Context gathered: 2026-07-14*
