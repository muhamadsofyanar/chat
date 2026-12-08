// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSpinText, insertAtSelection, spinTextAtSelection } from '../src/components/editor/textInsertion.ts';
import { scheduleTimestamp, suggestedSchedule } from '../src/components/broadcast/scheduleDraft.ts';
import { spinPreview } from '../src/components/broadcast/broadcastDraft.ts';

test('emoji insertion preserves the text before and after the selection', () => {
  assert.deepEqual(insertAtSelection('Halo teman!', '🙌🏽', { start: 5, end: 10 }), { value: 'Halo 🙌🏽!', cursor: 9 });
  assert.deepEqual(insertAtSelection('A😊B', '🚀', { start: 3, end: 3 }), { value: 'A😊🚀B', cursor: 5 });
});
test('spin builder trims and deduplicates without losing a pending choice or personalisation', () => {
  assert.deepEqual(buildSpinText([' Halo ', 'Hai', 'Halo', '']), { text: '{Halo|Hai}' });
  assert(buildSpinText(['Halo', ' Halo ']).error);
  assert(buildSpinText(['Halo|Hai', 'Pagi']).error);
  const built = buildSpinText(['Halo {nama}', 'Hai 👋']);
  assert.equal(built.text, '{Halo {nama}|Hai 👋}');
  assert(['Halo {nama}', 'Hai 👋'].includes(spinPreview(built.text)));
});
test('spin group editing replaces the existing group and keeps surrounding content', () => {
  const draft = 'Info: {Halo {nama}|Hai} 👋';
  const group = spinTextAtSelection(draft, { start: 14, end: 14 });
  assert.deepEqual(group.choices, ['Halo {nama}', 'Hai']);
  assert.equal(group.editing, true);
  assert.equal(insertAtSelection(draft, '{Pagi|Malam}', group.selection).value, 'Info: {Pagi|Malam} 👋');
  assert.equal(spinTextAtSelection('Halo dunia', { start: 0, end: 4 }).choices[0], 'Halo');
});
test('scheduling near midnight moves both the date and time forward', () => {
  const now = new Date(2026, 9, 9, 23, 55);
  assert.deepEqual(suggestedSchedule('2026-10-09', now), { date: '2026-10-10', time: '00:05' });
  assert.deepEqual(suggestedSchedule('2026-10-15', now), { date: '2026-10-15', time: '09:00' });
});
test('schedule input rejects missing, overflow and past dates and preserves the local timezone', () => {
  const now = new Date(2026, 9, 9, 12).getTime();
  for (const [date, time] of [['','10:00'], ['2026-10-10',''], ['2027-02-30','10:00'], ['2026-10-10','25:00'], ['2026-10-09','11:00']]) assert(scheduleTimestamp(date, time, now).error);
  assert.equal(scheduleTimestamp('2026-10-10', '09:30', now).iso, new Date(2026, 9, 10, 9, 30).toISOString());
});
