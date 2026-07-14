# Phase 08: Python Optimization Microservice - Context

**Gathered:** 2026-07-14  
**Status:** Ready for planning  
**Source:** Interactive discussion (gsd-discuss-phase 8)

<domain>
## Phase Boundary

Implement the Python FastAPI microservice for magic-byte file analysis and Reed-Solomon parity logging:
- **FastAPI Server:** Initialize a Python project inside `microservice/` folder at the root. Run via Uvicorn on port 8000.
- **Node.js relay:** Node.js Express server acts as a reverse proxy, relaying client calls on `/api/analyze` and `/api/parity` to Python microservice on port 8000. Consolidates ports and avoids client CORS configuration issues.
- **Magic-Byte Analysis:** Endpoint `/analyze` receives file binary data and inspects MIME type using `python-magic` (with `python-magic-bin` for Windows compatibility). Falls back to a pure-python dictionary mapping of the first 8 bytes if `libmagic` fails to load. Returns MIME type and recommended compression (e.g. skip for media).
- **Parity Logs:** Endpoint `/parity` logs session ID, error correction status, and total count of corrected/fixed bytes using `reedsolo`.

</domain>

<decisions>
## Implementation Decisions

### Project Setup & Launcher
- **D-01 (Folder Structure):** Project resides in `microservice/` folder at the root. `requirements.txt` includes:
  - `fastapi`
  - `uvicorn`
  - `python-magic`
  - `python-magic-bin` (Windows compatibility)
  - `reedsolo`
- **D-02 (Server Engine):** Run the FastAPI server via `uvicorn main:app --host 0.0.0.0 --port 8000 --reload`.

### Integration & Relay Routing
- **D-03 (Express Proxy Relay):** Add routes to the Express server inside `server/index.js`:
  - `POST /api/analyze` relays payload to `POST http://localhost:8000/analyze`
  - `POST /api/parity` relays payload to `POST http://localhost:8000/parity`
  - Relay uses standard Node `fetch` API.

### Magic-Byte Endpoint (`/analyze`)
- **D-04 (MIME Detection):** Read the first 2048 bytes of the uploaded file. Query `magic.from_buffer(buffer, mime=True)`.
- **D-05 (Pure-Python Fallback):** If `python-magic` throws import or DLL loading errors, parse magic bytes using a header mapping:
  - `\xFF\xD8\xFF` -> `image/jpeg`
  - `\x89PNG\r\n\x1a\n` -> `image/png`
  - `GIF87a` / `GIF89a` -> `image/gif`
  - `RIFF` ... `WEBP` -> `image/webp`
  - `PK\x03\x04` -> `application/zip`
- **D-06 (Response Schema):** Return JSON:
  ```json
  {
    "mime": "image/png",
    "compressible": false,
    "suggestion": "SKIP"
  }
  ```

### Parity Log Endpoint (`/parity`)
- **D-07 (Logs Schema):** Endpoint `/parity` accepts:
  ```json
  {
    "session": "uuid-v4",
    "status": "success",
    "corrected_bytes": 4
  }
  ```
- Logs values to console output or a local text file `parity_logs.txt`.

</decisions>

<canonical_refs>
## Canonical References

- [server/index.js](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/server/index.js) — Signaling server to add proxy routes
- [android/app/src/main/java/com/aircode/core/Compressor.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/core/Compressor.kt) — Kotlin magic detection parity reference
- `.planning/REQUIREMENTS.md` — PY-OPT requirements

</canonical_refs>

<specifics>
## Specific Ideas

- The backend Express server will mount a simple proxy handler using Express JSON body parsers to relay raw buffers to the Python service.
- The Python service will use FastAPI's `UploadFile` or raw bytes `Request.body` parameters to receive file inputs.

</specifics>

<deferred>
## Deferred Ideas

- **Database persistence:** Logging metrics to MongoDB or databases is deferred. Simple console and text file appending are sufficient for Phase 8.

</deferred>
