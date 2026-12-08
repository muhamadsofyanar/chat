// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeRecipients, mergeWhatsAppRecipients } from '../src/services/recipients.ts';
import { flowDisplayHint, flowUsesButtons } from '../src/components/flow/flowDraft.ts';

test('WhatsApp import refreshes stale profile names and clears names for unsaved numbers', () => {
  const text = mergeWhatsAppRecipients('628111111111,Nama profil\n628222222222,Profil asing\n6581234567,Nama manual', [
    { number: '0811-1111-111', name: 'Nama Kontak WA' },
    { number: '628222222222', name: '' },
    { number: '628111111111', name: 'Nama Kontak WA' },
    { number: '+81 90 1234 5678', name: ' Yuki\nJepang ' },
    { number: '123456789@lid', name: 'Not a phone' },
  ]);
  assert.deepEqual(analyzeRecipients(text).recipients, [
    { number: '628111111111', name: 'Nama Kontak WA' }, { number: '628222222222', name: '' },
    { number: '6581234567', name: 'Nama manual' }, { number: '819012345678', name: 'Yuki Jepang' },
  ]);
});

test('flow display matches the transport limits and explains automatic text selection', () => {
  const node = { message: 'Menu', options: [{ key: '1', label: 'Katalog', action: 'reply', reply: 'Ada' }] };
  assert.equal(flowUsesButtons('auto', node), true);
  assert.equal(flowUsesButtons('buttons', node), true);
  assert.equal(flowUsesButtons('text', node), false);
  const many = { ...node, options: Array(4).fill(node.options[0]) };
  assert.equal(flowUsesButtons('auto', many), false);
  assert.match(flowDisplayHint('auto', many), /lebih dari 3/);
  const long = { ...node, options: [{ ...node.options[0], label: 'Pilihan dengan nama terlalu panjang' }] };
  assert.equal(flowUsesButtons('auto', long), false);
  assert.match(flowDisplayHint('auto', long), /24 karakter/);
});
