# Visitor Photo Slideshow

Visitors enter their name, consent to public display, and upload photos from a phone.
The photos appear on a TV or computer display within seconds. Returning visitors
see their earlier photos played again.

**Deployed link:** [add here if you deploy, otherwise write "not deployed"]

## Tech stack
Node.js, Express, SQLite (better-sqlite3), Multer, Sharp, file-type, Server-Sent Events, plain HTML/JS.

## Setup
1. Install Node.js LTS and Git.
2. `git clone https://github.com/reet-30/visitor-slideshow.git`
3. `cd visitor-slideshow`
4. `npm install`
5. Copy `.env.example` to `.env` (Windows: `copy .env.example .env`)
6. `npm start`

## Use it
- Display (TV/computer): http://localhost:3000/display.html
- Upload (phone): http://localhost:3000/upload.html
- On a phone, use your computer's LAN IP instead of `localhost`, on the same Wi-Fi.

## Tests
`npm test`

## Configuration (.env)
| Variable | Meaning | Default |
|---|---|---|
| PORT | Server port | 3000 |
| DISPLAY_SECONDS | Seconds each photo is shown | 8 |
| MAX_FILE_MB | Max size per photo | 5 |
| MAX_FILES | Max photos per upload | 5 |
| DATA_DIR | Where the database and photos are stored | ./data |

## Documentation
See ASSUMPTIONS.md, ARCHITECTURE.md and AI_LOG.md.