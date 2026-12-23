// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import path from 'node:path';
import { createHash } from 'node:crypto';

export const ARCHIVE_NAME = 'chatloop-master.zip';
export const MANIFEST_NAME = 'release-manifest.json';
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 64 * 1024 * 1024;
export const REQUIRED_FILES = ['package.json', 'package-lock.json', '.env.example', '.air.toml', '.air.windows.toml', 'go.mod', 'go.sum', 'backend/main.go', 'backend/license/watermark.go', 'backend/license/trust.json', 'cmd/member-launcher/main.go', 'cmd/member-launcher/page.html', 'frontend/package.json', 'frontend/package-lock.json', 'frontend/src/main.tsx', 'scripts/setup-env.mjs', 'scripts/dev.mjs', 'scripts/build-member-windows.mjs', 'scripts/pack-master.mjs', 'scripts/verify-member.mjs', 'scripts/release/package.mjs', 'scripts/release/archive.mjs', 'scripts/release/policy.mjs', 'docs/EULA.md', 'docs/INSTALL-WINDOWS-MEMBER.md'];
REQUIRED_FILES.push('scripts/start-member.mjs', 'scripts/lib/member-runtime.mjs', 'docs/INSTALL-WINDOWS-SOURCE.md', 'MULAI-DI-WINDOWS.txt');
const roots = new Set(['.air.toml', '.air.windows.toml', '.env.example', '.gitignore', 'README.md', 'NOTICE', 'SOURCE-LICENSE.template.md', 'go.mod', 'go.sum', 'package.json', 'package-lock.json']);
roots.add('MULAI-DI-WINDOWS.txt');
const docs = new Set(['EULA.md', 'INSTALL-LOCAL.md', 'INSTALL-WINDOWS-MEMBER.md', 'INSTALL-WINDOWS-SOURCE.md', 'UPDATE-v1.9.0.md', 'UPDATE-v1.10.0.md', 'UPDATE-v1.10.1.md', 'UPDATE-v1.11.0.md', 'UPDATE-v1.12.0.md', 'AI-KNOWLEDGE.md', 'GATEWAY-RELIABILITY.md']);
const scripts = new Set(['dev.mjs', 'dev.sh', 'dev.ps1', 'dev.bat', 'reclaim-dev-port.mjs', 'lib/dev-ports.mjs', 'setup-env.mjs', 'start-member.mjs', 'lib/member-runtime.mjs', 'build-member-windows.mjs', 'verify-windows-preview.mjs', 'pack-master.mjs', 'verify-member.mjs', 'eval-agent.mjs', 'test-backend.mjs']);

export function validPath(name) {
  return typeof name === 'string' && name.length <= 240 && !/[\\\x00-\x1f:]/.test(name) && !name.startsWith('/') && name.split('/').every(part => part !== '' && part !== '.' && part !== '..' && !/[. ]$/.test(part) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
}

export function forbiddenPath(name) {
  if (!validPath(name)) return true;
  if (name === 'data/.gitkeep') return false;
  const parts = name.toLowerCase().split('/');
  if (parts.some(p => ['data', 'node_modules', 'source-runtime', '.git', '.tmp', 'tmp', 'dist', 'build', 'backups', 'backup', 'secrets', 'credentials', '.idea', '.vscode', '.codex', '.agents', '.hermes', 'coverage'].includes(p))) return true;
  const base = parts.at(-1);
  return (/^\.env(?:\.|$)/.test(base) && !/^\.env(?:\.[a-z0-9_-]+)?\.example$/.test(base)) ||
    /\.(?:db|sqlite3?)(?:-.*)?$|\.(?:pem|key|p12|pfx|bak|dump|zip|tar|tgz|log|exe|dll|dylib|so)$/.test(base) ||
    /^(?:id_rsa|id_ed25519|credentials(?:\..*)?|service-account.*\.json|\.license-machine-id|wa-assistant|\.ds_store|thumbs\.db)$/.test(base);
}

export function allowedSource(name) {
  if (forbiddenPath(name)) return false;
  if (name === 'docs/INSTALL-DESKTOP.md' || /^scripts\/desktop\/(?:build\.mjs|mac-database\.mjs|Windows\.nsi|(?:Brand|Installer|ChatLoop)\.swift)$/.test(name)) return true;
  if (name === 'backend/license/trust.json' || name === 'backend/handlers/openapi_v1.json' || name === 'scripts/lib/license-build.mjs' || name === 'scripts/build-member-linux.mjs' || name === 'docs/UPDATE-v1.10.2.md' || name === 'docs/LICENSE-SECURITY.md') return true;
  if (roots.has(name) || name === 'data/.gitkeep') return true;
  if (/^backend\/.+\.go$/.test(name) || /^backend\/migrations\/[\w.-]+\.sql$/.test(name)) return true;
  if (/^backend\/embeddingruntime\/assets\/(?:package(?:-lock)?\.json|worker\.mjs)$/.test(name)) return true;
  if (/^cmd\/member-launcher\/.+\.(?:go|html)$/.test(name)) return true;
  if (['backend/services/testdata/evaluations/ngertikode.v1.json', 'backend/services/testdata/status/video.mp4', 'backend/services/testdata/status/README.md'].includes(name)) return true;
  if (name === 'backend/phone/testdata/numbers.json') return true;
  if (/^backend\/knowledgepdf\/testdata\/(?:business|scan|mixed|protected)\.pdf$/.test(name) || name === 'frontend/public/contoh-pengetahuan-ai.txt') return true;
  if (/^frontend\/(?:src|public)\/.+\.(?:tsx?|jsx?|css|svg|png|jpe?g|webp|ico|woff2?)$/.test(name)) return true;
  if (/^frontend\/public\/assets\/examples\/contoh-penerima(?:-variabel)?\.(?:csv|xlsx)$/.test(name)) return true;
  if (/^frontend\/public\/opus\/(?:OggOpusEncoder\.wasm|LICENSE\.md)$/.test(name)) return true;
  if (/^frontend\/tests\/.+\.mjs$/.test(name)) return true;
  if (/^frontend\/tests\/fixtures\/(?:recipients|recipient-variables)\.xlsx$/.test(name)) return true;
  if (/^frontend\/(?:README\.md|package(?:-lock)?\.json|index\.html|tsconfig(?:\.[\w-]+)?\.json|vite\.config\.ts|eslint\.config\.js)$/.test(name)) return true;
  if (name === 'frontend/public/third-party-notices.txt') return true;
  if (name === 'frontend/src/components/editor/emojiKeywords.id.json') return true;
  if (name.startsWith('docs/')) return docs.has(name.slice(5));
  if (name.startsWith('scripts/')) return scripts.has(name.slice(8)) || /^scripts\/(?:release\/[\w-]+\.mjs|tests\/[\w-]+\.test\.mjs)$/.test(name);
  return false;
}

export function allowedDirectory(name) {
  return !forbiddenPath(name) && /^(?:backend|cmd|frontend|docs|scripts)(?:\/|$)/.test(name);
}

export function sha256(bytes) { return createHash('sha256').update(bytes).digest('hex'); }

function inspectLockfile(name, text) {
  let lock;
  try { lock = JSON.parse(text); } catch { throw new Error(`Lockfile tidak valid: ${name}`); }
  if (lock?.lockfileVersion !== 3 || !lock.packages || typeof lock.packages !== 'object' || Array.isArray(lock.packages) || !lock.packages['']) {
    throw new Error(`Struktur lockfile tidak valid: ${name}`);
  }
  for (const [location, pkg] of Object.entries(lock.packages)) {
    if (!location) continue;
    const fail = () => { throw new Error(`Dependency harus memiliki versi, URL registry resmi, dan integrity SHA-512 lengkap: ${name} (${location})`); };
    if (!validPath(location) || !location.startsWith('node_modules/') || !pkg || pkg.link || typeof pkg.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(pkg.version)) fail();
    let url;
    try { url = new URL(pkg.resolved); } catch { fail(); }
    if (url.protocol !== 'https:' || url.host !== 'registry.npmjs.org' || url.username || url.password || url.search || url.hash || !url.pathname.endsWith('.tgz')) fail();
    if (typeof pkg.integrity !== 'string' || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(pkg.integrity)) fail();
    const digest = Buffer.from(pkg.integrity.slice(7), 'base64');
    if (digest.length !== 64 || `sha512-${digest.toString('base64')}` !== pkg.integrity) fail();
  }
}

export function inspectContent(name, bytes) {
  if (bytes.length > MAX_FILE_BYTES) throw new Error(`File melebihi batas paket: ${name}`);
  if (bytes.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46])) || bytes.subarray(0, 2).toString() === 'MZ' || ['cffaedfe', 'feedfacf', 'cafebabe'].includes(bytes.subarray(0, 4).toString('hex'))) throw new Error(`Executable tidak boleh masuk paket: ${name}`);
  if (/\.(?:png|jpe?g|webp|ico|woff2?|pdf|mp4)$/.test(name)) return;
  const text = bytes.toString('utf8');
  if (/(?:^|\/)package-lock\.json$/.test(name)) inspectLockfile(name, text);
  const suspicious = [
    /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/,
    /\b(?:sk-or-v1-[a-f0-9]{32,}|sk-[A-Za-z0-9_-]{32,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,}|hf_[A-Za-z0-9]{30,}|AKIA[A-Z0-9]{16})\b/,
    /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{20,}\b/,
  ];
  if (suspicious.some(pattern => pattern.test(text))) throw new Error(`Pola rahasia terdeteksi; periksa file ${name}. Nilai tidak ditampilkan.`);
  if (/\.env.*example$|\.env\.example$/.test(name)) {
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z][A-Z0-9_]*(?:KEY|SECRET|PASSWORD|TOKEN|PASS)[A-Z0-9_]*)\s*=\s*(.*)$/);
      if (match && match[2].replace(/\s*#.*$/, '').replace(/^["']|["']$/g, '').trim()) throw new Error(`Template harus kosong pada ${match[1]}: ${name}`);
    }
  }
  if (/^\.air|^scripts\/dev\.|^scripts\/start-member\.mjs$/.test(name) && /DevMode\s*=\s*true/.test(text)) throw new Error(`Mode bypass lisensi aktif pada ${name}`);
  if (name === 'backend/license/watermark.go') {
    for (const [field, placeholder] of [['Owner', 'OWNER'], ['Email', 'EMAIL'], ['OrderID', 'ORDER_ID'], ['Fingerprint', 'FINGERPRINT_HASH']]) {
      if (!new RegExp(`Watermark${field}\\s*=\\s*"\\{\\{LICENSE_${placeholder}\\}\\}"`).test(text)) throw new Error('Paket master tidak boleh berisi watermark milik satu member.');
    }
  }
}

export function executableMode(name) { return path.extname(name) === '.sh' ? 0o100755 : 0o100644; }
