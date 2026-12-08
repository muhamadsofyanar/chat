#!/usr/bin/env node
// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

// Windows member setup from source. No prebuilt ChatLoop executable is downloaded.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readLicenseTrust } from './lib/license-build.mjs';
import { tools, provisionTool, sourceFingerprint, acquireSetupLock, writeInventory, verifyInventory } from './lib/member-runtime.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const abort = new AbortController();
let currentChild;
let sourceApp = false;
let stopping = false;

function interrupt() {
  if (stopping) return;
  stopping = true;
  console.log('\nMenghentikan ChatLoop. Tunggu proses selesai…');
  if (sourceApp) {
    currentChild?.stdin?.end(); // Launcher drains the backend, then stops its own database.
  } else {
    abort.abort();
    if (currentChild?.pid && currentChild.exitCode === null) {
      const child = spawn('taskkill.exe', ['/PID', String(currentChild.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      child.on('error', () => {});
    }
  }
}

function run(command, args, options = {}) {
  if (abort.signal.aborted) throw new Error('Persiapan dibatalkan.');
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', windowsHide: true, shell: false, ...options });
    currentChild = child;
    child.on('error', error => reject(new Error(`Program belum bisa dijalankan (${error.code || 'error'}). Periksa koneksi dan Protection history Windows Security.`)));
    child.on('close', code => {
      if (currentChild === child) currentChild = undefined;
      if (code === 0) resolve();
      else reject(new Error(`Proses berhenti dengan kode ${code ?? 'tidak diketahui'}. Periksa pesan di atas; data ChatLoop tidak dihapus.`));
    });
  });
}

function npmCLI() {
  const candidates = [process.env.npm_execpath, path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')];
  const cli = candidates.find(name => name && fs.existsSync(name));
  if (!cli) throw new Error('npm belum ditemukan. Pasang Node.js LTS dari nodejs.org, buka ulang terminal, lalu ketik npm.cmd start.');
  return cli;
}

async function ensureDependencies(directory, npm, required) {
  const lock = fs.readFileSync(path.join(directory, 'package-lock.json'));
  const pkg = fs.readFileSync(path.join(directory, 'package.json'));
  const fingerprint = createHash('sha256').update(pkg).update(lock).digest('hex');
  const marker = path.join(directory, 'node_modules', '.chatloop-source-dependencies');
  if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8') === fingerprint && required.every(name => fs.existsSync(path.join(directory, 'node_modules', name)))) return;
  console.log(directory === root ? 'Memasang komponen setup…' : 'Memasang komponen tampilan…');
  await run(process.execPath, [npm, 'ci', '--no-audit', '--no-fund', '--registry=https://registry.npmjs.org'], { cwd: directory });
  fs.writeFileSync(marker, fingerprint);
}

async function controlPortBusy() {
  return new Promise(resolve => {
    const connection = net.createConnection({ host: '127.0.0.1', port: 13330 });
    const done = busy => { connection.destroy(); resolve(busy); };
    connection.once('connect', () => done(true));
    connection.once('error', () => done(false));
    connection.setTimeout(1000, () => done(false));
  });
}

async function openExisting() {
  if (!await controlPortBusy()) return false;
  let ours = false;
  try {
    const response = await fetch('http://127.0.0.1:13330/ping', { signal: AbortSignal.timeout(2000), redirect: 'error' });
    ours = response.status === 200 && response.headers.get('X-ChatLoop-Launcher') === 'member-v1';
    await response.body?.cancel();
  } catch { /* Do not stop unknown listeners. */ }
  if (!ours) throw new Error('Port 13330 sedang digunakan aplikasi lain. Tutup aplikasi tersebut sebelum membuka ChatLoop.');
  console.log('ChatLoop sudah berjalan: http://127.0.0.1:13330/open');
  console.log('Untuk memakai source yang baru, pilih Tutup ChatLoop dari halaman pengaturan, lalu jalankan npm.cmd start lagi.');
  await run('rundll32.exe', ['url.dll,FileProtocolHandler', 'http://127.0.0.1:13330/open']);
  return true;
}

async function buildSource(base, fingerprint, npm) {
  const bundle = path.join(base, 'builds', fingerprint);
  if (fs.existsSync(bundle)) {
    console.log('Memeriksa hasil build yang tersimpan…');
    await verifyInventory(bundle, { source_sha256: fingerprint }, abort.signal);
    return bundle;
  }
  const goRoot = await provisionTool(base, tools.go, { signal: abort.signal });
  const database = await provisionTool(base, tools.mariadb, { signal: abort.signal });
  await ensureDependencies(path.join(root, 'frontend'), npm, ['vite/package.json', 'typescript/package.json']);
  console.log('Membangun tampilan dari source…');
  await run(process.execPath, [npm, 'run', 'build'], { cwd: path.join(root, 'frontend') });
  const stage = `${bundle}.${randomUUID()}.partial`;
  fs.mkdirSync(path.join(stage, 'runtime'), { recursive: true });
  try {
    const env = { ...process.env, GOROOT: goRoot, GOTOOLCHAIN: 'local', GOENV: 'off', GOWORK: 'off', GOFLAGS: '', CGO_ENABLED: '0', GOOS: 'windows', GOARCH: 'amd64', GOPROXY: 'https://proxy.golang.org,direct', GOSUMDB: 'sum.golang.org', GONOSUMDB: '', GOPRIVATE: '', GONOPROXY: '' };
    const go = path.join(goRoot, 'bin/go.exe');
    console.log('Mengunduh dependency Go yang tercatat di go.mod/go.sum…');
    await run(go, ['mod', 'download'], { env });
    console.log('Membangun ChatLoop dari source. Tahap pertama ini dapat memerlukan beberapa menit…');
    for (const [pkg, output] of [['./backend', 'runtime/chatloop-server.exe'], ['./cmd/member-launcher', 'ChatLoop.exe']]) {
      await run(go, ['build', '-p', '2', '-mod=readonly', '-trimpath', '-buildvcs=false', '-ldflags=-H=windowsgui', '-o', path.join(stage, output), pkg], { env });
    }
    fs.cpSync(path.join(root, 'frontend/dist'), path.join(stage, 'runtime/frontend/dist'), { recursive: true });
    fs.cpSync(database, path.join(stage, 'runtime/mariadb'), { recursive: true, filter: source => source !== path.join(database, 'ready.json') });
    if (sourceFingerprint(root) !== fingerprint) throw new Error('Source berubah saat build. Tunggu pengeditan selesai, lalu jalankan npm.cmd start lagi.');
    await writeInventory(stage, { source_sha256: fingerprint }, abort.signal);
    fs.renameSync(stage, bundle);
    return bundle;
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

async function main() {
  if (process.argv.length > 2) throw new Error('Cukup jalankan npm.cmd start tanpa argumen tambahan.');
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Setup otomatis ini untuk Windows x64. Untuk macOS/Linux, ikuti docs/INSTALL-LOCAL.md.');
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 12)) throw new Error('Pasang Node.js LTS versi 22.12 atau lebih baru dari nodejs.org.');
  const data = process.env.CHATLOOP_MEMBER_DATA_DIR || (process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'ChatLoop'));
  if (!data || !path.isAbsolute(data)) throw new Error('Folder data Windows tidak ditemukan. Buka terminal dengan akun Windows Anda.');
  console.log('\nChatLoop — jalankan dari source\n');
  console.log('Setup pertama memerlukan internet dan ruang disk untuk komponen serta hasil build.');
  console.log('Source Go tetap dibangun menjadi program Windows lokal dan diperiksa antivirus.');
  console.log('Data tersimpan di:', data);
  if (await openExisting()) return;
  const base = path.join(data, 'source-runtime');
  const unlock = acquireSetupLock(base);
  let bundle;
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  try {
    // Dependencies are needed only to unpack official ZIP files. The entrypoint
    // itself uses built-in Node modules so npm.cmd start also works on a fresh ZIP.
    readLicenseTrust(root);
    const npm = npmCLI();
    await ensureDependencies(root, npm, ['yauzl/index.js', 'yazl/index.js']);
    bundle = await buildSource(base, sourceFingerprint(root), npm);
  } finally { unlock(); }
  if (stopping) return;
  console.log('\nMembuka setup di browser: http://127.0.0.1:13330/');
  console.log('Biarkan terminal ini terbuka. Untuk berhenti, pilih Tutup ChatLoop atau tekan Ctrl+C, lalu tunggu hingga selesai.\n');
  sourceApp = true;
  try {
    await run(path.join(bundle, 'ChatLoop.exe'), [], {
      env: { ...process.env, CHATLOOP_MEMBER_DATA_DIR: data, CHATLOOP_SOURCE_PARENT: '1' },
      stdio: ['pipe', 'inherit', 'inherit'],
    });
  } finally {
    sourceApp = false;
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
  }
  console.log('ChatLoop ditutup. Untuk membuka lagi, jalankan npm.cmd start.');
}

main().catch(error => {
  if (stopping) {
    console.log('Persiapan dihentikan. Data ChatLoop tetap tersimpan; jalankan npm.cmd start untuk mencoba lagi.');
    return;
  }
  console.error(`\nChatLoop belum berjalan: ${error.message}`);
  console.error('Jika ada deteksi antivirus, hentikan setup dan laporkan nama deteksinya. Jangan menonaktifkan perlindungan Windows.');
  process.exitCode = 1;
});
