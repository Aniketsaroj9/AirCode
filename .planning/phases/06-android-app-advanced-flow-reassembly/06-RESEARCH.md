# Phase 06: Android App: Advanced Flow & Reassembly - Research

## Research Summary

This phase completes the receiver capabilities of the AirCode Android application:
1. **Dynamic ROI Crop (AND-ROI):** Restricts the scan window using previous QR positions, cropping the frame buffers dynamically to optimize scan throughput.
2. **Tap-to-Focus & Lock (AND-ROI):** Intercepts touch events on the viewfinder, converts coordinates to metering points, and triggers a 5-second CameraX focus lock.
3. **Reassembly & Decompression (AND-REASSEMBLY):** Orchestrates sorting, Base64 stitching, decryption (reserved), GZIP decompression, and SHA-256 verification.
4. **MediaStore saving (AND-REASSEMBLY):** Writes restored file bytes into the system Downloads folder, handling duplicate collisions cleanly.

---

## Technical Options and Decisions

### 1. Viewfinder Tap-to-Focus
- **CameraX Metering API:**
  - Utilize `camera.cameraControl.startFocusAndMetering(FocusMeteringAction)`.
  - Convert Compose tap offsets into CameraX `MeteringPoint` coordinates using `PreviewView.getMeteringPointFactory().createPoint(x, y)`.
  - Set `FocusMeteringAction.Builder` duration auto-cancel to 5 seconds.

### 2. Region of Interest (ROI) Cropping
- **ImageProxy cropRect:**
  - Instead of copying byte arrays, modify the crop rectangle of the CameraX frame buffer via `ImageProxy.setCropRect(Rect)`.
  - On the first decode, extract the barcode's bounding box `Rect`. Expand it by ~20% padding to account for hand shake.
  - Apply this `Rect` to subsequent frames. ML Kit only processes the cropped segment, drastically reducing the search space and latency.

### 3. Decompression & Reassembly
- **Stitching:**
  - Ensure all chunks `1 until total` are present in the map.
  - Stitch the payload base64 strings: `val combinedBase64 = (1 until total).joinToString("") { map[it]!! }`.
  - Decode standard Base64: `val processedBytes = Base64.decode(combinedBase64, Base64.NO_WRAP)`.
- **GZIP Decompression:**
  - Use `java.util.zip.GZIPInputStream`.
  ```kotlin
  fun decompressGzip(compressedBytes: ByteArray): ByteArray {
      return java.io.ByteArrayInputStream(compressedBytes).use { bis ->
          java.util.zip.GZIPInputStream(bis).use { gis ->
              gis.readBytes()
          }
      }
  }
  ```
- **Integrity Validation:**
  - Hash raw bytes via `MessageDigest.getInstance("SHA-256")`.
  - Hex-encode and compare against the manifest's `sha256` value.

### 4. MediaStore Storage Saving
- **Permissions:** Android 10+ (API 29+) does not require write storage permissions to write files to shared directories like `Downloads` via `MediaStore`.
- **MediaStore Insert Logic:**
  ```kotlin
  val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
      put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
      put(MediaStore.MediaColumns.IS_PENDING, 1)
  }
  ```
- **Collision Resolution:**
  - Check file existence using query queries on the URI.
  - If a file exists, find the next increment `name (1).ext`, `name (2).ext` recursively.

---

## Verification Plan

### Automated Tests
- Unit tests verifying:
  - GZIP decompression loops against original strings.
  - MediaStore collision logic resolves filename increments correctly.
  - Reassembly stiching maps chunk lists to identical file bytes.

### Manual Verification
- Point the camera at a Sender QR, tap the screen to check focus locks, check scanning progress bar increments, and verify the fully assembled file appears in the device's Downloads directory.
