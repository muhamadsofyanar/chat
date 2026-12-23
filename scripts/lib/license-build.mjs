// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const GARBLE_VERSION = 'v0.17.0'; // Supports the pinned Go 1.26 toolchain.

export function validateLicenseTrust(trust) {
  if (trust?.protocol !== 3 || trust.product !== 'chatloop' || trust.api_url !== 'https://api.ngertikode.id') throw new Error('Konfigurasi lisensi resmi tidak valid.');
  const publicKey = Buffer.from(trust.public_key || '', 'base64');
  if (publicKey.length !== 32 || publicKey.toString('base64').replace(/=+$/, '') !== trust.public_key || createHash('sha256').update(publicKey).digest('hex').slice(0, 16) !== trust.key_id) throw new Error('Public key lisensi kosong atau tidak cocok. Build dibatalkan.');
  return trust;
}

export function readLicenseTrust(root) {
  return validateLicenseTrust(JSON.parse(fs.readFileSync(path.join(root, 'backend/license/trust.json'), 'utf8')));
}

// Configure only the desktop build process. Garble also invokes "go" by name,
// so its PATH, GOROOT and toolchain selection must agree with the backend's.
export function desktopGoEnv(root, work, env = process.env) {
  const required = fs.readFileSync(path.join(root, 'go.mod'), 'utf8').match(/^toolchain\s+(go[\d.]+)/m)?.[1];
  if (!required) throw new Error('Versi toolchain Go belum ditentukan di go.mod.');
  const sdk = path.join(work, 'sdk');
  const localGarble = path.join(work, 'tools', 'garble');
  const selected = { ...env, GOTOOLCHAIN: 'local' };
  if (fs.existsSync(path.join(sdk, 'bin/go')) && fs.existsSync(path.join(sdk, 'VERSION')) &&
      fs.readFileSync(path.join(sdk, 'VERSION'), 'utf8').split(/\s+/)[0] === required) {
    selected.GOROOT = fs.realpathSync(sdk);
    selected.PATH = path.join(selected.GOROOT, 'bin') + path.delimiter + (env.PATH || '');
  }
  if (!env.CHATLOOP_GARBLE_BINARY && fs.existsSync(localGarble)) selected.CHATLOOP_GARBLE_BINARY = localGarble;
  verifyLauncherTools(root, selected, required);
  return selected;
}

function verifyLauncherTools(root, env, required) {
  let info;
  try {
    info = JSON.parse(execFileSync('go', ['env', '-json', 'GOROOT', 'GOMODCACHE', 'GOVERSION'], { cwd: root, env, encoding: 'utf8' }));
  } catch {
    throw new Error(`Go tidak dapat dijalankan. Periksa instalasi ${required || 'Go 1.26'} dan PATH.`);
  }
  const resolve = dir => fs.existsSync(dir) ? fs.realpathSync(dir) : path.resolve(dir);
  const sdk = resolve(info.GOROOT);
  const cache = resolve(info.GOMODCACHE);
  if (sdk === cache || sdk.startsWith(cache + path.sep)) {
    throw new Error(`Garble memerlukan ${required || 'Go 1.26'} di luar GOMODCACHE. Pasang SDK terpisah dan tambahkan bin ke PATH.`);
  }
  if (required && info.GOVERSION !== required) {
    throw new Error(`Ditemukan ${info.GOVERSION}. Pasang ${required} di luar GOMODCACHE lalu tambahkan bin ke PATH.`);
  }
  const garble = env.CHATLOOP_GARBLE_BINARY || 'garble';
  let version;
  try { version = execFileSync(garble, ['version'], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch { throw new Error(`Garble belum tersedia. Jalankan go install mvdan.cc/garble@${GARBLE_VERSION}`); }
  if (version.split(/\r?\n/)[0].trim() !== `mvdan.cc/garble ${GARBLE_VERSION}`) throw new Error(`Build memerlukan garble ${GARBLE_VERSION}.`);
  if (required) console.log(`Toolchain desktop siap (${info.GOVERSION}, garble ${GARBLE_VERSION}).`);
  return garble;
}

export function buildProtectedGo(root, packagePath, target, goos) {
  readLicenseTrust(root);
  const flags = '-s -w' + (goos === 'windows' ? ' -H=windowsgui' : '');
  const args = ['build', '-trimpath', '-buildvcs=false', '-ldflags', flags, '-o', target, packagePath];
  const env = { ...process.env, CGO_ENABLED: '0', GOOS: goos, GOARCH: goos === 'darwin' ? 'arm64' : 'amd64' };
  // Eino depends on Sonic's JIT runtime loader, which garble explicitly rejects.
  // Preserve the tested AI runtime; never silently patch third-party internals
  // or claim that this backend is obfuscated. Its signed licensing is mandatory.
  if (packagePath === './backend') {
    execFileSync('go', args, { cwd: root, stdio: 'inherit', env });
    return;
  }
  if (packagePath !== './cmd/member-launcher') throw new Error('Target build runtime tidak dikenal.');
  const garble = verifyLauncherTools(root, process.env);
  execFileSync(garble, ['-literals', ...args], {
    cwd: root, stdio: 'inherit', env: { ...env, GOGARBLE: 'wa-assistant/cmd/member-launcher' },
  });
}
