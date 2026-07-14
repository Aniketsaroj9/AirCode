# Phase 05: Android App: Visual Link (Transmission & Scanning) - Research

## Research Summary

This phase implements the visual transmission and scanning capabilities of the AirCode Android application:
1. **Sender (AND-GEN):** Takes the TransferSession chunks, encodes each to a Version 40, Level M ECC QR code using ZXing, and displays them sequentially at 1.5 fps on a Compose canvas with play/pause/reset controls.
2. **Receiver (AND-SCAN):** Uses CameraX to open a 720p viewfinder, feeds frames asynchronously to the ML Kit Barcode Scanning API, retrieves base64 chunk string payloads, performs Reed-Solomon error correction, and outputs parsed chunks.

---

## Technical Options and Decisions

### 1. Animated QR Generation (ZXing)
- **Library Selection:** `com.google.zxing:core:3.5.3`. This is a pure Java library for generating bit matrices.
- **QR Parameters:**
  - Version: 40 (177x177 modules).
  - Error Correction Level: M (corrects up to ~15% errors).
  - Width/Height: Scaled dynamically to screen width.
- **Conversion to Compose Bitmap:**
  - Convert `BitMatrix` to an Android `Bitmap`.
  - Draw the `Bitmap` on a Jetpack Compose `Canvas` or wrap it in a `BitmapPainter` within an `Image` composable.
  - Performance: Generating a Version 40 QR bitmap takes ~1-3ms on typical modern devices; doing this on-demand or pre-caching are both viable. Pre-caching in the background yields zero UI thread overhead.

### 2. CameraX Viewfinder and ML Kit Scanning
- **Libraries:**
  - CameraX: `androidx.camera:camera-camera2`, `androidx.camera:camera-lifecycle`, `androidx.camera:camera-view`.
  - ML Kit: `com.google.mlkit:barcode-scanning:17.2.0`.
- **Viewfinder Resolution:** Set CameraX `ImageAnalysis` and `Preview` target resolution to 720p (`720x1280` or `1280x720`).
- **Asynchronous Processing (D-08 Parity):**
  - Implement custom `ImageAnalysis.Analyzer`.
  - Set backpressure strategy to `ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST` so slow scans don't pool frame buffers and cause memory pressure.
  - Run ML Kit's `BarcodeScanner.process(InputImage)` asynchronously on a dedicated executor thread pool (`Executors.newSingleThreadExecutor()`).
  - Close the CameraX `ImageProxy` inside ML Kit's `.addOnCompleteListener` block to release the image buffer.

---

## Implementation Details

### Jetpack Compose Configuration
We must add Compose dependencies to `android/app/build.gradle.kts`:
```kotlin
android {
    ...
    buildFeatures {
        compose = true
    }
    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.8" // compatible with Kotlin 1.9.22
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.02.00")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.8.2")
    ...
}
```

### QR Generation Logic
```kotlin
fun generateQrBitmap(content: String, size: Int): Bitmap {
    val hints = mapOf(
        EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M,
        EncodeHintType.CHARACTER_SET to "UTF-8",
        EncodeHintType.MARGIN to 1
    )
    val bitMatrix = MultiFormatWriter().encode(content, BarcodeFormat.QR_CODE, size, size, hints)
    val pixels = IntArray(size * size)
    for (y in 0 until size) {
        val offset = y * size
        for (x in 0 until size) {
            pixels[offset + x] = if (bitMatrix.get(x, y)) Color.BLACK else Color.WHITE
        }
    }
    return Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).apply {
        setPixels(pixels, 0, size, 0, 0, size, size)
    }
}
```

---

## Verification Plan

### Automated Verification
- Unit tests validating:
  - QR frame sequence generation (e.g. `ZXing` encoder generates non-null Bitmaps).
  - Timing controller ticking correctly at 1.5 fps.
  - Receiver parser processing ML Kit result strings, handling Reed-Solomon decoding of corrupted data frames.

### Manual Verification
- Deploying the app on a physical device, verifying the CameraX preview shows up, and verifying that the Sender QR code is readable by standard scanner apps.
