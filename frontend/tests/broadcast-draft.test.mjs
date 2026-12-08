// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import { broadcastRecipients, spinPreview } from '../src/components/broadcast/broadcastDraft.ts';

test('review and payload use unique normalized numbers while retaining the first available name', () => {
  assert.deepEqual(broadcastRecipients('081234567890\n+62 812-3456-7890,"Rina, Sales"\n6281234567890,Lain\n+65 8123 4567,Alex\n+81 90 1234 5678,Yuki\n12\nsalah\n'), {
    recipients: [
      { number: '6281234567890', name: 'Rina, Sales' },
      { number: '6581234567', name: 'Alex' },
      { number: '819012345678', name: 'Yuki' },
    ], invalid: 2, duplicate: 2,
  });
});

test('blank drafts stay empty and a bare foreign country code is never rewritten as Indonesia', () => {
  assert.deepEqual(broadcastRecipients(' \n\n'), { recipients: [], invalid: 0, duplicate: 0 });
  assert.equal(broadcastRecipients('81234567890,Budi').recipients[0].number, '81234567890');
});

test('spin preview preserves recipient variables and literal braces, including nested alternatives', () => {
  for (let i = 0; i < 20; i++) {
    const sample = spinPreview('{Halo|{Hai|Selamat pagi}} {nama}, kode {ABC}.');
    assert.match(sample, /^(Halo|Hai|Selamat pagi) \{nama\}, kode \{ABC\}\.$/);
  }
  assert.equal(spinPreview('Pesan {belum selesai'), 'Pesan {belum selesai');
});
