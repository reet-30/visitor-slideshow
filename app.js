import express from 'express';
import multer from 'multer';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { fileTypeFromBuffer } from 'file-type';
import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

function lanIp() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const f of list || []) {
      if ((f.family === 'IPv4' || f.family === 4) && !f.internal) return f.address;
    }
  }
  return 'localhost';
}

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
  // Upgrade: add new columns if they do not exist yet
  for (const col of ['visiting', 'relation']) {
    try { db.exec(`ALTER TABLE visitors ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`); } catch { /* already exists */ }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL,
      name TEXT NOT NULL,
      visiting TEXT NOT NULL DEFAULT '',
      relation TEXT NOT NULL DEFAULT '',
      photo_count INTEGER NOT NULL,
      visited_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_visits_time ON visits(visited_at);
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

  // ---- QR code: the address visitors scan to open the upload form ----
  const uploadUrl = (req) => {
    if (process.env.PUBLIC_URL) return `${process.env.PUBLIC_URL.replace(/\/$/, '')}/upload.html`;
    return `http://${lanIp()}:${req.socket.localPort}/upload.html`;
  };
  app.get('/api/upload-url', (req, res) => res.json({ url: uploadUrl(req) }));
  app.get('/qr.svg', async (req, res) => {
    const svg = await QRCode.toString(uploadUrl(req), {
      type: 'svg', margin: 1, color: { dark: '#2B0F14', light: '#F7EFE6' },
    });
    res.type('image/svg+xml').send(svg);
  });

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
    const visiting = String(req.body.visiting || '').trim().slice(0, 40);
    const relation = String(req.body.relation || '').trim().slice(0, 40);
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
      db.prepare('INSERT INTO visitors (id, name, consent_at, created_at, last_visit_at, visiting, relation) VALUES (?,?,?,?,?,?,?)')
        .run(id, name, now, now, now, visiting, relation);
      visitor = { id };
      res.cookie('vid', id, { httpOnly: true, sameSite: 'lax', maxAge: 365 * 24 * 3600 * 1000 });
    } else {
      db.prepare('UPDATE visitors SET name = ?, visiting = ?, relation = ?, last_visit_at = ? WHERE id = ?')
        .run(name, visiting, relation, now, visitor.id);
    }
    const insert = db.prepare('INSERT INTO photos (visitor_id, filename, uploaded_at) VALUES (?,?,?)');
    const insertVisit = db.prepare(
      'INSERT INTO visits (visitor_id, name, visiting, relation, photo_count, visited_at) VALUES (?,?,?,?,?,?)');
    db.transaction(() => {
      saved.forEach((f) => insert.run(visitor.id, f, now));
      insertVisit.run(visitor.id, name, visiting, relation, saved.length, now);
    })();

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
    db.prepare('DELETE FROM visits WHERE visitor_id = ?').run(v.id);
    db.prepare('DELETE FROM visitors WHERE id = ?').run(v.id);
    res.clearCookie('vid');
    broadcast({ type: 'remove', photos: rows.map((r) => urlFor(r.filename)) });
    res.json({ ok: true, deleted: rows.length });
  });

  // ---- Admin (host only) ----
  const ADMIN_KEY = process.env.ADMIN_KEY || '';
  const isAdmin = (req) => {
    const given = Buffer.from(req.get('x-admin-key') || '');
    const real = Buffer.from(ADMIN_KEY);
    return Boolean(ADMIN_KEY) && given.length === real.length && crypto.timingSafeEqual(given, real);
  };

  app.get('/api/admin/visitors', (req, res) => {
    if (!isAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
    const rows = db.prepare(`
      SELECT v.name, v.visiting, v.relation, v.created_at, v.last_visit_at,
             COUNT(p.id) AS photoCount,
             (SELECT filename FROM photos WHERE visitor_id = v.id ORDER BY id DESC LIMIT 1) AS latest
      FROM visitors v LEFT JOIN photos p ON p.visitor_id = v.id
      GROUP BY v.id ORDER BY v.last_visit_at DESC LIMIT 100
    `).all();
    res.json(rows.map((r) => ({
      name: r.name,
      visiting: r.visiting,
      relation: r.relation,
      firstVisit: r.created_at,
      lastVisit: r.last_visit_at,
      photoCount: r.photoCount,
      thumb: r.latest ? urlFor(r.latest) : null,
    })));
  });

  app.get('/api/admin/history', (req, res) => {
    if (!isAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const rows = db.prepare(`
      SELECT name, visiting, relation, photo_count, visited_at
      FROM visits WHERE visited_at >= ? ORDER BY visited_at DESC LIMIT 500
    `).all(since);
    res.json(rows.map((r) => ({
      name: r.name,
      visiting: r.visiting,
      relation: r.relation,
      photoCount: r.photo_count,
      visitedAt: r.visited_at,
    })));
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