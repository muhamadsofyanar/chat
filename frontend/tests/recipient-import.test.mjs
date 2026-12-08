// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import { appendImportedRecipients, guessRecipientMapping, inspectRecipientRows, readRecipientFile } from '../src/services/recipientImport.ts';
import { parseRecipientLine } from '../src/services/recipients.ts';

test('CSV preserves quoted names, international numbers, BOM and source row numbers', async () => {
  const file = new File(['\uFEFFnama;nomor\r\n"Rina, \'Marketing\'";081234567890\r\n\r\n"Alex\nSales";+65 8123 4567\r\nDuplikat;6281234567890\r\nSalah;12\r\n'], 'recipients.csv');
  const [sheet] = await readRecipientFile(file);
  const rows = inspectRecipientRows(sheet, guessRecipientMapping(sheet.rows), '');
  assert.deepEqual(rows.map(row => [row.row, row.name, row.number, row.status]), [
    [2, "Rina, 'Marketing'", '6281234567890', 'valid'], [4, 'Alex Sales', '6581234567', 'valid'],
    [5, 'Duplikat', '6281234567890', 'duplicate'], [6, 'Salah', '', 'invalid'],
  ]);
  const result = appendImportedRecipients('', rows.filter(row => row.status === 'valid'));
  assert.deepEqual(result.split('\n').map(parseRecipientLine), [{ number: '6281234567890', name: "Rina, 'Marketing'" }, { number: '6581234567', name: 'Alex Sales' }]);
});

test('UTF-16 Excel CSV with explicit delimiter and numeric-looking names remains text', async () => {
  const file = new File([Buffer.from('\uFEFFsep=;\r\nnomor;nama\r\n00819012345678;00123\r\n', 'utf16le')], 'excel.csv');
  const [sheet] = await readRecipientFile(file);
  const result = inspectRecipientRows(sheet, guessRecipientMapping(sheet.rows), '');
  assert.equal(result[0].number, '819012345678');
  assert.equal(result[0].name, '00123');
});

test('Excel precision, date coercion, blank rows and ambiguous leading zeros are explicit', () => {
  const sheet = { name: 'Data', rows: [['nomor', 'nama'], [81234567890, 'Lokal'], ['+81 90 1234 5678', 'Yuki'], [9007199254740992, 'Presisi'], [new Date(), 'Tanggal'], ['6.281E+11', 'Ilmiah'], [null, null]] };
  const mapping = guessRecipientMapping(sheet.rows);
  const result = inspectRecipientRows(sheet, mapping, '');
  assert.deepEqual(result.map(row => row.status), ['invalid', 'valid', 'invalid', 'invalid', 'invalid']);
  const local = inspectRecipientRows(sheet, { ...mapping, localEight: true }, '');
  assert.equal(local[0].number, '6281234567890');
  assert.equal(local[1].number, '819012345678', 'explicit international prefix is never rewritten');
});

test('duplicates retain existing names and names with commas/quotes round-trip to submission', () => {
  const existing = '081234567890,Awal\nbaris lama belum valid';
  const sheet = { name: 'Data', rows: [['number', 'name'], ['6281234567890', 'Lain'], ['+65 8123 4567', 'Alex, "Sales"'], ['6581234567', 'Alex']] };
  const rows = inspectRecipientRows(sheet, guessRecipientMapping(sheet.rows), existing);
  assert.deepEqual(rows.map(row => row.status), ['duplicate', 'valid', 'duplicate']);
  assert.match(rows[0].reason, /nama berbeda/);
  const result = appendImportedRecipients(existing, rows.filter(row => row.status === 'valid'));
  assert(result.startsWith(existing), 'existing draft is preserved');
  assert.deepEqual(parseRecipientLine(result.split('\n').at(-1)), { number: '6581234567', name: 'Alex, "Sales"' });
  assert.equal(appendImportedRecipients(result, rows), result, 'applying the same file is idempotent');
});

test('single-column files without headers work; overlapping mapping is rejected', async () => {
  const [sheet] = await readRecipientFile(new File(['081234567890\n+65 8123 4567'], 'one.csv'));
  const mapping = guessRecipientMapping(sheet.rows);
  assert.equal(mapping.header, false);
  assert.equal(inspectRecipientRows(sheet, mapping, '').length, 2);
  assert(inspectRecipientRows(sheet, { ...mapping, nameColumn: 0 }, '').every(row => row.status === 'invalid'));
});

test('invalid extensions, empty/oversized/corrupted CSV and too many rows fail before applying', async () => {
  for (const file of [new File(['x'], 'data.xls'), new File([], 'empty.csv'), new File(['\"unclosed,08123456789'], 'bad.csv'), new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.csv'), new File(['number\n' + '081234567890\n'.repeat(10001)], 'rows.csv')]) {
    await assert.rejects(() => readRecipientFile(file));
  }
});
