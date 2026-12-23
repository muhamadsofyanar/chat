#!/usr/bin/env node
// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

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
  const example = fs.readFileSync(path.join(root, '.env.example'), 'utf8')
    .replace(/^DB_USER=root$/m, 'DB_USER=chatloop')
    .replace(/^# Dibuat unik oleh npm run setup:env.*$/m, '# Kunci acak untuk instalasi ini. Simpan bersama cadangan .env.');
  fs.writeFileSync(path.join(stage, '.env.example'), 'HOST=127.0.0.1\nPORT=3030\n' + example);
  fs.mkdirSync(path.join(stage, 'docs'));
  fs.copyFileSync(path.join(root, 'docs', 'EULA.md'), path.join(stage, 'docs', 'EULA.md'));
  // Prepare a private .env once without sourcing or overwriting member settings.
  fs.writeFileSync(path.join(stage, 'mulai.sh'), String.raw`#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
if [ ! -e .env ] && [ ! -L .env ]; then
  key=$(od -An -N32 -tx1 /dev/urandom | tr -d '[:space:]')
  [ "$(printf %s "$key" | wc -c)" -eq 64 ] || exit 1
  temp=$(mktemp ./.env-new.XXXXXXXX)
  trap 'rm -f "$temp"' EXIT
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      JWT_SECRET=) printf 'JWT_SECRET=%s\n' "$key" ;;
      *) printf '%s\n' "$line" ;;
    esac
  done < .env.example > "$temp"
  ln "$temp" .env
  echo "File .env sudah dibuat. Isi koneksi database, akun admin, dan LICENSE_KEY."
  echo "Simpan, lalu jalankan ./mulai.sh lagi."
  exit 0
fi
[ -f .env ] || { echo "Periksa file .env." >&2; exit 1; }
exec ./wa-server
`, { mode: 0o755 });
  fs.writeFileSync(path.join(stage, 'MULAI-DI-LINUX.md'), `# ChatLoop ${version} untuk Linux x64

Paket ini memuat aplikasi dan dashboard web. Siapkan database MySQL atau MariaDB dan pengguna khusus ChatLoop. Go dan Node.js tidak diperlukan.

## Instalasi baru

1. Ekstrak ZIP ke folder tetap. Buka terminal di folder chatloop-linux dengan akun pengguna biasa.
2. Jalankan perintah berikut untuk membuat .env dengan JWT_SECRET acak.

       chmod +x mulai.sh wa-server
       ./mulai.sh

3. Buka .env. Isi DB_HOST, DB_PORT, DB_USER, DB_PASS, dan DB_NAME sesuai database Anda. Tentukan SUPERADMIN_USERNAME dan SUPERADMIN_PASSWORD yang unik (12–72 byte). Isi LICENSE_KEY dari area member.
4. Simpan, lalu jalankan ./mulai.sh lagi. Aktivasi pertama memerlukan internet.
5. Buka http://127.0.0.1:3030/app di komputer yang sama. Tekan Ctrl+C untuk berhenti.

## VPS

Gunakan reverse proxy HTTPS ke 127.0.0.1:3030. Untuk systemd atau panel VPS, gunakan wa-server dengan direktori kerja dan akun sistem yang sama. Lindungi .env dengan izin 600.
`);
  const files = walk(stage);
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const dirty = Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim());
  const manifest = { schema: 1, product: 'ChatLoop', version, target: 'linux-amd64', source: { commit, dirty }, license_protocol: 3, license_signature_pinned: true, license_signing_key_id: trust.key_id, obfuscator: null, obfuscation_scope: [], backend_obfuscated: false, debug_symbols_stripped: true, files: files.map(name => { const data = fs.readFileSync(path.join(stage, name)); return { path: name, bytes: data.length, sha256: hash(data) }; }) };
  fs.writeFileSync(path.join(stage, 'runtime-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const zip = new yazl.ZipFile();
  for (const name of [...files, 'runtime-manifest.json']) zip.addFile(path.join(stage, name), `chatloop-linux/${name}`, { mode: name === 'wa-server' || name === 'mulai.sh' ? 0o100755 : 0o100644, mtime: new Date('2026-01-01T00:00:00Z') });
  zip.end();
  await pipeline(zip.outputStream, fs.createWriteStream(`${output}.partial`));
  fs.renameSync(`${output}.partial`, output);
  fs.writeFileSync(`${output}.sha256`, `${hash(fs.readFileSync(output))}  ${path.basename(output)}\n`);
  console.log(`Paket Linux siap: ${output}`);
} finally {
  fs.rmSync(`${output}.partial`, { force: true });
  fs.rmSync(stage, { force: true, recursive: true });
}
