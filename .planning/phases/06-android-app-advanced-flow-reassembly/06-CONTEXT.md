# Phase 06: Android App: Advanced Flow & Reassembly - Context

**Gathered:** 2026-07-14  
**Status:** Ready for planning  
**Source:** Interactive discussion (gsd-discuss-phase 6)

<domain>
## Phase Boundary

Implement the advanced CameraX viewfinder features, reassembly logic, decryption, and storage operations on the Android Receiver side:
- **Viewfinder adjustments:** Dynamically update camera focus locks on tap (metering for 5 seconds before returning to CAF) and calculate Region of Interest (ROI) cropping using ML Kit bounding boxes to optimize frame scan rates.
- **Reassembly engine:** Store scanned chunks inside an in-memory Map in `ReceiverViewModel`, track completion status, perform Reed-Solomon correction, merge Base64 payload blocks, decrypt if encrypted (for future parity), decompress using standard Java GZIP streams, and verify SHA-256 integrity.
- **Save Operation:** Use Android `MediaStore` to save the restored files into the system Downloads folder, resolving filename collisions by appending an incrementing number (e.g. `file (1).ext`).

</domain>

<decisions>
## Implementation Decisions

### Viewfinder & Lens Control
- **D-01 (Dynamic ROI Crop):** Calculate ROI coordinates from ML Kit barcode bounding boxes, cropping subsequent frame buffers before passing to the ML Kit barcode scanner to minimize scanning latency.
- **D-02 (Tap-to-focus & Lock):** Clicking anywhere on the viewfinder screen triggers CameraControl's focus and metering at the tap coordinates, locking focus for 5 seconds before reverting to Continuous Auto Focus (CAF).

### Reassembly Engine
- **D-03 (In-memory Storage):** Chunks are held in an in-memory Map (`mutableStateMapOf<Int, String>`) inside the `ReceiverViewModel`. The cache is fully cleared upon clicking cancel, session reset, or completion.
- **D-04 (Decompression & Integrity):**
  - If header flag represents compression (`FLAG_COMPRESSED`), route raw bytes through a Java `GZIPInputStream` wrapper.
  - Compute SHA-256 hash of the fully decompressed raw bytes and match against the manifest's `sha256` value to guarantee 100% integrity.

### Storage Operations
- **D-05 (MediaStore Downloads):** Write files directly to the shared system Downloads directory using `MediaStore.Downloads` API (supported in Android 10+ without requiring legacy storage permissions).
- **D-06 (Collision Handling):** If a file with the same name already exists, check file presence using content queries and append an incrementing number in the form `filename (1).ext` to the filename.

</decisions>

<canonical_refs>
## Canonical References

- [android/app/src/main/java/com/aircode/core/FileIngester.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/core/FileIngester.kt) — Ingestion reference
- [android/app/src/main/java/com/aircode/core/Compressor.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/core/Compressor.kt) — Decompression logic
- [android/app/src/main/java/com/aircode/core/QrImageAnalyzer.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/core/QrImageAnalyzer.kt) — Camera frame analyzer
- `.planning/REQUIREMENTS.md` — AND-ROI, AND-REASSEMBLY requirements

</canonical_refs>

<specifics>
## Specific Ideas

- Focus lock implementation can utilize `CameraControl.startFocusAndMetering` with an action configured to auto-cancel after 5 seconds.
- MediaStore saving relies on `ContentValues` with `displayName` and `IS_PENDING` set to 1 while writing, resetting to 0 when writing finishes.

</specifics>

<deferred>
## Deferred Ideas

- **P2P WebSocket feedback (SRV-SOCKET):** Signaling server connections and dynamic ack bitmap feedback are deferred to Phase 7.

</deferred>
