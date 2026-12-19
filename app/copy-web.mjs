// Copies the game's static files (the same ones the website serves) into www/ for the Android app.
import fs from 'fs';
import path from 'path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(root, 'app', 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const files = ['index.html', 'style.css', 'app.js', 'engine.js', 'route.js', 'net.js', 'qr.js', 'art.js', 'manifest.webmanifest'];
for (const f of files) fs.copyFileSync(path.join(root, f), path.join(out, f));
for (const d of ['fonts', 'icons', 'art']) fs.cpSync(path.join(root, d), path.join(out, d), { recursive: true });
console.log('Copied the game into', out);
