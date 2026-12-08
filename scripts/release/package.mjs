// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { allowedSource, allowedDirectory, inspectContent, sha256, MANIFEST_NAME, ARCHIVE_NAME, MAX_FILE_BYTES, MAX_TOTAL_BYTES, REQUIRED_FILES } from './policy.mjs';
import { writeArchive, verifyArchive } from './archive.mjs';

export function sourceSnapshot(root) {
  const entries = new Map(); let total = 0;
  function walk(directory, prefix = '') {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const name = prefix + entry.name; const full = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) {
        if (allowedSource(name) || allowedDirectory(name)) throw new Error(`Tautan tidak boleh dipakai sebagai source: ${name}`);
        continue;
      }
      if (entry.isDirectory()) { if (allowedDirectory(name)) walk(full, `${name}/`); continue; }
      if (!entry.isFile() || !allowedSource(name)) continue;
      const stat = fs.lstatSync(full); total += stat.size;
      if (stat.size > MAX_FILE_BYTES || total > MAX_TOTAL_BYTES) throw new Error('Snapshot source terlalu besar.');
      const bytes = fs.readFileSync(full); // Freeze checked bytes before creating the ZIP.
      inspectContent(name, bytes); entries.set(name, bytes);
    }
  }
  walk(root); entries.set('data/.gitkeep', Buffer.alloc(0));
  for (const name of REQUIRED_FILES) if (!entries.has(name)) throw new Error(`Source wajib belum tersedia: ${name}`);
  return new Map([...entries].sort(([a], [b]) => a.localeCompare(b, 'en')));
}

function gitState(root) {
  try {
    // Use git's own notion of where the work tree begins; comparing OS paths
    // directly is fragile on Windows (8.3 short names vs long names, slashes, case).
    const cdup = execFileSync('git', ['rev-parse', '--show-cdup'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (cdup) return { commit: null, dirty: null }; // root sits inside another repo, not at its top level
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const dirty = !!execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim();
    return { commit, dirty };
  } catch { return { commit: null, dirty: null }; }
}

export async function packageMember(root, { release = false, tag = '', outputDir = path.join(root, 'dist') } = {}) {
  const filename = path.join(outputDir, ARCHIVE_NAME); const checksumFile = `${filename}.sha256`;
  fs.mkdirSync(outputDir, { recursive: true });
  // A failed attempt must never leave a stale artifact available for publishing.
  for (const old of [filename, checksumFile]) fs.rmSync(old, { force: true });
  const state = gitState(root);
  if (release && (!state.commit || state.dirty !== false)) throw new Error('Paket rilis wajib dibuat dari commit bersih. Commit perubahan yang sudah ditinjau terlebih dahulu.');
  const entries = sourceSnapshot(root); const version = JSON.parse(entries.get('package.json')).version;
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Versi package.json harus berbentuk major.minor.patch.');
  if (tag && tag !== `v${version}`) throw new Error('Tag rilis tidak cocok dengan versi package.json.');
  const manifest = { schema: 1, product: 'ChatLoop', version, ...state, files: [...entries].map(([name, bytes]) => ({ path: name, bytes: bytes.length, sha256: sha256(bytes) })) };
  entries.set(MANIFEST_NAME, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
  const temporary = path.join(outputDir, `.package-${randomUUID()}.zip`);
  try {
    await writeArchive(temporary, entries); await verifyArchive(temporary, manifest);
    const checksum = sha256(fs.readFileSync(temporary)); fs.renameSync(temporary, filename);
    fs.writeFileSync(checksumFile, `${checksum}  ${ARCHIVE_NAME}\n`);
    return { filename, checksumFile, manifest, checksum };
  } catch (error) {
    fs.rmSync(filename, { force: true }); fs.rmSync(checksumFile, { force: true }); throw error;
  } finally { fs.rmSync(temporary, { force: true }); }
}
