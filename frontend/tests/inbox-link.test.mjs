// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import { readInboxLink, inboxLoginDestination } from '../src/components/inbox/inboxLink.ts';

test('handoff Inbox link preserves the agent and customer through login', () => {
  const search = '?tab=inbox&agent=7&sender=6281234567890';
  assert.deepEqual(readInboxLink(search), { agentId: 7, value: '6281234567890', n: -1 });
  assert.equal(inboxLoginDestination(search), `/app${search}`);
});

test('malformed links and external login destinations are never followed', () => {
  for (const search of ['?redirect=https://evil.test', '?tab=inbox&agent=-1&sender=6281234567890', '?tab=inbox&agent=7&sender=../settings', '?tab=inbox&agent=7&sender=6281', '?tab=settings&agent=7&sender=6281234567890']) {
    assert.equal(readInboxLink(search), null);
    assert.equal(inboxLoginDestination(search), '/app');
  }
  assert.equal(inboxLoginDestination('?tab=inbox&agent=7&sender=6281234567890&token=secret&redirect=https://evil.test'), '/app?tab=inbox&agent=7&sender=6281234567890');
});
