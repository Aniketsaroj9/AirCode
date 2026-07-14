# AirCode ✈️

AirCode is an offline visual-channel file transfer system that enables users to share files between devices using only a camera and a screen — **zero internet, zero Bluetooth, zero cables required**. 

Files are encoded into animated QR code sequences on the sender's screen and decoded by the receiver's camera, reconstructing the original file with complete data integrity.

---

## 🌌 Core Features & Architecture

AirCode is built as a complete cross-platform ecosystem:
*   **Web Client (`/web`):** A sci-fi holographic data terminal web frontend using React, TailwindCSS, and Three.js.
*   **Android App (`/android`):** Native Android app built in Kotlin, Jetpack Compose, CameraX (720p), and ML Kit Barcode scanning.
*   **Signaling Server (`/server`):** Node.js Express + Socket.io local network coordinator that tracks transfer progress and dynamically scales frame rates.
*   **Python Microservice (`/microservice`):** FastAPI helper service for magic-byte file signature lookups and error logs.

```mermaid
flowchart LR
    Sender[Web/Android Screen] -- "Animated QR Frames" --> Camera[Android/Web Camera]
    Receiver[Camera Analyzer] -- "Socket.io Feedback Loop\n(Missing Chunk Indexes)" --> Signaling[Signaling Server]
    Signaling -- "Speed Adjustments\n(0.5 - 5.0 FPS)" --> Sender
```

---

## 📂 Project Repository Structure

```
AirCode/
├── web/             # React + Tailwind + Three.js web client interface
├── android/         # Native Jetpack Compose + CameraX Android app
├── server/          # Node.js signaling room server (port 5000)
├── microservice/    # FastAPI mime checks & RS logs microservice (port 8000)
├── docs/            # Deep-dive system design sheets & specifications
└── README.md        # This entry point guide
```

---

## ⚙️ Setup & Installation

Follow these steps to run each system component on your machine:

### 1. Signaling Server (Node.js)
```bash
cd server
npm install
node index.js
```
*Runs on `http://localhost:5000`.*

### 2. Optimization Microservice (FastAPI)
Requires Python 3.9+:
```bash
cd microservice
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
*Runs on `http://localhost:8000`.*

### 3. Web Client (Vite React)
```bash
cd web
npm install
npm run dev
```
*Runs on `http://localhost:5173`.*

### 4. Android Mobile App
1. Enable **Developer Options** and **USB Debugging** on your phone.
2. Connect your mobile phone to your computer with a USB cable.
3. Open the `/android` folder in **Android Studio**.
4. Select your physical phone from the device dropdown list and click **Run (Play button)** or run:
   ```bash
   cd android
   ./gradlew installDebug
   ```

---

## 📶 Channel Specifications & Algorithms

*   **Header Format:** 27-byte big-endian binary envelope containing session UUID, frame index, total expected count, compression flags, and Reed-Solomon parity slots.
*   **Error Correction:** Reed-Solomon polynomial math over $GF(256)$ with an 8-byte parity block. Fixes up to 4 corrupted bytes per scanned QR.
*   **GZIP Filter:** File types are analyzed by the microservice; pre-compressed media types (PNG, JPEG, ZIP) skip GZIP to save receiver processing power.
*   **Adaptive Rate Loop:** If the receiver drops >10% of frames, the transmitter slows down dynamically (delay multiplies by 1.3x up to 2s); if loss drops below 2%, it speeds up (multiplies by 0.85x down to 200ms).

---

## 📜 Documentation Reference
Check our [docs/](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/docs/) folder for details:
- [Architecture Blueprint](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/docs/ARCHITECTURE.md)
- [Data Flow Specs](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/docs/DATAFLOW.md)
- [Tech Stack Details](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/docs/TECHSTACK.md)
- [Security Audits](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/docs/SECURITY.md)
