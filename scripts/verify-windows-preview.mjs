#!/usr/bin/env node
// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import yauzl from 'yauzl';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const filename = path.resolve(process.argv[2] || path.join(root, 'dist', `chatloop-windows-${version}-preview-r7.zip`));
const requiredFiles = ['ChatLoop.exe', 'runtime/chatloop-server.exe', 'runtime/mariadb/bin/mariadbd.exe', 'runtime/mariadb/bin/mariadb-install-db.exe', 'runtime/mariadb/bin/mariadb.exe', 'runtime/mariadb/bin/mariadb-admin.exe', 'runtime/frontend/dist/index.html', 'MULAI-DI-WINDOWS.md'];

function digestFile(filename) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = fs.createReadStream(filename);
    stream.on('data', bytes => hash.update(bytes));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export async function verifyWindowsPreview(filename) {
  const required = new Set(requiredFiles);
  const expected = fs.readFileSync(`${filename}.sha256`, 'utf8').trim().split(/\s+/);
  if (expected.length !== 2 || expected[1] !== path.basename(filename) || expected[0] !== await digestFile(filename)) throw new Error('Checksum ZIP Windows tidak cocok.');
  const zip = await yauzl.openPromise(filename, { validateEntrySizes: true, strictFileNames: true });
  const found = new Map();
  const folded = new Set();
  let manifest;
  let total = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      const full = entry.fileName;
      if (!full.startsWith('chatloop-windows/') || full.endsWith('/') || full.includes('\\') || full.split('/').some(part => part === '.' || part === '..')) throw new Error('Path paket Windows tidak valid.');
      const name = full.slice('chatloop-windows/'.length);
      if (!name || folded.has(name.toLowerCase()) || entry.isEncrypted()) throw new Error('Path ganda atau terenkripsi dalam ZIP Windows.');
      folded.add(name.toLowerCase());
      const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
      if (mode === 0o120000) throw new Error('Tautan simbolik dalam ZIP Windows.');
      const parts = name.toLowerCase().split('/');
      const base = parts.at(-1);
      if (/^\.env(?:\.|$)|\.(?:db|sqlite3?)(?:-.*)?$|\.(?:pem|key|p12|pfx|log|bak|dump)$/.test(base) || ['runtime.json', 'db-client.ini', '.license-machine-id'].includes(base) || parts.some(part => ['logs', 'data', '.git', 'backups'].includes(part))) throw new Error('Data member masuk ZIP Windows.');
      total += entry.uncompressedSize;
      if (total > 2 * 1024 * 1024 * 1024 || folded.size > 3000) throw new Error('Paket Windows terlalu besar.');
      const stream = await zip.openReadStreamPromise(entry);
      const hash = createHash('sha256');
      let bytes = 0;
      const chunks = name === 'runtime-manifest.json' ? [] : null;
      for await (const chunk of stream) {
        bytes += chunk.length;
        hash.update(chunk);
        if (chunks) chunks.push(chunk);
      }
      if (bytes !== entry.uncompressedSize) throw new Error(`Ukuran file tidak cocok: ${name}`);
      found.set(name, { bytes, sha256: hash.digest('hex') });
      if (chunks) manifest = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    }
  } finally { zip.close(); }
  if (!manifest || manifest.schema !== 1 || manifest.product !== 'ChatLoop' || manifest.target !== 'windows-amd64' || manifest.kind !== 'review-preview' || !manifest.source || !(manifest.source.commit === null || /^[a-f0-9]{40}$/.test(manifest.source.commit)) || !(manifest.source.dirty === null || typeof manifest.source.dirty === 'boolean') || typeof manifest.license_signature_pinned !== 'boolean' || !/^[a-f0-9]{64}$/.test(manifest.mariadb_sha256 || '') || !/^\d+\.\d+\.\d+$/.test(manifest.version) || !Array.isArray(manifest.files)) throw new Error('Manifest Windows tidak valid.');
  if (found.size !== manifest.files.length + 1) throw new Error('Jumlah file Windows tidak sesuai manifest.');
  if (![6, 7].includes(manifest.launcher_revision) || manifest.layout !== 'runtime-folder') throw new Error('Revisi paket Windows tidak didukung.');
  if (manifest.license_signature_pinned !== true || manifest.license_protocol !== 3 || !/^[a-f0-9]{16}$/.test(manifest.license_signing_key_id || '') || manifest.obfuscator !== 'garble v0.17.0' || JSON.stringify(manifest.obfuscation_scope) !== '["launcher"]' || manifest.backend_obfuscated !== false || manifest.debug_symbols_stripped !== true || manifest.authenticode_signed !== false) throw new Error('Perlindungan lisensi paket Windows belum lengkap.');
  const declared = new Set();
  for (const item of manifest.files) {
    if (!item || typeof item.path !== 'string' || !Number.isSafeInteger(item.bytes) || !/^[a-f0-9]{64}$/.test(item.sha256)) throw new Error('Daftar file Windows tidak valid.');
    if (declared.has(item.path)) throw new Error('File ganda dalam manifest Windows.');
    declared.add(item.path);
    const actual = found.get(item.path);
    if (!actual || actual.bytes !== item.bytes || actual.sha256 !== item.sha256) throw new Error(`Isi Windows tidak sesuai manifest: ${item.path}`);
    required.delete(item.path);
  }
  for (const name of found.keys()) if (name !== 'runtime-manifest.json' && !declared.has(name)) throw new Error(`File di luar manifest Windows: ${name}`);
  if (required.size) throw new Error(`Program wajib belum ada: ${[...required].join(', ')}`);
  return { files: manifest.files.length, version: manifest.version };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await verifyWindowsPreview(filename);
    console.log(`Verifikasi preview Windows v${result.version} lulus: ${result.files} file dan checksum cocok.`);
  } catch (error) { console.error(`Verifikasi preview Windows gagal: ${error.message}`); process.exitCode = 1; }
}
