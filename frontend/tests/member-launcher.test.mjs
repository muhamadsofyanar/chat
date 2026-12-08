// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import { readLocalLauncherUsername } from '../src/services/memberLauncher.ts';

test('local launcher carries the saved account through to login', () => {
  assert.equal(readLocalLauncherUsername('?local=1&username=superadmin', '127.0.0.1'), 'superadmin');
  assert.equal(readLocalLauncherUsername('?local=1&username=toko.utama', 'localhost'), 'toko.utama');
});

test('remote or malformed links never select a local account', () => {
  assert.equal(readLocalLauncherUsername('?local=1&username=superadmin', 'chatloop.id'), '');
  for (const search of ['?username=superadmin', '?local=1', '?local=1&username=%3Cscript%3E', '?local=1&username=admin%0ALICENSE_KEY%3Dx']) {
    assert.equal(readLocalLauncherUsername(search, '127.0.0.1'), '');
  }
});
