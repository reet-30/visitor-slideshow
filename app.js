import express from 'express';
import multer from 'multer';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import sharp from 'sharp';
import { fileTypeFromBuffer } from 'file-type';
import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function createApp({
  dataDir = process.env.DATA_DIR || './data',
  displaySeconds = Number(process.env.DISPLAY_SECONDS) || 8,
} = {}) {
  const maxMb = Number(process.env.MAX_FILE_MB) || 5;
  const maxFiles = Number(process.env.MAX_FILES) || 5;

  const photoDir = path.join(dataDir, 'photos');
  fs.mkdirSync(photoDir, { recursive: true });

  const db = new Database(path.join(dataDir, 'app.db'));
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS visitors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      consent_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_visit_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL REFERENCES visitors(id),
      filename TEXT NOT NULL,
      uploaded_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_photos_visitor ON photos(visitor_id);
  `);

  const app = express();
  app.use(cookieParser());
  app.use(express.static(path.join(__dirname, 'public')));
  app.use('/photos', express.static(photoDir));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * 1024 * 1024, files: maxFiles },
  });
  const uploadLimiter = rateLimit({ windowMs: 60_000, limit: 30 });

  // ---- Server-Sent Events: pushes new photos to every display ----
  const clients = new Set();
  const broadcast = (payload) => {
    const msg = `data: ${JSON.stringify(payload)}\n\n`;
    for (const res of clients) res.write(msg);
  };
  app.get('/events', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.flushHeaders();
    res.write(': connected\n\n');
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(ping);
      clients.delete(res);
    });
  });

  const getVisitor = (req) => {
    const id = req.cookies.vid;
    return id ? db.prepare('SELECT * FROM visitors WHERE id = ?').get(id) : undefined;
  };
  const urlFor = (filename) => `/photos/${filename}`;

  app.get('/api/config', (req, res) => res.json({ displaySeconds }));

  app.get('/api/me', (req, res) => {
    const v = getVisitor(req);
    if (!v) return res.json({ returning: false });
    const count = db.prepare('SELECT COUNT(*) c FROM photos WHERE visitor_id = ?').get(v.id).c;
    res.json({ returning: true, name: v.name, photoCount: count });
  });

  // ---- Upload ----
  app.post('/api/upload', uploadLimiter, upload.array('photos', maxFiles), async (req, res) => {
    const name = String(req.body.name || '').trim().slice(0, 40);
    if (!name) return res.status(400).json({ error: 'Name is required.' });
    if (!['on', 'true'].includes(req.body.consent)) {
      return res.status(400).json({ error: 'You must consent to your photos being displayed.' });
    }
    if (!req.files?.length) return res.status(400).json({ error: 'Please choose at least one photo.' });

    // Previous photos must be read BEFORE inserting the new ones
    let visitor = getVisitor(req);
    const previous = visitor
      ? db.prepare('SELECT filename FROM photos WHERE visitor_id = ? ORDER BY id').all(visitor.id).map((p) => urlFor(p.filename))
      : [];

    const saved = [];
    const rejected = [];
    for (const file of req.files) {
      try {
        const type = await fileTypeFromBuffer(file.buffer); // checks real bytes
        if (!type || !ALLOWED.has(type.mime)) {
          rejected.push({ file: file.originalname, reason: 'Only JPEG, PNG or WebP images are allowed.' });
          continue;
        }
        const filename = `${crypto.randomUUID()}.jpg`;
        await sharp(file.buffer)
          .rotate() // apply EXIF orientation; re-encoding drops EXIF/GPS
          .resize(1920, 1080, { fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 85 })
          .toFile(path.join(photoDir, filename));
        saved.push(filename);
      } catch {
        rejected.push({ file: file.originalname, reason: 'File is corrupt or unreadable.' });
      }
    }
    if (!saved.length) return res.status(400).json({ error: 'No valid photos.', rejected });

    const now = new Date().toISOString();
    if (!visitor) {
      const id = crypto.randomUUID();
      db.prepare('INSERT INTO visitors VALUES (?,?,?,?,?)').run(id, name, now, now, now);
      visitor = { id };
      res.cookie('vid', id, { httpOnly: true, sameSite: 'lax', maxAge: 365 * 24 * 3600 * 1000 });
    } else {
      db.prepare('UPDATE visitors SET name = ?, last_visit_at = ? WHERE id = ?').run(name, now, visitor.id);
    }
    const insert = db.prepare('INSERT INTO photos (visitor_id, filename, uploaded_at) VALUES (?,?,?)');
    db.transaction(() => saved.forEach((f) => insert.run(visitor.id, f, now)))();

    const photos = saved.map(urlFor);
    broadcast({ type: 'new', name, photos, previous, returning: previous.length > 0 });
    res.json({ ok: true, returning: previous.length > 0, uploaded: photos.length, rejected });
  });

  // ---- Withdraw consent: delete everything ----
  app.post('/api/me/delete', (req, res) => {
    const v = getVisitor(req);
    if (!v) return res.status(404).json({ error: 'Nothing to delete.' });
    const rows = db.prepare('SELECT filename FROM photos WHERE visitor_id = ?').all(v.id);
    rows.forEach((r) => fs.rmSync(path.join(photoDir, r.filename), { force: true }));
    db.prepare('DELETE FROM photos WHERE visitor_id = ?').run(v.id);
    db.prepare('DELETE FROM visitors WHERE id = ?').run(v.id);
    res.clearCookie('vid');
    broadcast({ type: 'remove', photos: rows.map((r) => urlFor(r.filename)) });
    res.json({ ok: true, deleted: rows.length });
  });

  // ---- Error handler (multer limits etc.) ----
  app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      const msg = err.code === 'LIMIT_FILE_SIZE' ? `Each photo must be under ${maxMb} MB.` : err.message;
      return res.status(status).json({ error: msg });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong.' });
  });

  return app;
}