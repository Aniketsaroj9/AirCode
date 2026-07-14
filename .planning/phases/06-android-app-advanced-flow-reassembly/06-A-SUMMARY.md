## Plan Summary: 06-A — Android App: Viewfinder ROI Crop & Tap-to-Focus

**Status:** Complete  
**Commit:** ba99f8f  
**Completed:** 2026-07-14

### What was built

1. **Tap-to-Focus Lock** — Wired a Compose touch listener to the CameraX `PreviewView` container in `ReceiverScreen.kt`. It constructs a `FocusMeteringAction` targeted at the touch coordinates and starts focus metering, locking focus for 5 seconds before returning to Continuous Auto Focus (CAF).

2. **Dynamic ROI Crop** — Modified `QrImageAnalyzer.kt` to extract the bounding box coordinates from successfully decoded QR codes. It expands these coordinates by a 20% safety margin and sets it as the active `cropRect` on successive frame buffers, narrowing down scan area size and accelerating decodes. If detection fails for 3 consecutive frames, the crop bounds are reset to full frame.

### Key decisions
- ROI expansion factor set to 20% to accommodate hand tremors while scanning.
- Safety checks built into CropRect bounds query to coerce rectangular coordinates within active image bounds.

### Key files created/modified
- `android/app/src/main/java/com/aircode/ui/ReceiverScreen.kt`
- `android/app/src/main/java/com/aircode/core/QrImageAnalyzer.kt`
