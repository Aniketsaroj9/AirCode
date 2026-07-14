# Phase 05: Android App: Visual Link - UI Specification

## 1. Visual Hierarchy & Theme

We follow the premium dark mode palette specified in AirCode UI guidelines:
- **Background:** Rich Dark HSL `#0B0C10` (pure dark status bar)
- **Surface / Cards:** Slate HSL `#1F2833` with 8% opacity overlay or rounded card borders
- **Primary Accent:** Cyber Cyan HSL `#66FCF1` (for progress indicators, buttons, active highlights)
- **Secondary Accent:** Cool Grey HSL `#C5C6C7`
- **Text Primary:** White HSL `#FFFFFF`
- **Text Secondary:** Slate Grey HSL `#A4B0BE`

---

## 2. Screens & Navigation Flow

### Screen A: Selector Screen (Home)
- **Header:** AirCode Brand Title in Cyber Cyan, bold typography.
- **Content:**
  - Card 1: "Send File"
    - Icon: Arrow Up / Upload symbol
    - Action: Launches Android file picker (`ACTION_OPEN_DOCUMENT`). When selected, redirects to Screen B.
  - Card 2: "Receive File"
    - Icon: Camera / Download symbol
    - Action: Requests camera permission and redirects to Screen C.

```
+------------------------------------------+
|                 AirCode                  |
+------------------------------------------+
|                                          |
|  +------------------------------------+  |
|  |             Send File              |  |
|  |           (Upload Icon)            |  |
|  +------------------------------------+  |
|                                          |
|  +------------------------------------+  |
|  |            Receive File            |  |
|  |           (Camera Icon)            |  |
|  +------------------------------------+  |
|                                          |
+------------------------------------------+
```

### Screen B: Sender Screen (QR Animation)
- **Header:** File Details Card (Name, original size, compressed status, chunk count).
- **Core Visual:**
  - Center: Rounded Card hosting the QR Code Canvas. Size scales dynamically to fill 80% width.
  - White block QR modules on pure black BitMatrix card container (retains readability).
- **Controls Panel:**
  - Progress bar under QR Code (Cyan fill representing current chunk index / total chunks).
  - Play/Pause Button (Cyan/Green toggle state).
  - Cancel/Reset Button (Gray).

```
+------------------------------------------+
| <- Send: myphoto.png                     |
+------------------------------------------+
|                                          |
|        +------------------------+        |
|        |                        |        |
|        |        [ QR CODE ]     |        |
|        |                        |        |
|        +------------------------+        |
|                                          |
|  [=========-------] Chunk 15 / 42        |
|                                          |
|          (Play/Pause)   (Stop)           |
+------------------------------------------+
```

### Screen C: Receiver Screen (CameraX Scanning)
- **Header:** Scan Progress Card (Shows "Align sender screen inside viewfinder...").
- **Viewfinder:**
  - Full-screen CameraX PreviewView at 720p.
  - Centered scanning overlay (Cyan corner brackets indicating scanning frame area).
- **Scan Status HUD:**
  - Displays percentage of chunks successfully decoded (e.g. `24 / 42 Chunks Captured`).
  - Text updates with incoming chunk indexes and Reed-Solomon correction indicators (e.g. `GF256 Corrected 2 errors`).

---

## 3. Micro-Animations & State Transitions

- **Button Press:** Simple scale-down bounce (0.95x) on tap.
- **QR Transition:** Sharp, instantaneous swaps (no crossfades or slide animations for QR frames — blending QR frames corrupts camera decodes!).
- **Progress Fill:** Smooth transition of the Cyan linear bar as chunk indices increment.
