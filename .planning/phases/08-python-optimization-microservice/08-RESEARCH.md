# Phase 08: Python Optimization Microservice - Research

## Research Summary

This phase implements the Python FastAPI analytics microservice:
1. **Magic-Byte Analysis (PY-OPT):** Inspects binary byte headers to identify MIME type and suggest compression filters.
2. **Reverse Proxy Relay (PY-OPT):** Resolves CORS configurations by relaying Express traffic to the Python service.
3. **Parity Logging (PY-OPT):** Appends Reed-Solomon logs to a local file.

---

## Technical Options and Decisions

### 1. Python Magic-Byte Matching
- **Library Setup:**
  - `python-magic` wrapper binds to standard `libmagic` C libraries.
  - On Windows, `python-magic-bin` is required to bundle the necessary C binaries/DLLs dynamically.
- **Fallback Verification:**
  - If `import magic` or `magic.from_buffer` throws errors, we read the first 8 bytes of the input buffer and match against known magic byte signatures.
  ```python
  def get_mime_fallback(header: bytes) -> str:
      if header.startswith(b'\xff\xd8\xff'):
          return 'image/jpeg'
      elif header.startswith(b'\x89PNG\r\n\x1a\n'):
          return 'image/png'
      elif header.startswith(b'GIF87a') or header.startswith(b'GIF89a'):
          return 'image/gif'
      elif header.startswith(b'PK\x03\x04'):
          return 'application/zip'
      elif header.startswith(b'\x1f\x8b'):
          return 'application/x-gzip'
      return 'text/plain'
  ```

### 2. Node.js Express Proxy Relay Setup
- Relays incoming requests using Node's standard `fetch` API.
- Since files are uploaded, Express must capture raw/multipart buffers. We can parse binary files using Express `raw` body parsers.
  ```javascript
  app.use('/api/analyze', express.raw({ type: '*/*', limit: '1mb' }));
  app.post('/api/analyze', async (req, res) => {
      try {
          const response = await fetch('http://localhost:8000/analyze', {
              method: 'POST',
              body: req.body,
              headers: { 'Content-Type': req.headers['content-type'] }
          });
          const data = await response.json();
          res.json(data);
      } catch (err) {
          res.status(502).json({ error: 'Microservice unreachable' });
      }
  });
  ```

### 3. Reed-Solomon Parity logging
- Read parity log details and write them to a local file using simple file append operations.
  ```python
  import time
  with open("parity_logs.txt", "a") as f:
      f.write(f"{time.time()} | {session_id} | {status} | {corrected_bytes}\n")
  ```

---

## Verification Plan

### Automated Tests
- Python tests using `pytest` and `FastAPI.testclient` to verify endpoints `/analyze` and `/parity` return correct results under 50ms.

### Manual Verification
- Start Node server, start FastAPI microservice, query `curl -X POST -H "Content-Type: application/octet-stream" --data-binary @image.png http://localhost:5000/api/analyze` and verify it suggests "SKIP".
