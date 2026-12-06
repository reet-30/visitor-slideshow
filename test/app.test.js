import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createApp } from '../app.js';

process.env.ADMIN_KEY = 'testkey';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'slideshow-'));
const server = createApp({ dataDir }).listen(0);
const base = `http://localhost:${server.address().port}`;
after(() => { server.closeAllConnections?.(); server.close(); });

const png = () => sharp({ create: { width: 40, height: 40, channels: 3, background: 'red' } }).png().toBuffer();

function form({ name = 'Asha', buf, filename = 'a.png', type = 'image/png', consent = true }) {
  const f = new FormData();
  if (name) f.append('name', name);
  if (consent) f.append('consent', 'on');
  f.append('photos', new Blob([buf], { type }), filename);
  return f;
}

test('rejects upload without consent', async () => {
  const res = await fetch(`${base}/api/upload`, { method: 'POST', body: form({ buf: await png(), consent: false }) });
  assert.equal(res.status, 400);
});

test('rejects a non-image disguised as .png', async () => {
  const res = await fetch(`${base}/api/upload`, {
    method: 'POST', body: form({ buf: Buffer.from('not an image at all'), filename: 'evil.png' }),
  });
  assert.equal(res.status, 400);
});

test('rejects files over the size limit', async () => {
  const res = await fetch(`${base}/api/upload`, { method: 'POST', body: form({ buf: Buffer.alloc(6 * 1024 * 1024) }) });
  assert.equal(res.status, 413);
});

test('accepts a valid image and recognises a returning visitor via cookie', async () => {
  const first = await fetch(`${base}/api/upload`, { method: 'POST', body: form({ buf: await png() }) });
  assert.equal(first.status, 200);
  assert.equal((await first.json()).returning, false);
  const cookie = first.headers.get('set-cookie').split(';')[0];

  const second = await fetch(`${base}/api/upload`, {
    method: 'POST', headers: { cookie }, body: form({ buf: await png() }),
  });
  assert.equal((await second.json()).returning, true);
});

test('delete removes visitor data', async () => {
  const up = await fetch(`${base}/api/upload`, { method: 'POST', body: form({ name: 'Ravi', buf: await png() }) });
  const cookie = up.headers.get('set-cookie').split(';')[0];
  const del = await fetch(`${base}/api/me/delete`, { method: 'POST', headers: { cookie } });
  assert.equal((await del.json()).deleted, 1);
});

test('handles several simultaneous uploads', async () => {
  const buf = await png();
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      fetch(`${base}/api/upload`, { method: 'POST', body: form({ name: `User${i}`, buf }) })),
  );
  assert.ok(results.every((r) => r.status === 200));
});

test('admin history requires the key', async () => {
  const res = await fetch(`${base}/api/admin/history`);
  assert.equal(res.status, 401);
});

test('history records each visit and is erased when the visitor deletes their data', async () => {
  const up = await fetch(`${base}/api/upload`, { method: 'POST', body: form({ name: 'HistoryUser', buf: await png() }) });
  const cookie = up.headers.get('set-cookie').split(';')[0];
  const headers = { 'x-admin-key': 'testkey' };

  let list = await (await fetch(`${base}/api/admin/history`, { headers })).json();
  assert.ok(list.some((v) => v.name === 'HistoryUser'));

  await fetch(`${base}/api/me/delete`, { method: 'POST', headers: { cookie } });
  list = await (await fetch(`${base}/api/admin/history`, { headers })).json();
  assert.ok(!list.some((v) => v.name === 'HistoryUser'));
});