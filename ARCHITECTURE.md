# Architecture

## Stack and reasons
- **Node.js + Express:** small, simple, one language for server and pages.
- **SQLite:** zero setup, a single file, enough for this size. WAL mode allows safe concurrent reads and writes.
- **Multer (memory storage):** enforces file size and count limits.
- **file-type:** checks the real file bytes (magic bytes), not the file name or the browser's MIME type.
- **Sharp:** auto-rotates, resizes to max 1920x1080, re-encodes to JPEG, which removes EXIF/GPS data.
- **Server-Sent Events (SSE):** the server only pushes to the display, so SSE is simpler than WebSockets.
- **Plain HTML/JS:** no build step.

## Data model
```mermaid
erDiagram
    VISITORS ||--o{ PHOTOS : uploads
    VISITORS {
        text id PK
        text name
        text consent_at
        text created_at
        text last_visit_at
    }
    PHOTOS {
        int id PK
        text visitor_id FK
        text filename
        text uploaded_at
    }
```

## Upload flow
```mermaid
sequenceDiagram
    participant V as Visitor phone
    participant S as Server
    participant D as SQLite and files
    participant TV as Display
    V->>S: POST /api/upload (name, photos, consent)
    S->>S: check consent, size, real file type
    S->>S: resize and strip EXIF
    S->>D: save files, insert visitor and photos
    S-->>TV: SSE "new" event
    TV->>TV: queue new photos, then previous photos
```

## Privacy and security decisions
- Consent is required and stored with a timestamp.
- Visitors can delete all their data at any time.
- EXIF/GPS is stripped. Files are renamed to random UUIDs.
- The caption is inserted with textContent, which prevents XSS.
- Upload rate limiting per IP.

## Known limits
Cookie identity is per device. There is no moderation. The display URL is public.