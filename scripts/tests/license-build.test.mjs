// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLicenseTrust, validateLicenseTrust } from '../lib/license-build.mjs';

test('official build refuses missing keys, changed authority and protocol downgrade', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const trust = readLicenseTrust(root);
  for (const change of [{ public_key: '' }, { key_id: '0000000000000000' }, { api_url: 'http://localhost' }, { protocol: 1 }]) {
    assert.throws(() => validateLicenseTrust({ ...trust, ...change }));
  }
});
