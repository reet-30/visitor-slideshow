import 'dotenv/config';
import { createApp } from './app.js';

const port = process.env.PORT || 3000;
createApp().listen(port, () => {
  console.log(`Upload:  http://localhost:${port}/upload.html`);
  console.log(`Display: http://localhost:${port}/display.html`);
});