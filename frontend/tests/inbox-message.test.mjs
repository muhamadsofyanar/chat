// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import { deliveryPresentation, isOutgoingHistoryMessage, messageActions, whatsappTextParts } from '../src/components/inbox/messagePresentation.ts';

const plain = parts => parts.map(p => 'children' in p ? plain(p.children) : p.text).join('');

test('AI media and caption share outgoing ownership; received and legacy attachments stay incoming', () => {
  assert.equal(isOutgoingHistoryMessage({ reply: 'Ini pratinjaunya.', from_human: false }), true);
  assert.equal(isOutgoingHistoryMessage({ reply: '', from_human: true }), true);
  assert.equal(isOutgoingHistoryMessage({ message: 'Foto pelanggan', from_human: false }), false);
  assert.equal(isOutgoingHistoryMessage({ message: 'Foto pelanggan', reply: 'Terima kasih.', from_human: false }), false);
  assert.equal(isOutgoingHistoryMessage({ message: '', reply: '', from_human: false }), false);
});

test('delivery distinguishes sent, received, read, pending and failed messages', () => {
  assert.equal(deliveryPresentation('sent').icon, 'single');
  assert.equal(deliveryPresentation('delivered').icon, 'double');
  assert.equal(deliveryPresentation('delivered').read, false);
  assert.equal(deliveryPresentation('read').read, true);
  assert.equal(deliveryPresentation('pending_retry').icon, 'clock');
  assert.equal(deliveryPresentation('failed_send').icon, 'error');
  assert.equal(deliveryPresentation('uncertain').label, 'Pengiriman belum dipastikan');
});

test('only the actual outgoing stanza can be revoked or quoted on the right', () => {
  const incoming = { wa_msg_id: 'incoming', message: 'Harga?', from_human: false };
  assert.deepEqual(messageActions(incoming, 'left'), { canReply: true, canRevoke: false, canReact: true });
  assert.deepEqual(messageActions({ ...incoming, reply: 'Rp75.000' }, 'right'), { canReply: false, canRevoke: false, canReact: true });
  const outgoing = { wa_msg_id: 'outgoing', reply: 'Rp75.000', from_human: false };
  assert.deepEqual(messageActions(outgoing, 'right'), { canReply: true, canRevoke: true, canReact: true });
  for (const extra of [{ revoked: true }, { wa_msg_id: '' }, { delivery_status: 'pending_retry' }, { delivery_status: 'failed_send' }, { delivery_status: 'uncertain' }]) {
    assert.deepEqual(messageActions({ ...outgoing, ...extra }, 'right'), { canReply: false, canRevoke: false, canReact: false });
  }
  assert.equal(messageActions({ ...incoming, sender: '123@g.us' }, 'left').canReply, false);
  assert.equal(messageActions({ ...incoming, sender: '123@g.us', participant_jid: '123@s.whatsapp.net' }, 'left').canReply, true);
});

test('WhatsApp text formats emphasis and preserves paragraphs, code and link punctuation', () => {
  const parts = whatsappTextParts('*Pesanan*\n_Total:_ ~Rp90.000~ Rp75.000\nhttps://example.com/product_id.');
  assert.equal(parts[0].kind, 'bold');
  assert.equal(plain(parts), 'Pesanan\nTotal: Rp90.000 Rp75.000\nhttps://example.com/product_id.');
  assert.equal(parts.find(p => p.kind === 'link').text, 'https://example.com/product_id');
  assert.deepEqual(whatsappTextParts('```*literal*\n_data_```'), [{ kind: 'code', text: '*literal*\n_data_' }]);
  assert.equal(plain(whatsappTextParts('*tebal _miring_*')), 'tebal miring');
});

test('formatting does not turn HTML or unsafe schemes into executable markup', () => {
  const raw = '<img src=x onerror=alert(1)> javascript:alert(1) data:text/html,hello nama_produk *belum ditutup';
  assert.deepEqual(whatsappTextParts(raw), [{ kind: 'text', text: raw }]);
});

test('call IDs cannot be used to quote or revoke a WhatsApp message', () => {
  for (const side of ['left', 'right']) {
    assert.deepEqual(messageActions({ media_type: 'call', wa_msg_id: 'call-example', from_human: true }, side), { canReply: false, canRevoke: false, canReact: false });
  }
});

test('system activity IDs cannot be quoted or revoked', () => {
  for (const side of ['left', 'right']) {
    assert.deepEqual(messageActions({ media_type: 'system', wa_msg_id: 'pin-action', from_human: true }, side), { canReply: false, canRevoke: false, canReact: false });
  }
});

test('reactions require a settled WhatsApp stanza but not a quote identity', () => {
  assert.equal(messageActions({ wa_msg_id: 'g1', message: 'Halo', sender: '123@g.us', from_human: false }, 'left').canReact, true);
  assert.equal(messageActions({ wa_msg_id: 'g1', message: 'Halo', revoked: true, from_human: false }, 'left').canReact, false);
});
