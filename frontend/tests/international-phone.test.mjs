// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { normalizePhone, isValidPhone } from '../src/services/phone.ts';
import { parseRecipientLine } from '../src/services/recipients.ts';
import { readInboxLink, inboxLoginDestination } from '../src/components/inbox/inboxLink.ts';

const cases = JSON.parse(readFileSync(new URL('../../backend/phone/testdata/numbers.json', import.meta.url), 'utf8'));
for (const example of cases) {
  test(`shared international phone contract: ${example.label}`, () => {
    const number = normalizePhone(example.input);
    assert.equal(number, example.number);
    assert.equal(normalizePhone(number), number, 'identity must survive repeated normalization');
    assert.equal(isValidPhone(number), example.valid);
  });
}

test('recipient previews and submissions preserve foreign codes and names', () => {
  for (const [line, expected] of [
    ['Yuki +81 90 1234 5678', { number: '819012345678', name: 'Yuki' }],
    ['0086 131 2345 6789,Wei', { number: '8613123456789', name: 'Wei' }],
    ['Alex;+65 8123 4567', { number: '6581234567', name: 'Alex' }],
    ['Budi,081234567890', { number: '6281234567890', name: 'Budi' }],
    ['6831234,Tala', { number: '6831234', name: 'Tala' }],
    ['number,name', { number: '', name: '' }],
    ['1234,Broken', { number: '', name: '' }],
  ]) assert.deepEqual(parseRecipientLine(line), expected);
});

test('international Inbox links survive login with a canonical customer identity', () => {
  for (const sender of ['+81 90 1234 5678', '00819012345678', '819012345678']) {
    const query = `?tab=inbox&agent=7&sender=${encodeURIComponent(sender)}`;
    assert.deepEqual(readInboxLink(query), { agentId: 7, value: '819012345678', n: -1 });
    assert.equal(inboxLoginDestination(query), '/app?tab=inbox&agent=7&sender=819012345678');
  }
});
