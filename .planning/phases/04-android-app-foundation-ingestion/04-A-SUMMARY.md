## Plan Summary: 04-A — Android Core: ReedSolomon.kt & Compressor.kt

**Status:** Complete  
**Commit:** c6c0117  
**Completed:** 2026-07-14

### What was built

1. **Android project structure** — single-module Kotlin app under `android/`, packages mirroring the web layout (`com.aircode.core`, `com.aircode.ui`, `com.aircode.data`). `build.gradle.kts` with `compileSdk=34`, `minSdk=26`, coroutines + Gson dependencies only.

2. **`ReedSolomon.kt`** — Kotlin port of `web/src/core/reedSolomon.js`. Uses `IntArray` throughout for GF tables and polynomial arithmetic to avoid Kotlin's signed-byte range (-128..127). Primitive polynomial `0x11d`. Cross-platform parity verified: `rsEncode([1..8])` produces `[97,231,98,53,10,111,187,7]` — identical to JS output. Full Berlekamp-Massey → Chien search → Forney decoder included.

3. **`Compressor.kt`** — Kotlin port of `web/src/core/compression.js`. Detects 8 compressed file types via magic bytes using `.toInt() and 0xFF` for unsigned comparison. `GZIPOutputStream` (Java built-in, no third-party). Try-and-pick-smaller for unknown types.

4. **Unit tests** — 10 `ReedSolomonTest` tests including cross-platform parity match against JS reference values (PARITY8, PARITY5, PARITYFF, PARITYEMPTY). 18 `CompressorTest` tests covering all 8 magic byte formats, signed-byte getMagicHex gotcha, GZIP roundtrip.

### Key decisions
- `IntArray` (not `ByteArray`) for all GF arithmetic — prevents silent signed overflow
- `.toInt() and 0xFF` appears 5 times in `ReedSolomon.kt` — every GF table index masked
- `GZIPOutputStream` — no fflate or third-party compression library needed

### Key files created
- `android/app/build.gradle.kts`
- `android/app/src/main/AndroidManifest.xml`
- `android/app/src/main/java/com/aircode/core/ReedSolomon.kt`
- `android/app/src/main/java/com/aircode/core/Compressor.kt`
- `android/app/src/test/java/com/aircode/core/ReedSolomonTest.kt`
- `android/app/src/test/java/com/aircode/core/CompressorTest.kt`

### Issues / Deviations
None — all acceptance criteria met.
