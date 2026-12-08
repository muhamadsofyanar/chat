// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { verifyWindowsPreview } from '../verify-windows-preview.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function fixture(t, extra = [], revision = 7) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'chatloop-windows-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const names = ['ChatLoop.exe', 'runtime/chatloop-server.exe', 'runtime/frontend/dist/index.html', 'MULAI-DI-WINDOWS.md', ...['mariadbd.exe', 'mariadb-install-db.exe', 'mariadb.exe', 'mariadb-admin.exe'].map(name => `runtime/mariadb/bin/${name}`), ...extra];
  const body = Buffer.from('fixture');
  const manifest = { schema: 1, product: 'ChatLoop', version: '1.10.2', target: 'windows-amd64', kind: 'review-preview', launcher_revision: revision, layout: 'runtime-folder', source: { commit: 'a'.repeat(40), dirty: false }, license_signature_pinned: true, license_protocol: 3, license_signing_key_id: '912ee73df4de9db9', obfuscator: 'garble v0.17.0', obfuscation_scope: ['launcher'], backend_obfuscated: false, debug_symbols_stripped: true, authenticode_signed: false, mariadb_sha256: 'b'.repeat(64), files: names.map(name => ({ path: name, bytes: body.length, sha256: sha(body) })) };
  const zip = new yazl.ZipFile();
  for (const name of names) zip.addBuffer(body, `chatloop-windows/${name}`);
  zip.addBuffer(Buffer.from(JSON.stringify(manifest)), 'chatloop-windows/runtime-manifest.json');
  zip.end();
  const filename = path.join(dir, 'preview.zip');
  await pipeline(zip.outputStream, createWriteStream(filename));
  await fs.writeFile(`${filename}.sha256`, `${sha(await fs.readFile(filename))}  preview.zip\n`);
  return filename;
}

test('Windows preview verifies the complete runtime folder layout', async t => {
  for (const revision of [6, 7]) {
    const result = await verifyWindowsPreview(await fixture(t, [], revision));
    assert.equal(result.files, 8);
  }
});

test('runtime folders cannot smuggle settings, sessions, or logs into the ZIP', async t => {
  for (const name of ['runtime/.env', 'runtime/runtime.json', 'runtime/db-client.ini', 'runtime/wa-assistant.db', 'runtime/data/.license-machine-id', 'runtime/logs/server.log']) {
    await assert.rejects(verifyWindowsPreview(await fixture(t, [name])), /Data member/);
  }
});
