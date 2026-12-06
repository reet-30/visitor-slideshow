import 'dotenv/config';
import os from 'node:os';
import { createApp } from './app.js';

const port = process.env.PORT || 3000;
const server = createApp().listen(port, (err) => {
  if (err) {
    console.error(`Could not start on port ${port}: ${err.message}`);
    process.exit(1);
  }
  let ip = 'localhost';
  for (const list of Object.values(os.networkInterfaces())) {
    for (const f of list || []) {
      if ((f.family === 'IPv4' || f.family === 4) && !f.internal) ip = f.address;
    }
  }
  console.log(`Display:       http://localhost:${port}/display.html`);
  console.log(`Upload:        http://localhost:${port}/upload.html`);
  console.log(`QR sign:       http://localhost:${port}/qr.html   (print this for the door)`);
  console.log(`Admin:         http://localhost:${port}/admin.html`);
  console.log(`Phones use:    http://${ip}:${port}/upload.html`);
});

server.on('error', (err) => {
  console.error(`Server error: ${err.message}`);
  process.exit(1);
});