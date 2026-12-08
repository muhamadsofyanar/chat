// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import { cloneDraft, draftFromFlow, flowIssues, flowMenuEntries, flowOptionLabel, flowOptionLabelParts, flowPayload, flowUsesButtons, nextFlowKey, removeFlowOption, restoreDraft } from '../src/components/flow/flowDraft.ts';

function fixture() {
  return draftFromFlow({ enabled: true, trigger: 'bantuan', match_type: 'exact', display_mode: 'auto', delay_min: 3, delay_max: 6,
    structure: JSON.stringify({ root: 'welcome', nodes: {
      welcome: { message: 'Selamat datang', options: [
        { key: '1', label: 'Produk', action: 'goto', target: 'products' },
        { key: '2', label: 'Jam layanan', action: 'reply', reply: 'Senin sampai Jumat, 09.00–17.00 WIB.' },
        { key: '3', label: 'Bantuan CS', action: 'handoff', reply: 'Saya teruskan ke rekan CS.' },
      ] },
      products: { message: 'Pilih kategori', options: [{ key: '1', label: 'Kursus', action: 'goto', target: 'courses' }] },
      courses: { message: 'Informasi kursus', options: [{ key: '1', label: 'Tanya CS', action: 'handoff', reply: 'Saya teruskan pertanyaan kursus ke CS.' }] },
    } }),
  });
}

test('editing and restoring a legacy local draft preserve a custom root and delay', () => {
  const saved = fixture();
  const draft = cloneDraft(saved);
  draft.nodes.welcome.message = 'Pesan pembuka yang diperbarui';
  const payload = flowPayload(draft);
  assert.equal(JSON.parse(payload.structure).root, 'welcome');
  assert.equal(payload.delay_min, 3);
  assert.equal(payload.delay_max, 6);
  assert.deepEqual(draftFromFlow(payload), draft);
  delete draft.root;
  const restored = restoreDraft(JSON.stringify(draft), saved);
  assert.equal(restored.root, 'welcome');
  assert.equal(restored.nodes.welcome.message, 'Pesan pembuka yang diperbarui');
  assert.equal(saved.nodes.welcome.message, 'Selamat datang');
});

test('deleting a branch removes its descendants without erasing other menus or mutating the source', () => {
  const draft = fixture();
  draft.nodes.legacy = { message: 'Menu lama untuk ditinjau', options: [] };
  const before = JSON.stringify(draft);
  const next = removeFlowOption(draft, 'welcome', 0);
  assert.deepEqual(Object.keys(next.nodes).sort(), ['legacy', 'welcome']);
  assert.deepEqual(next.nodes.welcome.options.map(o => o.key), ['2', '3']);
  assert.equal(JSON.stringify(draft), before);
  assert.equal(flowMenuEntries(next).find(entry => entry.id === 'legacy').connected, false);
});

test('removing one old link preserves a shared submenu still used by another branch', () => {
  const draft = fixture();
  draft.nodes.welcome.options.push({ key: '4', label: 'Kursus langsung', action: 'goto', target: 'courses' });
  const next = removeFlowOption(draft, 'welcome', 0);
  assert.equal(next.nodes.products, undefined);
  assert(next.nodes.courses);
  assert.deepEqual(flowIssues(next), []);
});

test('adding a choice after deleting the middle one does not duplicate a remaining code', () => {
  const next = removeFlowOption(fixture(), 'welcome', 1);
  assert.equal(nextFlowKey(next.nodes.welcome.options), '2');
  assert.equal(nextFlowKey([{ key: ' 1 ' }, { key: '2' }, { key: '4' }]), '3');
});

test('reserved navigation codes and ambiguous graph links are actionable before saving', () => {
  const draft = fixture();
  assert.deepEqual(flowIssues(draft), []);
  draft.nodes.welcome.options[1].key = '0';
  assert(flowIssues(draft).some(issue => issue.nodeId === 'welcome' && issue.optionIndex === 1 && issue.field === 'key'));
  draft.nodes.welcome.options[1] = { key: '2', label: 'Produk lagi', action: 'goto', target: 'products' };
  assert(flowIssues(draft).some(issue => issue.optionIndex === 1 && issue.field === 'target'));
  draft.nodes.courses.options[0] = { key: '1', label: 'Putaran', action: 'goto', target: 'products' };
  assert(flowIssues(draft).some(issue => issue.nodeId === 'courses' && issue.field === 'target'));
});

test('malformed server data is not silently replaced by a default menu', () => {
  assert.throws(() => draftFromFlow({ structure: '{broken' }), /tidak dapat dibaca/);
  assert.throws(() => draftFromFlow({ structure: JSON.stringify({ root: 'missing', nodes: {} }) }), /utama tidak ditemukan/);
  const payload = flowPayload(fixture());
  const structure = JSON.parse(payload.structure);
  structure.nodes.courses.options = null;
  assert.deepEqual(draftFromFlow({ ...payload, structure: JSON.stringify(structure) }).nodes.courses.options, []);
  assert.throws(() => restoreDraft(JSON.stringify({ nodes: {} }), fixture()), /menu utama/);
});

test('button limits and free-form drafts are validated before preview too', () => {
  const draft = fixture();
  draft.displayMode = 'buttons';
  draft.nodes.welcome.options[0].label = 'Nama pilihan ini terlalu panjang untuk tombol';
  assert(flowIssues(draft).some(issue => issue.nodeId === 'welcome' && issue.field === 'label'));
  draft.delayMin = 12;
  draft.delayMax = 8;
  assert(flowIssues(draft).some(issue => issue.field === 'delay'));
  assert(flowIssues(draftFromFlow({ structure: '' })).some(issue => issue.field === 'options'));
});

test('existing strict button menus and local drafts retain content in the simplified display mode', () => {
  const source = { ...flowPayload(fixture()), display_mode: 'buttons' };
  const draft = draftFromFlow(source);
  assert.equal(draft.displayMode, 'auto');
  assert.equal(flowPayload(draft).structure, source.structure);
  assert.equal(restoreDraft(JSON.stringify({ ...draft, displayMode: 'buttons' }), draft).displayMode, 'auto');
  draft.nodes.welcome.options.push({ key: '4', label: 'Pilihan tambahan', action: 'reply', reply: 'Informasi' });
  assert.equal(flowUsesButtons(draft.displayMode, draft.nodes.welcome), false);
  assert.deepEqual(flowIssues(draft), []);
});

test('emoji changes keep full Unicode sequences, choice text, and payload intact', () => {
  const draft = fixture();
  for (const emoji of ['🛍️', '👩🏽‍💻', '🇮🇩', '1️⃣', '👨‍👩‍👧‍👦']) {
    const label = flowOptionLabel(emoji, 'Jam layanan');
    assert.deepEqual(flowOptionLabelParts(label), { emoji, name: 'Jam layanan' });
    draft.nodes.welcome.options[1].label = label;
    assert.equal(draftFromFlow(flowPayload(draft)).nodes.welcome.options[1].label, label);
    assert.equal(flowOptionLabel('', flowOptionLabelParts(label).name), 'Jam layanan');
  }
  assert.deepEqual(flowOptionLabelParts('Lihat katalog '), { emoji: '', name: 'Lihat katalog ' });
  assert.equal(flowOptionLabel('🛍️', 'Lihat katalog '), '🛍️ Lihat katalog ');
  draft.nodes.welcome.options[1].label = '🛍️';
  assert(flowIssues(draft).some(issue => issue.field === 'label' && issue.optionIndex === 1));
});
