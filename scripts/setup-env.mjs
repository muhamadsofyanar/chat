#!/usr/bin/env node
// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export function readEnv(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const raw = match[2].trim();
    const quoted = raw.match(/^(["'])(.*?)\1\s*(?:#.*)?$/);
    values[match[1]] = quoted ? quoted[2] : raw.split(/\s+#|^#/)[0].trim();
  }
  return values;
}

export function initialCredentialIssues(values) {
  const issues = [];
  const jwt = values.JWT_SECRET || '';
  if (jwt.length < 32 || /isi_random|ganti_dengan|change.?me|^secret$|\{\{/i.test(jwt)) issues.push('JWT_SECRET');
  const password = values.SUPERADMIN_PASSWORD || '';
  if (Buffer.byteLength(password) < 12 || Buffer.byteLength(password) > 72 || /^(?:superadmin123|password1234|changeme.*|change-me.*)$/i.test(password) || /\{\{/.test(password)) issues.push('SUPERADMIN_PASSWORD');
  return issues;
}

export function setupEnv(root) {
  const target = path.join(root, '.env');
  if (fs.existsSync(target) || (() => { try { return fs.lstatSync(target).isSymbolicLink(); } catch { return false; } })()) {
    if (!fs.lstatSync(target).isFile()) throw new Error('.env harus berupa file biasa, bukan tautan atau direktori.');
    return { created: false, issues: initialCredentialIssues(readEnv(fs.readFileSync(target, 'utf8'))) };
  }
  let template = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  const values = readEnv(template);
  for (const [key, generate] of [
    ['JWT_SECRET', () => randomBytes(32).toString('hex')],
    ['SUPERADMIN_PASSWORD', () => randomBytes(24).toString('base64url')],
  ]) {
    if (values[key]) continue; // Preserve credentials already injected into an LMS template.
    const value = generate();
    const pattern = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=.*$`, 'm');
    template = pattern.test(template) ? template.replace(pattern, `${key}=${value}`) : `${template.trimEnd()}\n${key}=${value}\n`;
  }
  const issues = initialCredentialIssues(readEnv(template));
  if (issues.length) throw new Error(`Template belum valid pada ${issues.join(', ')}. Kosongkan nilai contoh agar dibuat otomatis, atau isi kredensial unik.`);
  fs.writeFileSync(target, template, { flag: 'wx', mode: 0o600 });
  return { created: true, issues: [] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = setupEnv(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
    console.log(result.created ? '.env dibuat dengan JWT dan password admin unik. Lihat SUPERADMIN_PASSWORD di .env untuk login.' : '.env sudah ada dan dipertahankan. Kredensial serta lisensi tidak diubah.');
    if (result.issues.length) {
      console.error(`Periksa ${result.issues.join(', ')} sebelum menjalankan instalasi baru. Untuk instalasi aktif, ganti password melalui dashboard; jangan mengganti JWT tanpa prosedur migrasi data terenkripsi.`);
      process.exitCode = 1;
    }
    console.log('Sesuaikan koneksi MySQL dan LICENSE_KEY dari member area. Nilai rahasia tidak ditampilkan di terminal.');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
