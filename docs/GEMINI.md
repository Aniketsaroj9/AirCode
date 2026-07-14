<!-- GSD:project-start source:PROJECT.md -->
## Project

**AirCode**

AirCode is an offline file transfer system that enables users to share files between devices using only a camera and a screen — zero internet, zero Bluetooth, zero cables required. Files are encoded into animated QR code sequences on the sender's screen and decoded by the receiver's camera, reconstructing the original file with complete integrity.

**Core Value:** Offline visual channel file transfer (screen-to-camera) with guaranteed 100% data integrity and zero network dependency.

### Constraints

- **Web Frontend**: React 18, TailwindCSS 3, qrcode.js, jsQR, fflate, Zustand, Web Crypto API.
- **Android App**: Kotlin, Jetpack Compose, CameraX (720p), ML Kit Barcode scanning, ZXing (generation only).
- **Backend Node.js Server**: Node 20 LTS, Express, Socket.io, MongoDB, Redis (ioredis), Bull.
- **Python Microservice**: FastAPI, python-magic, reedsolo, uvicorn.
- **Transmission Channel**: Zero network packet requirements; visual-only transfer.
<!-- GSD:project-end -->

<!-- GSD:stack-start source:STACK.md -->
## Technology Stack

Technology stack not yet documented. Will populate after codebase mapping or first phase.
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->
## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->
## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->
## Project Skills

No project skills found. Add skills to any of: `.agent/skills/`, `.agents/skills/`, `.cursor/skills/`, or `.github/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->
## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->



<!-- GSD:profile-start -->
## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
