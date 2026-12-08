#!/usr/bin/env node
// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { buildProtectedGo, readLicenseTrust } from './lib/license-build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const trust = readLicenseTrust(root);
const output = path.join(root, 'dist', `chatloop-linux-amd64-${version}.zip`);
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'chatloop-linux-'));
const hash = data => createHash('sha256').update(data).digest('hex');

function walk(dir, prefix = '') {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) throw new Error('Tautan simbolik tidak boleh masuk paket Linux.');
    if (entry.isDirectory()) result.push(...walk(path.join(dir, entry.name), name));
    else if (entry.isFile()) result.push(name);
  }
  return result.sort();
}

try {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  execFileSync('npm', ['--prefix', 'frontend', 'run', 'build'], { cwd: root, stdio: 'inherit' });
  buildProtectedGo(root, './backend', path.join(stage, 'wa-server'), 'linux');
  fs.mkdirSync(path.join(stage, 'frontend'), { recursive: true });
  fs.cpSync(path.join(root, 'frontend/dist'), path.join(stage, 'frontend/dist'), { recursive: true });
  fs.copyFileSync(path.join(root, '.env.example'), path.join(stage, '.env.example'));
  fs.mkdirSync(path.join(stage, 'docs'));
  for (const name of ['EULA.md', 'LICENSE-SECURITY.md', `UPDATE-v${version}.md`]) fs.copyFileSync(path.join(root, 'docs', name), path.join(stage, 'docs', name));
  fs.writeFileSync(path.join(stage, 'MULAI-DI-LINUX.md'), `# ChatLoop ${version} untuk VPS Linux amd64\n\nPaket aplikasi ini berisi binary backend dan frontend siap pakai. Go dan Node.js tidak diperlukan untuk menjalankannya.\n\n1. Siapkan MySQL/MariaDB dan database khusus ChatLoop.\n2. Ekstrak ke direktori instalasi tetap. Salin .env.example menjadi .env, lalu isi database, JWT_SECRET acak minimal 32 karakter, akun admin, dan LICENSE_KEY. Lindungi .env dengan izin 600.\n3. Jalankan chmod +x wa-server, kemudian ./wa-server dari direktori paket. Aktivasi pertama memerlukan koneksi ke LMS.\n4. Untuk layanan menetap, gunakan systemd atau panel VPS dengan working directory dan pengguna sistem yang tetap. Pasang HTTPS melalui reverse proxy.\n\nSaat update: backup database dan data, hentikan layanan, ganti binary serta frontend di direktori yang sama, lalu jalankan kembali. Pertahankan .env, data, sesi WhatsApp, dan penyimpanan identitas pada akun sistem yang sama.\n\nMemindahkan folder ke server/direktori lain memerlukan pelepasan perangkat melalui akun LMS. Jangan menyalin folder untuk membuat instalasi tambahan dengan satu identitas. Container memerlukan machine-id sistem yang persisten dan unik.\n`);
  const files = walk(stage);
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const dirty = Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim());
  const manifest = { schema: 1, product: 'ChatLoop', version, target: 'linux-amd64', source: { commit, dirty }, license_protocol: 3, license_signature_pinned: true, license_signing_key_id: trust.key_id, obfuscator: null, obfuscation_scope: [], backend_obfuscated: false, debug_symbols_stripped: true, files: files.map(name => { const data = fs.readFileSync(path.join(stage, name)); return { path: name, bytes: data.length, sha256: hash(data) }; }) };
  fs.writeFileSync(path.join(stage, 'runtime-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const zip = new yazl.ZipFile();
  for (const name of [...files, 'runtime-manifest.json']) zip.addFile(path.join(stage, name), `chatloop-linux/${name}`, { mode: name === 'wa-server' ? 0o100755 : 0o100644, mtime: new Date('2026-01-01T00:00:00Z') });
  zip.end();
  await pipeline(zip.outputStream, fs.createWriteStream(`${output}.partial`));
  fs.renameSync(`${output}.partial`, output);
  fs.writeFileSync(`${output}.sha256`, `${hash(fs.readFileSync(output))}  ${path.basename(output)}\n`);
  console.log(`Paket Linux siap: ${output}`);
} finally {
  fs.rmSync(`${output}.partial`, { force: true });
  fs.rmSync(stage, { force: true, recursive: true });
}
