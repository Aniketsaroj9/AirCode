## Plan Summary: 06-B — Android App: Reassembly, Decompression, and MediaStore Saving

**Status:** Complete  
**Commit:** 8e837ee  
**Completed:** 2026-07-14  
**Depends on:** 06-A (Viewfinder ROI Crop & Tap-to-Focus)

### What was built

1. **`FileReassembler.kt`** — Implemented file stitching engine that verifies index map ranges from `1` up to `totalChunks - 1` (payload elements), decodes base64 strings (NO_WRAP), decompresses GZIP byte packages conditionally, and asserts final output SHA-256 matches the manifest expectations.

2. **`StorageHelper.kt`** — Implemented system download folders writer that queries MediaStore for duplicates, increments names sequentially (e.g. `filename (1).ext`), sets Android 10+ relative paths to Download folder and locks/releases `IS_PENDING` properties during streaming output writes.

3. **`ReceiverViewModel.kt`** — Integrates all packet scanning lifecycle states (Idle/Scanning/Reassembling/Success/Error). Receives raw decoded texts, handles Manifest JSON mappings, caches data frames, and auto-initiates reassembly once expected sizes are satisfied.

4. **Receiver Screen Integration** — Refactored `ReceiverScreen.kt` to bind the new ViewModel. Displays reassembly processing status spinners, maps final successes or parsing exceptions on screen, and links MainActivity view model instantiations.

5. **Unit & Instrumented Tests** —
   - `FileReassemblerTest.kt`: Verifies happy path decompression loops on raw/gzipped text files, missing frames return constraints, and hash checks.
   - `StorageHelperTest.kt`: Android instrumented verification showing multiple successive writes query MediaStore and increment files.

### Key decisions
- Threading: Reassembly loops and MediaStore output writes are explicitly structured to run in the background on the IO dispatcher (`Dispatchers.IO`).
- Lock controls: Set `IS_PENDING` to 1 on MediaStore records to avoid other apps querying files while writing, resetting to 0 when completed.

### Key files created/modified
- `android/app/src/main/java/com/aircode/core/FileReassembler.kt`
- `android/app/src/main/java/com/aircode/core/StorageHelper.kt`
- `android/app/src/main/java/com/aircode/ui/ReceiverViewModel.kt`
- `android/app/src/main/java/com/aircode/ui/ReceiverScreen.kt`
- `android/app/src/main/java/com/aircode/ui/MainActivity.kt`
- `android/app/src/test/java/com/aircode/core/FileReassemblerTest.kt`
- `android/app/src/androidTest/java/com/aircode/core/StorageHelperTest.kt`
