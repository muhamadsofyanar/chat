// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import { aiSetupIssues, queryLoadState } from '../src/components/dashboardState.ts';

test('knowledge does not substitute for the persona required to enable AI', () => {
  assert.deepEqual(aiSetupIssues({ system_prompt: '  ', tone: 'ramah' }), ['Persona']);
  assert.deepEqual(aiSetupIssues({ system_prompt: 'Bantu pelanggan', tone: '' }), ['Gaya bahasa']);
  assert.deepEqual(aiSetupIssues({ system_prompt: 'Bantu pelanggan', tone: 'ramah' }), []);
  assert.deepEqual(aiSetupIssues(undefined), ['Persona', 'Gaya bahasa']);
});

test('pending data and failed refreshes are not presented as ready', () => {
  assert.equal(queryLoadState({ isPending: true, isError: false }), 'loading');
  assert.equal(queryLoadState({ isPending: false, isError: true }), 'error');
  assert.equal(queryLoadState({ isPending: false, isError: false }), 'ready');
});
