// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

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

export function buildProtectedGo(root, packagePath, target, goos) {
  readLicenseTrust(root);
  const flags = '-s -w' + (goos === 'windows' ? ' -H=windowsgui' : '');
  const args = ['build', '-trimpath', '-buildvcs=false', '-ldflags', flags, '-o', target, packagePath];
  const env = { ...process.env, CGO_ENABLED: '0', GOOS: goos, GOARCH: 'amd64' };
  // Eino depends on Sonic's JIT runtime loader, which garble explicitly rejects.
  // Preserve the tested AI runtime; never silently patch third-party internals
  // or claim that this backend is obfuscated. Its signed licensing is mandatory.
  if (packagePath === './backend') {
    execFileSync('go', args, { cwd: root, stdio: 'inherit', env });
    return;
  }
  if (packagePath !== './cmd/member-launcher') throw new Error('Target build runtime tidak dikenal.');
  const goInfo = JSON.parse(execFileSync('go', ['env', '-json', 'GOROOT', 'GOMODCACHE'], { cwd: root, encoding: 'utf8' }));
  if (path.resolve(goInfo.GOROOT).startsWith(path.resolve(goInfo.GOMODCACHE) + path.sep)) throw new Error('Garble memerlukan instalasi Go 1.26 di luar GOMODCACHE; gunakan toolchain resmi, bukan toolchain otomatis di module cache.');
  const garble = process.env.CHATLOOP_GARBLE_BINARY || 'garble';
  let version;
  try { version = execFileSync(garble, ['version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch { throw new Error(`Tool build belum tersedia. Pasang dengan: go install mvdan.cc/garble@${GARBLE_VERSION}`); }
  if (!version.includes(`mvdan.cc/garble ${GARBLE_VERSION}`)) throw new Error(`Build memerlukan garble ${GARBLE_VERSION}.`);
  execFileSync(garble, ['-literals', ...args], {
    cwd: root, stdio: 'inherit', env: { ...env, GOGARBLE: 'wa-assistant/cmd/member-launcher' },
  });
}
