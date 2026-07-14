---
phase: 8
wave: 1
plan_id: "08-A"
name: "Python Microservice: FastAPI Setup, Magic Analysis, and Express Relay"
requirements: "PY-OPT"
depends_on: []
files_modified:
  - "microservice/requirements.txt"
  - "microservice/main.py"
  - "server/index.js"
autonomous: true
---

# Plan: Python Microservice & Express Relay

Create the FastAPI service implementing MIME analysis, pure-python fallback queries, and reedsolo logs. Mount Express reverse proxy relays inside the signaling server.

---

## Tasks

<task>
<name>Initialize Python Microservice Setup</name>
<read_first>
- [08-CONTEXT.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/.planning/phases/08-python-optimization-microservice/08-CONTEXT.md)
</read_first>
<action>
Create `microservice/` folder.
Write `microservice/requirements.txt` containing dependencies: `fastapi`, `uvicorn`, `python-magic`, `python-magic-bin` (Windows support), and `reedsolo`.
Write `microservice/main.py` to initialize the FastAPI app.
</action>
<acceptance_criteria>
- `microservice/requirements.txt` exists.
- `microservice/main.py` exists and initializes a blank FastAPI app compiling without syntax errors.
</acceptance_criteria>
</task>

<task>
<name>Implement Magic-Byte Analysis Endpoint</name>
<read_first>
- [08-RESEARCH.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/.planning/phases/08-python-optimization-microservice/08-RESEARCH.md)
</read_first>
<action>
Add `/analyze` POST endpoint to `microservice/main.py`.
The endpoint accepts raw file binary bytes (e.g. from the request body or File upload).
Extract first 2048 bytes and identify MIME type using `magic.from_buffer`.
Integrate a try-catch block: if `magic` throws import errors, fall back to checking byte headers using a dictionary check of PNG, JPEG, GIF, ZIP, and GZIP bytes.
Determine compressibility: recommend `suggestion: "SKIP"` for media MIME types (e.g. image/jpeg, image/png, image/gif, image/webp, video/mp4, video/x-matroska, application/zip, application/x-gzip), and `suggestion: "COMPRESS"` for others.
</action>
<acceptance_criteria>
- `/analyze` endpoint successfully returns MIME type, compressibility, and recommendation.
- Pure-python fallback checks validate PNG and JPEG formats correctly when `libmagic` is mocked or absent.
</acceptance_criteria>
</task>

<task>
<name>Implement Parity Log Endpoint</name>
<read_first>
- [08-RESEARCH.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/.planning/phases/08-python-optimization-microservice/08-RESEARCH.md)
</read_first>
<action>
Add `/parity` POST endpoint to `microservice/main.py` accepting JSON body: `session`, `status`, and `corrected_bytes`.
Append data log entries to local file `parity_logs.txt`.
</action>
<acceptance_criteria>
- `/parity` endpoint returns success.
- Successfully writes logs to `parity_logs.txt` upon invocation.
</acceptance_criteria>
</task>

<task>
<name>Integrate reverse proxy routes in Express server</name>
<read_first>
- [server/index.js](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/server/index.js)
</read_first>
<action>
Modify `server/index.js`.
Add routes:
1. `POST /api/analyze` - Parses raw binary request bodies and relays them via Node `fetch` to `POST http://localhost:8000/analyze`.
2. `POST /api/parity` - Relays JSON bodies via `fetch` to `POST http://localhost:8000/parity`.
</action>
<acceptance_criteria>
- `server/index.js` compiles and runs successfully.
- Relays `/api/analyze` and `/api/parity` payloads to `localhost:8000` correctly.
</acceptance_criteria>
</task>

---

## Verification Plan

### Automated Tests
- Python tests in `microservice/test_main.py` validating `/analyze` and `/parity` responses.

### Manual Verification
- Deploy FastAPI service on port 8000, start Express server on port 5000, query `/api/analyze` on Express with an image payload, and confirm it outputs `"suggestion": "SKIP"`.
