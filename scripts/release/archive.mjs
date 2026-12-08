// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import fs from 'node:fs';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import yauzl from 'yauzl';
import { allowedSource, forbiddenPath, validPath, inspectContent, sha256, MANIFEST_NAME, MAX_FILE_BYTES, MAX_TOTAL_BYTES, REQUIRED_FILES, executableMode } from './policy.mjs';

export async function writeArchive(filename, entries) {
  const zip = new yazl.ZipFile();
  const writing = pipeline(zip.outputStream, fs.createWriteStream(filename, { flags: 'wx', mode: 0o600 }));
  zip.on('error', error => zip.outputStream.destroy(error));
  for (const [name, bytes] of entries) zip.addBuffer(bytes, name, { mtime: new Date('2026-01-01T00:00:00Z'), mode: executableMode(name) });
  zip.end();
  await writing;
}

export async function readArchive(filename) {
  if (fs.statSync(filename).size > MAX_TOTAL_BYTES) throw new Error('ZIP melebihi batas ukuran paket.');
  const zip = await yauzl.openPromise(filename, { validateEntrySizes: true, strictFileNames: true });
  const entries = new Map(); const folded = new Set(); let total = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName;
      const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
      if (!validPath(name) || folded.has(name.toLowerCase()) || (mode !== 0 && mode !== 0o100000) || entry.isEncrypted()) throw new Error('ZIP berisi path ganda, tidak valid, tautan, atau entry terenkripsi.');
      folded.add(name.toLowerCase()); total += entry.uncompressedSize;
      if (entries.size >= 2000 || entry.uncompressedSize > MAX_FILE_BYTES || total > MAX_TOTAL_BYTES) throw new Error('Isi ZIP melebihi batas paket.');
      const stream = await zip.openReadStreamPromise(entry);
      const chunks = []; let size = 0;
      for await (const chunk of stream) {
        size += chunk.length;
        if (size > MAX_FILE_BYTES || size > entry.uncompressedSize) throw new Error('Ukuran isi ZIP tidak sesuai.');
        chunks.push(chunk);
      }
      entries.set(name, Buffer.concat(chunks));
    }
  } finally { zip.close(); }
  return entries;
}

export async function verifyArchive(filename, expectedManifest) {
  const entries = await readArchive(filename);
  if (!entries.has(MANIFEST_NAME)) throw new Error('Manifest paket tidak ditemukan.');
  const manifest = JSON.parse(entries.get(MANIFEST_NAME).toString('utf8'));
  if (manifest.schema !== 1 || !/^\d+\.\d+\.\d+$/.test(manifest.version) || !Array.isArray(manifest.files)) throw new Error('Manifest paket tidak valid.');
  if (expectedManifest && JSON.stringify(manifest) !== JSON.stringify(expectedManifest)) throw new Error('Manifest ZIP berbeda dari snapshot sumber.');
  const names = new Set();
  for (const file of manifest.files) {
    if (!file || !allowedSource(file.path) || forbiddenPath(file.path) || names.has(file.path) || !Number.isSafeInteger(file.bytes) || file.bytes < 0 || !/^[a-f0-9]{64}$/.test(file.sha256)) throw new Error('Daftar file manifest tidak valid.');
    names.add(file.path);
    const bytes = entries.get(file.path);
    if (!bytes || bytes.length !== file.bytes || sha256(bytes) !== file.sha256) throw new Error(`Checksum isi paket tidak cocok: ${file.path}`);
    inspectContent(file.path, bytes);
  }
  for (const name of entries.keys()) if (name !== MANIFEST_NAME && !names.has(name)) throw new Error(`File di luar manifest terdeteksi: ${name}`);
  for (const name of REQUIRED_FILES) if (!names.has(name)) throw new Error(`Source wajib belum ada dalam paket: ${name}`);
  const pkg = JSON.parse(entries.get('package.json').toString('utf8'));
  if (pkg.version !== manifest.version) throw new Error('Versi package.json tidak cocok dengan manifest.');
  return { manifest, entries };
}
