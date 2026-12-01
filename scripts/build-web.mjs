// Stages the static web app into ./www so Capacitor can bundle it.
// Capacitor rejects webDir "." (it would copy node_modules, android/, ios/ etc.),
// so the native builds copy only the files the client actually needs.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'www');

const entries = [
  'index.html',
  'privacy.html',
  'terms.html',
  'manifest.json',
  'sw.js',
  'icon.svg',
  'assets',
  'src',
];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const entry of entries) {
  const from = join(root, entry);
  if (!existsSync(from)) {
    console.error(`build-web: missing ${entry}`);
    process.exit(1);
  }
  cpSync(from, join(out, entry), { recursive: true });
}

console.log(`build-web: copied ${entries.length} entries to www/`);
