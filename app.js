import express from 'express';
import cookieParser from 'cookie-parser';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp({
  dataDir = process.env.DATA_DIR || './data',
  displaySeconds = Number(process.env.DISPLAY_SECONDS) || 8,
} = {}) {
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

  app.get('/api/config', (req, res) => res.json({ displaySeconds }));

  return app;
}