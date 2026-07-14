---
phase: 03-flow-control-offline-recovery
plan: "01"
subsystem: ui
tags: [roi-cropping, autofocus, performance, metrics]
requires:
  - plan: "02-02"
    provides: Camera feed scanner and progressive reassembly store
provides:
  - Bounding box calculation based on parsed jsQR coordinates
  - ROI canvas dynamic cropping (25% padding) with 3-frame failure resets
  - Autofocus locking camera constraints (manual focus toggles)
  - Real-time transfer statistics (KB/s, elapsed seconds, ETA)
affects: [03-02-PLAN.md]
tech-stack:
  added: []
  patterns: [Padded canvas cropping calculations, autofocus locking constraints query]
key-files:
  modified: [web/src/components/Receiver.jsx, web/src/components/Sender.jsx]
key-decisions:
  - "Offsets sx and sy were added back to parsed cropped coordinates to restore original video frame spaces correctly"
  - "Autofocus locks were limited to devices supporting focusMode manual constraints"
patterns-established:
  - "Canvas sub-rectangle frame draw extraction to bypass processing full images"
  - "ETA remaining duration countdown metrics"
requirements-completed: [RX-02, RX-03, TX-03, ASM-03]
duration: 25min
completed: 2026-07-14
---

# Phase 3: Flow Control & Offline Recovery — Plan 01 Summary

**Implemented Region of Interest (ROI) dynamic cropping, camera focus locking constraints, real-time throughput metrics, and speed recommendation calculations**

## Performance

- **Duration:** 25 min
- **Started:** 2026-07-14T11:35:00Z
- **Completed:** 2026-07-14T12:00:00Z
- **Tasks:** 4 completed
- **Files modified:** 2

## Accomplishments
- Implemented ROI dynamic cropping: on scan lock, subsequent frame paints are cropped to a 25% padded sub-rectangle centered on the last known coordinates, speeding up subsequent decodes.
- Added a 3-frame scan failure reset fallback to restore full-frame video capture if tracking is broken.
- Wired up autofocus locking querying video tracks capabilities for manual focus constraints when boundaries are resolved.
- Displayed elapsed time, throughput speed in KB/s, and ETA remaining seconds dynamically under the progress grid.
- Implemented duplicate frame check rate calculations to suggest speed overrides.

## Task Commits
- ROI implementation & Autofocus locks: `46cdbba` (feat)

## Files Created/Modified
- `web/src/components/Receiver.jsx` - Main scanner loops, stats counters, and camera constraints logic.

## Decisions Made
- Multiplied crop start points `sx` and `sy` offsets back to decoded bounding box points to correctly track canvas coordinate shifting.
- Integrated stats displays directly above the indicators grid to retain clean space footprints.

## Deviations from Plan
None.

## Issues Encountered
None.

## User Setup Required
None.
