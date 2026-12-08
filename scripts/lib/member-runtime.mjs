// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const tools = {
  go: {
    name: 'Go 1.26.10', folder: 'go-1.26.10', prefix: 'go',
    url: 'https://go.dev/dl/go1.26.10.windows-amd64.zip',
    sha256: '7ecd2d7260e82c59bcbd7f1077a07cee2dea607295b858df67195a1e4e09629b',
    maxDownload: 100 * 1024 * 1024, maxExpanded: 600 * 1024 * 1024,
    required: ['bin/go.exe', 'pkg/tool/windows_amd64/compile.exe', 'pkg/tool/windows_amd64/link.exe'],
  },
  mariadb: {
    name: 'MariaDB 11.4.13', folder: 'mariadb-11.4.13', prefix: 'mariadb-11.4.13-winx64',
    url: 'https://archive.mariadb.org/mariadb-11.4.13/winx64-packages/mariadb-11.4.13-winx64.zip',
    sha256: 'd62986d433eeebfde218560b276103831604a61e929e87f1a17f5aebd80257e2',
    maxDownload: 150 * 1024 * 1024, maxExpanded: 1024 * 1024 * 1024,
    required: ['bin/mariadbd.exe', 'bin/mariadb-install-db.exe', 'bin/mariadb.exe', 'bin/mariadb-admin.exe'],
  },
};

export async function hashFile(filename, signal) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(filename)) { signal?.throwIfAborted(); hash.update(chunk); }
  return hash.digest('hex');
}

export async function downloadVerified(spec, target, { signal, fetcher = fetch, log = console.log } = {}) {
  if (fs.existsSync(target)) {
    if (!fs.lstatSync(target).isFile()) throw new Error('Cache unduhan harus berupa file biasa.');
    if (await hashFile(target, signal) === spec.sha256) return;
    throw new Error(`Cache ${spec.name} berubah. Setup dihentikan; periksa file tersebut sebelum mengunduh ulang.`);
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const partial = `${target}.${randomUUID()}.partial`;
  const signals = [AbortSignal.timeout(15 * 60 * 1000)];
  if (signal) signals.push(signal);
  try {
    const response = await fetcher(spec.url, { signal: AbortSignal.any(signals) });
    if (!response.ok || !response.body || new URL(response.url || spec.url).protocol !== 'https:') throw new Error(`Unduhan ${spec.name} gagal. Periksa koneksi internet.`);
    const size = Number(response.headers.get('content-length'));
    if (size > spec.maxDownload) throw new Error(`Unduhan ${spec.name} melebihi batas ukuran.`);
    let bytes = 0; let progressAt = Date.now();
    const hash = createHash('sha256');
    const meter = new Transform({ transform(chunk, encoding, done) {
      bytes += chunk.length;
      if (bytes > spec.maxDownload) return done(new Error(`Unduhan ${spec.name} melebihi batas ukuran.`));
      hash.update(chunk);
      if (Date.now() - progressAt > 10000) {
        log(`  ${spec.name}: ${(bytes / 1024 / 1024).toFixed(0)} MB diunduh…`);
        progressAt = Date.now();
      }
      done(null, chunk);
    } });
    await pipeline(response.body, meter, fs.createWriteStream(partial, { flags: 'wx' }), { signal: AbortSignal.any(signals) });
    if (hash.digest('hex') !== spec.sha256) throw new Error(`Checksum ${spec.name} tidak cocok. File tidak dijalankan.`);
    fs.renameSync(partial, target);
  } finally { fs.rmSync(partial, { force: true }); }
}

export async function extractVerifiedZip(filename, destination, spec, signal) {
  if (await hashFile(filename, signal) !== spec.sha256) throw new Error(`Checksum ${spec.name} tidak cocok.`);
  const { default: yauzl } = await import('yauzl');
  const zip = await yauzl.openPromise(filename, { strictFileNames: true, validateEntrySizes: true });
  let bytes = 0; const seen = new Set();
  try {
    for await (const entry of zip.eachEntry()) {
      signal?.throwIfAborted();
      const parts = entry.fileName.split('/');
      if (parts[0] !== spec.prefix || parts.slice(0, -1).some(p => !p) || parts.some(p => p === '.' || p === '..' || /[\\:\x00-\x1f]/.test(p)) || entry.isEncrypted()) throw new Error('Path arsip komponen tidak valid.');
      const local = parts.slice(1).filter(Boolean);
      if (!local.length) continue;
      if (local.some(p => /[. ]$/.test(p) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p))) throw new Error('Nama file komponen tidak valid di Windows.');
      const name = local.join('/').toLowerCase();
      if (seen.has(name) || ((entry.externalFileAttributes >>> 16) & 0o170000) === 0o120000) throw new Error('Path ganda atau tautan simbolik dalam arsip komponen.');
      seen.add(name);
      bytes += entry.uncompressedSize;
      if (bytes > spec.maxExpanded || seen.size > 25000) throw new Error('Hasil ekstrak komponen terlalu besar.');
      const target = path.join(destination, ...local);
      if (entry.fileName.endsWith('/')) { fs.mkdirSync(target, { recursive: true }); continue; }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      await pipeline(await zip.openReadStreamPromise(entry), fs.createWriteStream(target, { flags: 'wx' }), { signal });
    }
  } finally { zip.close(); }
  for (const name of spec.required) if (!fs.statSync(path.join(destination, name), { throwIfNoEntry: false })?.isFile()) throw new Error(`Komponen ${spec.name} belum lengkap.`);
}

export function treeFiles(root, directory = '') {
  const result = [];
  for (const item of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
    const name = directory ? `${directory}/${item.name}` : item.name;
    if (item.isSymbolicLink()) throw new Error(`Tautan simbolik tidak didukung: ${name}`);
    if (item.isDirectory()) result.push(...treeFiles(root, name));
    else if (item.isFile()) result.push(name);
  }
  return result.sort();
}

export async function writeInventory(root, metadata, signal) {
  const files = Object.create(null);
  for (const name of treeFiles(root)) {
    signal?.throwIfAborted();
    if (name !== 'ready.json') files[name] = await hashFile(path.join(root, name), signal);
  }
  fs.writeFileSync(path.join(root, 'ready.json'), JSON.stringify({ ...metadata, files }) + '\n', { flag: 'wx' });
}

export async function verifyInventory(root, expected, signal) {
  let state;
  try { state = JSON.parse(fs.readFileSync(path.join(root, 'ready.json'), 'utf8')); }
  catch { throw new Error('Komponen lokal belum lengkap. Data member tetap disimpan; periksa folder source-runtime sebelum memperbaiki setup.'); }
  for (const [key, value] of Object.entries(expected)) if (state[key] !== value) throw new Error('Identitas komponen lokal tidak cocok. Setup dihentikan.');
  if (!state.files || typeof state.files !== 'object' || Array.isArray(state.files) || !Object.keys(state.files).length) throw new Error('Daftar komponen lokal tidak valid.');
  const actualFiles = treeFiles(root).filter(name => name !== 'ready.json');
  if (JSON.stringify(actualFiles) !== JSON.stringify(Object.keys(state.files).sort())) throw new Error('File komponen lokal hilang atau bertambah. Periksa Protection history Windows Security; setup tidak mengganti file otomatis.');
  for (const [name, expectedHash] of Object.entries(state.files)) {
    signal?.throwIfAborted();
    if (!name || name.includes('\\') || path.posix.isAbsolute(name) || name.split('/').some(p => !p || p === '.' || p === '..' || p.includes(':')) || !/^[a-f0-9]{64}$/.test(expectedHash)) throw new Error('Path komponen lokal tidak valid.');
    const file = path.join(root, name);
    let valid = false;
    try { valid = fs.lstatSync(file).isFile() && await hashFile(file, signal) === expectedHash; } catch { /* Missing/quarantined files must not be rebuilt automatically. */ }
    signal?.throwIfAborted();
    if (!valid) throw new Error(`File komponen hilang atau berubah: ${name}. Periksa Protection history Windows Security. Setup tidak mengganti file ini otomatis.`);
  }
}

export async function provisionTool(base, spec, options = {}) {
  const target = path.join(base, 'tools', spec.folder);
  if (fs.existsSync(target)) { await verifyInventory(target, { archive_sha256: spec.sha256 }, options.signal); return target; }
  const archive = path.join(base, 'downloads', `${spec.folder}.zip`);
  (options.log || console.log)(`Menyiapkan ${spec.name} dari situs resmi…`);
  await downloadVerified(spec, archive, options);
  const stage = `${target}.${randomUUID()}.partial`;
  fs.mkdirSync(stage, { recursive: true });
  try {
    await extractVerifiedZip(archive, stage, spec, options.signal);
    await writeInventory(stage, { archive_sha256: spec.sha256 }, options.signal);
    fs.renameSync(stage, target);
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
  return target;
}

export function sourceFingerprint(root) {
  const hash = createHash('sha256');
  const files = ['go.mod', 'go.sum', 'package.json', 'package-lock.json', 'scripts/start-member.mjs', 'scripts/lib/member-runtime.mjs', 'scripts/lib/license-build.mjs'];
  function sourceTree(directory) {
    for (const item of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
      if (['node_modules', 'source-runtime', 'data', 'tmp', '.tmp', 'dist'].includes(item.name)) continue;
      const name = `${directory}/${item.name}`;
      if (item.isSymbolicLink()) throw new Error(`Source tidak boleh berupa tautan: ${name}`);
      if (item.isDirectory()) sourceTree(name);
      else if (item.isFile() && !item.name.endsWith('_test.go')) files.push(name);
    }
  }
  for (const directory of ['backend', 'cmd/member-launcher', 'frontend/src', 'frontend/public']) sourceTree(directory);
  for (const item of fs.readdirSync(path.join(root, 'frontend'))) {
    if (/^(?:package(?:-lock)?\.json|tsconfig(?:\.[\w-]+)?\.json|vite\.config\.ts|index\.html)$/.test(item)) files.push(`frontend/${item}`);
  }
  for (const name of files.sort()) {
    if (!fs.lstatSync(path.join(root, name)).isFile()) throw new Error(`Source harus berupa file biasa: ${name}`);
    hash.update(name).update('\0').update(createHash('sha256').update(fs.readFileSync(path.join(root, name))).digest()).update('\n');
  }
  return hash.digest('hex');
}

export function acquireSetupLock(base) {
  fs.mkdirSync(base, { recursive: true });
  const lock = path.join(base, 'setup.lock');
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
      return () => fs.rmSync(lock, { force: true });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const pid = Number(fs.readFileSync(lock, 'utf8'));
      if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('Kunci setup tidak valid. Hubungi dukungan; jangan hapus data ChatLoop.');
      try { process.kill(pid, 0); }
      catch (probe) { if (probe.code === 'ESRCH') { fs.rmSync(lock); continue; } }
      throw new Error('Persiapan ChatLoop masih berjalan di terminal lain. Tunggu hingga selesai.');
    }
  }
  throw new Error('Setup sedang dipakai proses lain. Coba lagi setelah selesai.');
}
