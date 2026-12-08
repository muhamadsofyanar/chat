// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import readExcelFile from 'read-excel-file/node';
import { analyzeRecipients, serializeRecipients, mergeWhatsAppRecipients } from '../src/services/recipients.ts';
import { appendImportedRecipients, guessRecipientMapping, inspectRecipientRows, readRecipientFile } from '../src/services/recipientImport.ts';
import { messageVariableError, previewRecipientMessage } from '../src/services/messageVariables.ts';
import { spinPreview } from '../src/services/spinText.ts';

for (const custom of [false, true]) test(`downloadable ${custom ? 'custom-variable' : 'basic'} CSV and Excel examples import identically`, async () => {
  const filename = `contoh-penerima${custom ? '-variabel' : ''}`;
  const csv = await readFile(new URL(`../public/assets/examples/${filename}.csv`, import.meta.url));
  const [csvSheet] = await readRecipientFile(new File([csv], `${filename}.csv`));
  const [excelSheet] = await readExcelFile(await readFile(new URL(`../public/assets/examples/${filename}.xlsx`, import.meta.url)));
  assert.equal(excelSheet.data[1][0], '08111111111', 'Excel must preserve the leading zero as text');
  assert.deepEqual(excelSheet.data, csvSheet.rows.filter(row => row.some(Boolean)));
  const imported = [csvSheet, { name: excelSheet.sheet, rows: excelSheet.data }].map(sheet => inspectRecipientRows(sheet, guessRecipientMapping(sheet.rows, custom), ''));
  assert.deepEqual(imported[0], imported[1]);
  assert(imported[0].every(row => row.status === 'valid'));
  const recipients = analyzeRecipients(appendImportedRecipients('', imported[0])).recipients;
  assert.equal(recipients.length, 2);
  if (custom) {
    const message = 'Halo {nama}, paket Anda {paket}. Tagihan {tagihan}, berangkat {tanggal_berangkat}.';
    assert.equal(messageVariableError(message, recipients), '');
    assert.equal(previewRecipientMessage(message, recipients[0]), 'Halo Aisyah, paket Anda Umroh Reguler. Tagihan Rp5.000.000, berangkat 10 November 2026.');
    assert.equal(previewRecipientMessage(message, recipients[1]), 'Halo Nadia, paket Anda Umroh Nyaman. Tagihan Rp7.000.000, berangkat 20 November 2026.');
  } else assert(recipients.every(recipient => !recipient.variables));
});

test('CSV headers, quotes, commas and multiline custom data survive import, formatting and submission', async () => {
  const [sheet] = await readRecipientFile(new File(['nomor,nama,paket,tagihan,jatuh tempo\n08111111111,Aisyah,"Reguler, Double","Rp5.000.000",10 November\n08122222222,Nadia,"Nyaman\nPrivate",Rp7000000,20 November'], 'custom.csv'));
  const rows = inspectRecipientRows(sheet, guessRecipientMapping(sheet.rows, true), '');
  assert(rows.every(row => row.status === 'valid'));
  const parsed = analyzeRecipients(appendImportedRecipients('', rows));
  assert.equal(parsed.invalid, 0);
  assert.equal(parsed.recipients[0].variables.paket, 'Reguler, Double');
  assert.equal(parsed.recipients[1].variables.paket, 'Nyaman\nPrivate');
  assert.equal(parsed.recipients[0].variables.jatuh_tempo, '10 November');
  assert.deepEqual(analyzeRecipients(serializeRecipients(parsed.recipients)), parsed);
  const message = 'Halo {nama}, {paket}: {tagihan}, {jatuh_tempo}, {nomor}.';
  assert.equal(messageVariableError(message, parsed.recipients), '');
  assert.equal(previewRecipientMessage(message, parsed.recipients[0]), 'Halo Aisyah, Reguler, Double: Rp5.000.000, 10 November, 628111111111.');
  assert.match(previewRecipientMessage(message, parsed.recipients[1]), /^Halo Nadia, Nyaman\nPrivate: Rp7000000/);
});

test('tab-delimited manual input works and WhatsApp name refresh preserves custom fields', () => {
  const text = 'nomor\tnama\tpaket\n08111111111\tAisyah\tReguler\n08122222222\tNadia\tNyaman';
  const recipients = analyzeRecipients(text).recipients;
  assert.equal(recipients.length, 2);
  const merged = analyzeRecipients(mergeWhatsAppRecipients(text, [{ number: '628111111111', name: 'Aisyah Baru' }])).recipients;
  assert.equal(merged[0].name, 'Aisyah Baru');
  assert.equal(merged[0].variables.paket, 'Reguler');
  assert.equal(merged[1].variables.paket, 'Nyaman');
});

test('missing values in any spin branch block sending; injected syntax in values remains literal', () => {
  const recipients = [{ number: '628111111111', name: '', variables: { paket: '{nama} / {A|B} / $1' } }];
  assert.match(messageVariableError('{Halo|Tagihan {tagihan}}', recipients), /\{tagihan\}/);
  assert.equal(previewRecipientMessage(spinPreview('{Halo|Hai} {nama}: {paket}'), recipients[0]).split(': ')[1], '{nama} / {A|B} / $1');
  assert.match(messageVariableError('Halo', [{ ...recipients[0], variables: { catatan: 'x'.repeat(2001) } }]), /2.000/);
});

test('colliding or invalid headers fail clearly, duplicates retain the first recipient data', () => {
  assert.match(analyzeRecipients('nomor,nama,jatuh tempo,jatuh_tempo\n08111111111,Aisyah,a,b').error, /yang sama/);
  assert.match(analyzeRecipients('nomor,nama,123\n08111111111,Aisyah,a').error, /tidak valid/);
  const result = analyzeRecipients('nomor,nama,paket\n08111111111,Aisyah,Reguler\n628111111111,Duplikat,Nyaman');
  assert.equal(result.duplicate, 1); assert.equal(result.recipients[0].variables.paket, 'Reguler');
  assert.throws(() => appendImportedRecipients('baris salah', result.recipients), /Perbaiki/);
});
