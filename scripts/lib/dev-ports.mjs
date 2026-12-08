// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

/**
 * Utilitas port development bersama untuk scripts/dev.mjs dan
 * scripts/reclaim-dev-port.mjs.
 *
 * PENTING: pengecekan "port bebas" tidak boleh hanya mengandalkan bind uji ke
 * 127.0.0.1 — di macOS, bind ke 127.0.0.1 tetap BERHASIL saat proses lain
 * memegang wildcard *:3030 (binary Air sisa). Akibatnya launcher menganggap
 * port bebas, lalu server Go (":3030", wildcard) gagal bind:
 *   "listen tcp :3030: bind: address already in use" → Process Exit Code 1.
 * Jadi sumber kebenaran = daftar listener nyata (lsof/netstat) untuk alamat
 * mana pun; uji bind hanya dipakai sebagai fallback bila alat itu tidak ada.
 */

import { execFileSync } from 'node:child_process';
import net from 'node:net';

export const IS_WIN = process.platform === 'win32';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Cari PID yang LISTEN di port (semua alamat/famili protokol).
 * @returns {{ pids: number[], known: boolean }} known=false bila alat pencari
 *   (lsof/netstat) tidak tersedia — pemanggil perlu fallback.
 */
export function queryListeners(port) {
  const pids = new Set();
  try {
    if (IS_WIN) {
      const out = execFileSync('netstat', ['-ano'], { encoding: 'utf8', windowsHide: true });
      for (const line of out.split(/\r?\n/)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length < 5 || cols[3].toUpperCase() !== 'LISTENING') continue;
        const local = cols[1];
        if (Number(local.slice(local.lastIndexOf(':') + 1)) !== port) continue;
        const pid = Number(cols[4]);
        if (Number.isInteger(pid) && pid > 0) pids.add(pid);
      }
    } else {
      const out = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], {
        encoding: 'utf8',
      });
      for (const token of out.split(/\s+/)) {
        const pid = Number(token);
        if (Number.isInteger(pid) && pid > 0) pids.add(pid);
      }
    }
    return { pids: [...pids], known: true };
  } catch (err) {
    // lsof keluar dengan kode 1 saat tidak ada listener — itu bukan kegagalan.
    const ran = err && typeof err.status === 'number';
    return { pids: [], known: !!ran };
  }
}

export function listListenerPids(port) {
  return queryListeners(port).pids;
}

function canBind(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

/** Port dianggap terpakai bila ada listener nyata (atau, sebagai fallback, uji bind gagal). */
export async function isPortBusy(port) {
  const { pids, known } = queryListeners(port);
  if (known) return pids.length > 0;
  if (!(await canBind(port, '0.0.0.0'))) return true;
  return !(await canBind(port, '::'));
}

export async function portFree(port) {
  return !(await isPortBusy(port));
}

export async function waitPortFree(port, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await portFree(port)) return true;
    await sleep(200);
  }
  return portFree(port);
}
