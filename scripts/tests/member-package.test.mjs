// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { packageMember, sourceSnapshot } from '../release/package.mjs';
import { readArchive, verifyArchive, writeArchive } from '../release/archive.mjs';
import { MANIFEST_NAME, ARCHIVE_NAME, inspectContent, sha256 } from '../release/policy.mjs';
import { writeExportAttributes } from '../release/export.mjs';
import yauzl from 'yauzl';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const releaseVersion = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).version;
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "chatloop member's package "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, bytes] of sourceSnapshot(repo)) put(root, name, bytes);
  return root;
}
function put(root, name, bytes) {
  const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes); return file;
}

test('runtime data and secret files never enter the real ZIP, including nested and Windows names', async t => {
  const root = fixture(t);
  const canaries = ['.env', '.env.production', 'data/media/member.jpg', 'data/knowledge/private.json', 'data/ai-simulation-logs/chat.jsonl', 'backend/data/session.db', 'backend/source-runtime/local.go', 'source-runtime/builds/ChatLoop.exe', 'backup.sql', 'secrets/private.pem', 'credentials.json', 'wa-assistant', 'backend/wa-assistant.exe', 'private.sqlite3-wal', 'frontend/src/secrets/private.ts', 'node_modules/private.js', '.tmp/trace.jsonl', 'docs/RELEASE-PACKAGING.md'];
  const marker = `synthetic-sensitive-${randomUUID()}`;
  for (const name of canaries) put(root, name, marker);
  const result = await packageMember(root); const { entries, manifest } = await verifyArchive(result.filename);
  for (const name of canaries) assert.equal(entries.has(name), false, name);
  for (const bytes of entries.values()) assert.equal(bytes.includes(Buffer.from(marker)), false);
  assert.equal(entries.has('.env.example'), true); assert.equal(entries.has('backend/services/testdata/status/video.mp4'), true);
  for (const name of ['docs/EULA.md', 'docs/INSTALL-LOCAL.md', `docs/UPDATE-v${releaseVersion}.md`, 'docs/AI-KNOWLEDGE.md']) assert.ok(entries.has(name), name);
  for (const name of [
    'scripts/start-member.mjs', 'scripts/lib/member-runtime.mjs',
    'docs/INSTALL-WINDOWS-SOURCE.md', 'backend/processutil/command_windows.go',
    'scripts/reclaim-dev-port.mjs', 'scripts/lib/dev-ports.mjs',
    'backend/phone/testdata/numbers.json',
    'frontend/src/components/editor/emojiKeywords.id.json',
    'frontend/public/vendor/scalar-1.59.3.js',
    'frontend/public/assets/examples/contoh-penerima.csv',
    'frontend/public/assets/examples/contoh-penerima.xlsx',
    'frontend/public/assets/examples/contoh-penerima-variabel.csv',
    'frontend/public/assets/examples/contoh-penerima-variabel.xlsx',
    'frontend/public/opus/encoderWorker.umd.js',
    'frontend/public/opus/OggOpusEncoder.wasm', 'frontend/public/opus/LICENSE.md',
    'frontend/tests/fixtures/recipients.xlsx', 'frontend/tests/fixtures/recipient-variables.xlsx',
  ]) {
    assert.ok(entries.has(name), `Berkas pendukung hilang dari ZIP: ${name}`);
    assert.deepEqual(entries.get(name), fs.readFileSync(path.join(repo, name)), name);
  }
  assert.equal(entries.get('data/.gitkeep').length, 0); assert.equal(manifest.version, releaseVersion);
  assert.match(fs.readFileSync(result.checksumFile, 'utf8'), /^[a-f0-9]{64}  chatloop-master\.zip\n$/);
});

test('content leaks and license bypass stop packaging and remove any stale ZIP', async t => {
  const root = fixture(t); const result = await packageMember(root);
  const name = 'backend/services/private_fixture.go';
  const key = ['sk', 'or', 'v1', 'a'.repeat(48)].join('-');
  put(root, name, `package services\nconst leaked = "${key}"\n`);
  await assert.rejects(packageMember(root), error => /Pola rahasia/.test(error.message) && !error.message.includes(key));
  assert.equal(fs.existsSync(result.filename), false); assert.equal(fs.existsSync(result.checksumFile), false);
  fs.unlinkSync(path.join(root, name));
  put(root, '.air.toml', 'cmd = "go build -ldflags DevMode=true"');
  await assert.rejects(packageMember(root), /bypass lisensi/);
});

test('packaging and verification reject missing or untrusted dependency integrity', async t => {
  for (const name of ['package-lock.json', 'frontend/package-lock.json', 'backend/embeddingruntime/assets/package-lock.json']) {
    const original = fs.readFileSync(path.join(repo, name));
    inspectContent(name, original);
    for (const change of [
      pkg => { delete pkg.integrity; },
      pkg => { delete pkg.resolved; },
      pkg => { pkg.resolved = 'https://registry.npmjs.org.untrusted.invalid/package.tgz'; },
      pkg => { pkg.integrity = 'sha512-' + Buffer.alloc(32).toString('base64'); },
    ]) {
      const lock = JSON.parse(original);
      change(Object.entries(lock.packages).find(([location]) => location)[1]);
      assert.throws(() => inspectContent(name, Buffer.from(JSON.stringify(lock))), /integrity SHA-512/);
    }
  }
  const root = fixture(t);
  const { filename } = await packageMember(root);
  const entries = await readArchive(filename);
  const name = 'frontend/package-lock.json';
  const lock = JSON.parse(entries.get(name));
  delete Object.entries(lock.packages).find(([location]) => location)[1].integrity;
  const contents = Buffer.from(JSON.stringify(lock));
  put(root, name, contents);
  await assert.rejects(packageMember(root), /integrity SHA-512/);
  assert.equal(fs.existsSync(filename), false, 'a failed check must not leave a stale distributable');
  entries.set(name, contents);
  const manifest = JSON.parse(entries.get(MANIFEST_NAME));
  Object.assign(manifest.files.find(file => file.path === name), { bytes: contents.length, sha256: sha256(contents) });
  entries.set(MANIFEST_NAME, Buffer.from(JSON.stringify(manifest)));
  const altered = path.join(root, 'incomplete-lock.zip');
  await writeArchive(altered, [...entries]);
  await assert.rejects(verifyArchive(altered), /integrity SHA-512/);
});

test('verifier rejects unlisted files, tampering, duplicates, and symlink entries', async t => {
  const root = fixture(t); const { filename } = await packageMember(root); const entries = await readArchive(filename);
  const extra = path.join(root, 'extra.zip');
  await writeArchive(extra, [...entries, ['data/media/leak.jpg', Buffer.from('synthetic')]]);
  await assert.rejects(verifyArchive(extra), /di luar manifest/);
  const changed = new Map(entries); changed.set('README.md', Buffer.from('changed after manifest'));
  const altered = path.join(root, 'altered.zip'); await writeArchive(altered, changed);
  await assert.rejects(verifyArchive(altered), /Checksum/);
  const duplicate = path.join(root, 'duplicate.zip'); await writeArchive(duplicate, [...entries, ['README.md', entries.get('README.md')]]);
  await assert.rejects(verifyArchive(duplicate), /path ganda/);
  const raw = fs.readFileSync(filename); let offset = 0;
  while ((offset = raw.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), offset)) >= 0) {
    raw.writeUInt32LE((0o120777 << 16) >>> 0, offset + 38); break;
  }
  const symlinkZip = put(root, 'symlink.zip', raw);
  await assert.rejects(verifyArchive(symlinkZip), /tautan/);
  assert.ok(entries.has(MANIFEST_NAME));
});

test('release requires the matching version and a clean Git commit', async t => {
  const root = fixture(t);
  await assert.rejects(packageMember(root, { release: true }), /commit bersih/);
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=Release Test', '-c', 'user.email=release-test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture'], { cwd: root });
  await assert.rejects(packageMember(root, { release: true, tag: 'v0.0.0' }), /Tag rilis/);
  const result = await packageMember(root, { release: true, tag: `v${releaseVersion}` });
  assert.equal(result.manifest.dirty, false); assert.match(result.manifest.commit, /^[a-f0-9]{40}$/);
  fs.appendFileSync(path.join(root, 'README.md'), '\nchanged');
  await assert.rejects(packageMember(root, { release: true }), /commit bersih/);
  assert.equal(fs.existsSync(result.filename), false);
});

test('workflow output paths refer to the actual verified ZIP and checksum', async t => {
  const root = fixture(t);
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'), 'junction');
  const output = path.join(os.tmpdir(), `chatloop-output-${process.pid}-${Date.now()}`);
  t.after(() => fs.rmSync(output, { force: true }));
  const result = spawnSync(process.execPath, ['scripts/pack-master.mjs'], { cwd: root, encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: output, GITHUB_REF_TYPE: '', GITHUB_REF_NAME: '' } });
  assert.equal(result.status, 0, result.stderr);
  const outputs = Object.fromEntries(fs.readFileSync(output, 'utf8').trim().split('\n').map(line => line.split('=')));
  assert.equal(outputs.archive, `dist/${ARCHIVE_NAME}`); assert.equal(outputs.checksum, `dist/${ARCHIVE_NAME}.sha256`);
  assert.ok(fs.statSync(path.join(root, outputs.checksum)).size > 0);
  await verifyArchive(path.join(root, outputs.archive));
  const verify = spawnSync(process.execPath, ['scripts/verify-member.mjs', outputs.archive], { cwd: root, encoding: 'utf8' });
  assert.equal(verify.status, 0, verify.stderr);
  fs.appendFileSync(path.join(root, outputs.archive), 'tampered trailer');
  const broken = spawnSync(process.execPath, ['scripts/verify-member.mjs', outputs.archive], { cwd: root, encoding: 'utf8' });
  assert.notEqual(broken.status, 0);
});

test('automatic Git source archives exclude tracked private files and internal reports', async t => {
  const root = fixture(t);
  const expected = sourceSnapshot(root);
  const marker = `synthetic-private-${randomUUID()}`;
  for (const name of ['.env', 'data/session.db', '.tmp/test-log.json', 'docs/internal-audit.md', 'docs/RELEASE-PACKAGING.md', '.github/private.txt', 'backend/unreviewed.txt']) put(root, name, marker);
  writeExportAttributes(root);
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['-c', 'core.autocrlf=false', 'add', '-f', '.'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=Release Test', '-c', 'user.email=release-test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'archive fixture'], { cwd: root });
  const filename = path.join(root, 'git-source.zip');
  execFileSync('git', ['archive', '--format=zip', `--output=${filename}`, 'HEAD'], { cwd: root });
  const zip = await yauzl.openPromise(filename, { validateEntrySizes: true, strictFileNames: true });
  const seen = new Set();
  try {
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName.endsWith('/')) continue;
      assert.ok(expected.has(entry.fileName), `File di luar kebijakan: ${entry.fileName}`);
      const chunks = [];
      for await (const chunk of await zip.openReadStreamPromise(entry)) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      assert.deepEqual(bytes, expected.get(entry.fileName), entry.fileName);
      assert.equal(bytes.includes(Buffer.from(marker)), false);
      seen.add(entry.fileName);
    }
  } finally { zip.close(); }
  assert.deepEqual([...seen].sort(), [...expected.keys()].sort());
});
