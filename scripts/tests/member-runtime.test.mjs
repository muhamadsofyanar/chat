// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { downloadVerified, extractVerifiedZip, provisionTool, sourceFingerprint, acquireSetupLock, verifyInventory } from '../lib/member-runtime.mjs';

const sha = data => createHash('sha256').update(data).digest('hex');
function temporary(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "chatloop source member's files "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
function put(root, name, contents) {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
  return file;
}
async function zipFixture(t, names = ['go/bin/go.exe']) {
  const file = path.join(temporary(t), 'component.zip');
  const zip = new yazl.ZipFile();
  for (const name of names) zip.addBuffer(Buffer.from('synthetic program; never executed'), name);
  zip.end();
  await pipeline(zip.outputStream, fs.createWriteStream(file));
  const content = fs.readFileSync(file);
  return { file, content, spec: { name: 'Test component', folder: 'go-test', prefix: 'go', url: 'https://example.invalid/tool.zip', sha256: sha(content), required: ['bin/go.exe'], maxDownload: 1024 * 1024, maxExpanded: 1024 * 1024 } };
}

test('downloads reject checksum mismatches and oversized bodies without installing a cache file', async t => {
  const { spec, content } = await zipFixture(t);
  const root = temporary(t);
  const target = path.join(root, 'download.zip');
  let calls = 0;
  const fetcher = async () => { calls++; return new Response(content); };
  await assert.rejects(downloadVerified({ ...spec, sha256: '0'.repeat(64) }, target, { fetcher }), /Checksum/);
  assert.deepEqual(fs.readdirSync(root), []);
  await assert.rejects(downloadVerified({ ...spec, maxDownload: 1 }, target, { fetcher }), /ukuran/);
  assert.deepEqual(fs.readdirSync(root), []);
  await downloadVerified(spec, target, { fetcher });
  assert.deepEqual(fs.readFileSync(target), content);
  const before = calls;
  await downloadVerified(spec, target, { fetcher });
  assert.equal(calls, before);
  fs.appendFileSync(target, 'tampered');
  await assert.rejects(downloadVerified(spec, target, { fetcher }), /berubah/);
  assert.equal(calls, before, 'a modified cache must not be silently replaced');
});

test('component extraction rejects foreign roots, Windows duplicate paths and unsafe Windows filenames', async t => {
  for (const names of [['foreign/bin/go.exe'], ['go/bin/go.exe', 'go/bin/GO.exe'], ['go/bin/go.exe', 'go/bin/file:stream'], ['go/bin/go.exe', 'go/bin/CON.txt']]) {
    const { file, spec } = await zipFixture(t, names);
    await assert.rejects(extractVerifiedZip(file, temporary(t), spec), /Path|Nama/);
  }
  const { file, spec } = await zipFixture(t);
  await assert.rejects(extractVerifiedZip(file, temporary(t), { ...spec, maxExpanded: 1 }), /besar/);
});

test('canceling setup leaves no installed component or partial download', async t => {
  const { content, spec } = await zipFixture(t);
  const root = temporary(t);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(provisionTool(root, spec, { signal: controller.signal, fetcher: async () => new Response(content), log: () => {} }), { name: 'AbortError' });
  assert.equal(fs.existsSync(path.join(root, 'tools', spec.folder)), false);
  assert.deepEqual(fs.readdirSync(path.join(root, 'downloads')), []);
});

test('installed components are reused and missing or added files stop setup without re-downloading', async t => {
  const { content, spec } = await zipFixture(t);
  let calls = 0;
  const options = { fetcher: async () => { calls++; return new Response(content); }, log: () => {} };
  const base = temporary(t);
  const installed = await provisionTool(base, spec, options);
  assert.equal(await provisionTool(base, spec, options), installed);
  assert.equal(calls, 1);
  fs.rmSync(path.join(installed, 'bin/go.exe'));
  await assert.rejects(provisionTool(base, spec, options), /hilang|berubah/);
  assert.equal(calls, 1);
  put(installed, 'bin/go.exe', 'synthetic program; never executed');
  put(installed, 'bin/extra.dll', 'unlisted');
  await assert.rejects(verifyInventory(installed, { archive_sha256: spec.sha256 }), /bertambah/);
});

test('source build identity tracks source changes and ignores member data and local environment', t => {
  const root = temporary(t);
  for (const name of ['go.mod', 'go.sum', 'package.json', 'package-lock.json', 'scripts/start-member.mjs', 'scripts/lib/member-runtime.mjs', 'scripts/lib/license-build.mjs', 'backend/main.go', 'cmd/member-launcher/main.go', 'frontend/src/main.tsx', 'frontend/public/logo.svg', 'frontend/package.json', 'frontend/package-lock.json']) put(root, name, 'source fixture');
  const before = sourceFingerprint(root);
  put(root, '.env', 'synthetic member configuration');
  put(root, 'data/session.db', 'synthetic member session');
  put(root, 'backend/data/private.json', 'synthetic operational data');
  put(root, 'frontend/dist/index.html', 'generated output');
  put(root, 'backend/main_test.go', 'test change');
  assert.equal(sourceFingerprint(root), before);
  put(root, 'frontend/src/main.tsx', 'changed source');
  assert.notEqual(sourceFingerprint(root), before);
});

test('only one source setup can own the installation lock', t => {
  const root = temporary(t);
  const release = acquireSetupLock(root);
  assert.throws(() => acquireSetupLock(root), /terminal lain/);
  release();
  acquireSetupLock(root)();
});
