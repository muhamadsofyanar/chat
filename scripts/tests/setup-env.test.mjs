// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupEnv, readEnv } from '../setup-env.mjs';

function fixture(t, template = 'DB_PASS=\nJWT_SECRET=\nSUPERADMIN_USERNAME=superadmin\nSUPERADMIN_PASSWORD=\nLICENSE_KEY=\n') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chatloop-setup-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, '.env.example'), template);
  return root;
}

test('fresh installations get different secrets and do not print or overwrite them', t => {
  const first = fixture(t); const second = fixture(t);
  assert.equal(setupEnv(first).created, true); assert.equal(setupEnv(second).created, true);
  const file = path.join(first, '.env'); const original = fs.readFileSync(file, 'utf8');
  const a = readEnv(original); const b = readEnv(fs.readFileSync(path.join(second, '.env'), 'utf8'));
  assert.match(a.JWT_SECRET, /^[a-f0-9]{64}$/); assert.match(a.SUPERADMIN_PASSWORD, /^[\w-]{32}$/);
  assert.notEqual(a.JWT_SECRET, b.JWT_SECRET); assert.notEqual(a.SUPERADMIN_PASSWORD, b.SUPERADMIN_PASSWORD);
  assert.equal(a.LICENSE_KEY, ''); assert.deepEqual(setupEnv(first), { created: false, issues: [] });
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test('existing installations and LMS-provided credentials are preserved exactly', t => {
  const root = fixture(t); const file = path.join(root, '.env');
  const original = 'JWT_SECRET=\nSUPERADMIN_PASSWORD=\nLICENSE_KEY="member-fixture-license"\nDB_PASS="has # characters"\n';
  fs.writeFileSync(file, original);
  assert.deepEqual(setupEnv(root), { created: false, issues: ['JWT_SECRET', 'SUPERADMIN_PASSWORD'] });
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  const injected = fixture(t, 'JWT_SECRET=' + 'J'.repeat(48) + '\nSUPERADMIN_PASSWORD=member-unique-fixture-password\nLICENSE_KEY=member-fixture\n');
  setupEnv(injected);
  assert.equal(readEnv(fs.readFileSync(path.join(injected, '.env'), 'utf8')).LICENSE_KEY, 'member-fixture');
});

test('weak templates fail without creating .env and symlinks cannot redirect writes', t => {
  const root = fixture(t, 'JWT_SECRET=\nSUPERADMIN_PASSWORD=superadmin123\n');
  assert.throws(() => setupEnv(root), /Template belum valid/);
  assert.equal(fs.existsSync(path.join(root, '.env')), false);
  if (process.platform === 'win32') return;
  fs.symlinkSync(path.join(root, 'missing-target'), path.join(root, '.env'));
  assert.throws(() => setupEnv(root), /file biasa/);
  assert.equal(fs.existsSync(path.join(root, 'missing-target')), false);
});
