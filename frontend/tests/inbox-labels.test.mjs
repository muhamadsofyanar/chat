// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const inbox = readFileSync(new URL('../src/components/InboxPanel.tsx', import.meta.url), 'utf8');

test('label bisa dibuka dari header chat tanpa membuka panel detail', () => {
  assert.match(inbox, /aria-label="Label chat"/);
  assert.match(inbox, /onClick=\{\(\) => setLabelsTarget\(\{ sender, name: selectedName \|\| `\+\$\{sender\}` \}\)\}/);
});

test('label bisa dibuka dari menu baris daftar chat tanpa memilih chat dulu', () => {
  assert.match(inbox, /onLabels=\{openLabelsFor\}/);
  assert.match(inbox, /onClick=\{\(\) => \{ setActionsAnchor\(null\); onLabels\(ct\.sender\); \}\}/);
});

test('dialog label memakai target eksplisit, bukan chat yang sedang terpilih', () => {
  assert.match(inbox, /open=\{labelsTarget !== null\}/);
  assert.match(inbox, /sender=\{labelsTarget\?\.sender \|\| ''\}/);
});
