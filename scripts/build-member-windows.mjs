#!/usr/bin/env node
// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// Builds a review-only Windows runtime package. Member data and secrets never
// enter this ZIP. License signatures are mandatory; Authenticode is unavailable.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID, createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import yauzl from 'yauzl';
import yazl from 'yazl';
import { verifyWindowsPreview } from './verify-windows-preview.mjs';
import { buildProtectedGo, readLicenseTrust, GARBLE_VERSION } from './lib/license-build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'dist');
const previewRevision = 7;
const vendorVersion = '11.4.13';
const vendorFilename = `mariadb-${vendorVersion}-winx64.zip`;
const vendorURL = `https://archive.mariadb.org/mariadb-${vendorVersion}/winx64-packages/${vendorFilename}`;
const vendorSHA256 = 'd62986d433eeebfde218560b276103831604a61e929e87f1a17f5aebd80257e2';
const maxVendorBytes = 2 * 1024 * 1024 * 1024;
const licenseTrust = readLicenseTrust(root);

function hashFile(filename) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const input = fs.createReadStream(filename);
    input.on('data', chunk => hash.update(chunk));
    input.on('error', reject);
    input.on('end', () => resolve(hash.digest('hex')));
  });
}

async function downloadVendor(target) {
  if (fs.existsSync(target)) {
    if (await hashFile(target) === vendorSHA256) return;
    fs.rmSync(target, { force: true });
  }
  const response = await fetch(vendorURL, { redirect: 'follow', signal: AbortSignal.timeout(180000) });
  if (!response.ok || !response.body) throw new Error(`Unduhan MariaDB gagal: HTTP ${response.status}`);
  const temporary = `${target}.${randomUUID()}.partial`;
  try {
    await pipeline(response.body, fs.createWriteStream(temporary, { flags: 'wx' }));
    if (await hashFile(temporary) !== vendorSHA256) throw new Error('Checksum MariaDB tidak cocok dengan rilis resmi.');
    fs.renameSync(temporary, target);
  } finally { fs.rmSync(temporary, { force: true }); }
}

function extractVendor(filename, destination) {
  return new Promise((resolve, reject) => {
    yauzl.open(filename, { lazyEntries: true, autoClose: true }, (openError, zip) => {
      if (openError) return reject(openError);
      let total = 0;
      let finished = false;
      const fail = error => { if (!finished) { finished = true; zip.close(); reject(error); } };
      zip.on('error', fail);
      zip.on('end', () => { if (!finished) { finished = true; resolve(); } });
      zip.on('entry', entry => {
        const name = entry.fileName.replaceAll('\\', '/');
        const parts = name.split('/').filter(Boolean);
        if (parts[0] !== `mariadb-${vendorVersion}-winx64` || parts.some(part => part === '.' || part === '..') || name.startsWith('/') || /^[A-Za-z]:/.test(name)) {
          return fail(new Error('Isi arsip MariaDB tidak sesuai struktur resmi.'));
        }
        const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
        if (mode === 0o120000) return fail(new Error('Tautan simbolik tidak diizinkan dalam arsip MariaDB.'));
        total += entry.uncompressedSize;
        if (total > maxVendorBytes) return fail(new Error('Ukuran hasil ekstrak MariaDB terlalu besar.'));
        const local = parts.slice(1);
        if (!local.length) { zip.readEntry(); return; }
        const target = path.join(destination, ...local);
        if (name.endsWith('/')) { fs.mkdirSync(target, { recursive: true }); zip.readEntry(); return; }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        zip.openReadStream(entry, async (streamError, stream) => {
          if (streamError) return fail(streamError);
          try { await pipeline(stream, fs.createWriteStream(target, { flags: 'wx' })); zip.readEntry(); }
          catch (error) { fail(error); }
        });
      });
      zip.readEntry();
    });
  });
}

function buildGo(packagePath, target, isLauncher = false) {
  buildProtectedGo(root, packagePath, target, 'windows');
}

function sourceState() {
  try {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const dirty = Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
    return { commit, dirty };
  } catch { return { commit: null, dirty: null }; }
}

function walk(directory, prefix = '') {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    const absolute = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Tautan tidak boleh masuk paket Windows: ${name}`);
    if (entry.isDirectory()) files.push(...walk(absolute, name));
    else if (entry.isFile()) files.push(name);
  }
  return files.sort((a, b) => a.localeCompare(b, 'en'));
}

async function packageRuntime(stage, target, version) {
  const files = walk(stage);
  const manifest = { schema: 1, product: 'ChatLoop', version, launcher_revision: previewRevision, layout: 'runtime-folder', target: 'windows-amd64', kind: 'review-preview', source: sourceState(), mariadb: vendorVersion, mariadb_sha256: vendorSHA256, license_signature_pinned: true, license_protocol: licenseTrust.protocol, license_signing_key_id: licenseTrust.key_id, obfuscator: `garble ${GARBLE_VERSION}`, obfuscation_scope: ['launcher'], backend_obfuscated: false, debug_symbols_stripped: true, authenticode_signed: false, files: [] };
  for (const name of files) manifest.files.push({ path: name, bytes: fs.statSync(path.join(stage, name)).size, sha256: await hashFile(path.join(stage, name)) });
  fs.writeFileSync(path.join(stage, 'runtime-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const zip = new yazl.ZipFile();
  for (const name of [...files, 'runtime-manifest.json']) zip.addFile(path.join(stage, name), `chatloop-windows/${name}`, { mtime: new Date('2026-01-01T00:00:00Z') });
  zip.end();
  const temporary = `${target}.${randomUUID()}.partial`;
  try {
    await pipeline(zip.outputStream, fs.createWriteStream(temporary, { flags: 'wx' }));
    fs.renameSync(temporary, target);
  } finally { fs.rmSync(temporary, { force: true }); }
  const checksum = await hashFile(target);
  fs.writeFileSync(`${target}.sha256`, `${checksum}  ${path.basename(target)}\n`);
  return { target, checksum, files: files.length + 1 };
}

export async function prepareWindows(stage, target, version) {
  const vendorArchive = path.join(output, vendorFilename);
  console.log('Memeriksa MariaDB resmi...');
  await downloadVendor(vendorArchive);
  console.log('Membangun frontend...');
  execFileSync('npm', ['--prefix', 'frontend', 'run', 'build'], { cwd: root, stdio: 'inherit' });
  const runtime = path.join(stage, 'runtime');
  fs.mkdirSync(path.join(runtime, 'frontend'), { recursive: true });
  fs.cpSync(path.join(root, 'frontend', 'dist'), path.join(runtime, 'frontend', 'dist'), { recursive: true });
  console.log('Membangun program Windows...');
  buildGo('./backend', path.join(runtime, 'chatloop-server.exe'));
  buildGo('./cmd/member-launcher', path.join(stage, 'ChatLoop.exe'), true);
  fs.mkdirSync(path.join(runtime, 'mariadb'), { recursive: true });
  console.log('Memasukkan database lokal...');
  await extractVendor(vendorArchive, path.join(runtime, 'mariadb'));
  for (const name of ['mariadbd.exe', 'mariadb-install-db.exe', 'mariadb.exe', 'mariadb-admin.exe']) {
    if (!fs.existsSync(path.join(runtime, 'mariadb', 'bin', name))) throw new Error(`Program MariaDB tidak ditemukan: ${name}`);
  }
  fs.mkdirSync(path.join(stage, 'docs'));
  fs.copyFileSync(path.join(root, 'docs', 'EULA.md'), path.join(stage, 'docs', 'EULA.md'));
  fs.copyFileSync(path.join(root, 'docs', 'INSTALL-WINDOWS-MEMBER.md'), path.join(stage, 'MULAI-DI-WINDOWS.md'));
  const result = await packageRuntime(stage, target, version);
  await verifyWindowsPreview(result.target);
  return result;
}

async function main() {
  if (process.argv.length > 2) throw new Error('Paket ini hanya membuat preview; tidak menerima opsi rilis.');
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  fs.mkdirSync(output, { recursive: true });
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'chatloop-windows-build-'));
  const target = path.join(output, `chatloop-windows-${version}-preview-r${previewRevision}.zip`);
  fs.rmSync(target, { force: true });
  fs.rmSync(`${target}.sha256`, { force: true });
  try {
    const result = await prepareWindows(stage, target, version);
    console.log(`Preview siap: ${result.target} (${result.files} file, SHA-256 ${result.checksum})`);
  } catch (error) {
    fs.rmSync(target, { force: true });
    fs.rmSync(`${target}.sha256`, { force: true });
    throw error;
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
