#!/usr/bin/env node
// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

/**
 * Bebaskan port development dari proses sisa (stale) milik project ini.
 *
 * Latar: kalau launcher/Air sebelumnya mati paksa (terminal ditutup, proses
 * dibunuh), binary lama `.tmp/air/wa-assistant` bisa tetap memegang port 3030.
 * Server baru lalu gagal start dengan error:
 *   "listen tcp :3030: bind: address already in use" → Process Exit Code 1
 *
 * Dipakai oleh:
 *   - scripts/dev.mjs               (sebelum Vite/Air dijalankan)
 *   - .air.toml / .air.windows.toml (pre_cmd, sebelum tiap build Air)
 *
 * AMAN: hanya mematikan proses yang jelas milik project ini —
 *   - backend dev Air : <root>/.tmp/air/wa-assistant(.exe)
 *   - frontend dev    : <root>/frontend/node_modules/.bin/vite
 * Proses lain yang memegang port TIDAK diganggu.
 *
 * Pemakaian:
 *   node scripts/reclaim-dev-port.mjs 3030
 *   node scripts/reclaim-dev-port.mjs 3030 --best-effort   (selalu exit 0)
 *
 * Exit code: 0 = port bebas, 2 = masih dipakai proses lain (tanpa --best-effort).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { IS_WIN, listListenerPids, portFree, waitPortFree } from './lib/dev-ports.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BEST_EFFORT = process.argv.includes('--best-effort');
const PORT = Number(process.argv[2]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function normalizePath(p) {
  const s = p.replace(/\\/g, '/');
  return IS_WIN ? s.toLowerCase() : s;
}

// Penanda proses milik project ini (cocokkan sebagai substring perintah proses).
function ownMarkers() {
  const roots = new Set([normalizePath(ROOT)]);
  try {
    roots.add(normalizePath(fs.realpathSync(ROOT)));
  } catch {
    /* ignore */
  }
  const markers = [];
  for (const root of roots) {
    markers.push(`${root}/.tmp/air/wa-assistant`); // juga cocok untuk wa-assistant.exe
    markers.push(`${root}/frontend/node_modules/.bin/vite`);
  }
  return markers;
}

const MARKERS = ownMarkers();

function isOwnProcess(cmdline) {
  if (!cmdline) return false;
  const cmd = normalizePath(cmdline);
  return MARKERS.some((m) => cmd.includes(m));
}

function shortCmd(cmdline, max = 120) {
  const s = (cmdline || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function processCommand(pid) {
  try {
    if (IS_WIN) {
      const out = execFileSync(
        'powershell',
        ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`],
        { encoding: 'utf8', windowsHide: true },
      );
      return out.trim();
    }
    return execFileSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

async function killProcess(pid) {
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    return;
  }
  for (let i = 0; i < 20; i++) {
    if (!processAlive(pid)) return;
    await sleep(100);
  }
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    /* sudah mati */
  }
  for (let i = 0; i < 10; i++) {
    if (!processAlive(pid)) return;
    await sleep(100);
  }
}

async function main() {
  if (!Number.isInteger(PORT) || PORT <= 0 || PORT > 65535) {
    console.error('Pemakaian: node scripts/reclaim-dev-port.mjs <port> [--best-effort]');
    process.exitCode = 2;
    return;
  }

  // Siapkan folder build Air. Folder ini bisa terhapus oleh proses dev lain
  // (clean_on_exit Air lama) atau pembersihan .tmp manual — kalau tidak ada,
  // "go build -o ./.tmp/air/wa-assistant" gagal dan Air ikut macet.
  try {
    fs.mkdirSync(path.join(ROOT, '.tmp', 'air'), { recursive: true });
  } catch {
    /* abaikan — build tetap akan mencoba */
  }

  // Cepat dan senyap kalau port memang bebas (script ini jalan tiap build Air).
  if (await portFree(PORT)) return;

  const unknown = [];
  for (const pid of listListenerPids(PORT)) {
    const cmd = processCommand(pid);
    if (isOwnProcess(cmd)) {
      console.log(`• Port ${PORT}: mematikan proses dev sisa — PID ${pid} (${shortCmd(cmd)})`);
      await killProcess(pid);
    } else {
      unknown.push({ pid, cmd });
    }
  }

  if (await waitPortFree(PORT, 5000)) return;

  for (const { pid, cmd } of unknown) {
    console.log(`! Port ${PORT} masih dipakai PID ${pid}: ${shortCmd(cmd) || '(perintah tidak terbaca)'}`);
  }
  if (!unknown.length) {
    console.log(`! Port ${PORT} masih dipakai proses lain yang tidak dikenal.`);
  }
  process.exitCode = BEST_EFFORT ? 0 : 2;
}

main().catch((err) => {
  console.error(`reclaim-dev-port: ${err && err.message ? err.message : err}`);
  process.exitCode = BEST_EFFORT ? 0 : 2;
});
