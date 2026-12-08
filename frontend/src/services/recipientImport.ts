// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { isValidPhone, normalizePhone } from './phone.ts';
import Papa from 'papaparse';
import { analyzeRecipients, parseRecipientLine, serializeRecipients, type Recipient } from './recipients.ts';
import { customRecipientColumns, nameColumnIndex, phoneColumnIndex } from './recipientColumns.ts';

export const RECIPIENT_IMPORT_LIMIT = 10000;
export type ImportSheet = { name: string; rows: unknown[][] };
export type ImportMapping = { phoneColumn: number; nameColumn: number; header: boolean; localEight: boolean; includeVariables?: boolean };
export type ImportRow = Recipient & { row: number; raw: string; status: 'valid' | 'invalid' | 'duplicate'; reason: string };

export function guessRecipientMapping(rows: unknown[][], includeVariables = false): ImportMapping {
  const first = rows[0] || [];
  const phone = phoneColumnIndex(first), name = nameColumnIndex(first);
  return { phoneColumn: phone >= 0 ? phone : 0, nameColumn: name >= 0 ? name : -1, header: phone >= 0 || name >= 0, localEight: false, ...(includeVariables ? { includeVariables: true } : {}) };
}

function cellText(value: unknown): string {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

export function inspectRecipientRows(sheet: ImportSheet, mapping: ImportMapping, existing: string): ImportRow[] {
  const seen = new Map(analyzeRecipients(existing).recipients.map(row => [row.number, row.name]));
  const custom = mapping.includeVariables && mapping.header ? customRecipientColumns(sheet.rows[0] || [], mapping.phoneColumn, mapping.nameColumn) : { columns: [], error: '' };
  let populated = 0;
  return sheet.rows.slice(mapping.header ? 1 : 0).flatMap<ImportRow>((cells, index) => {
    if (cells.every(cell => cell === null || cell === undefined || cell === '')) return [];
    const row = index + (mapping.header ? 2 : 1);
    const cell = cells[mapping.phoneColumn];
    let raw = cellText(cell);
    const name = mapping.nameColumn < 0 ? '' : cellText(cells[mapping.nameColumn]).replace(/\s+/g, ' ');
    let reason = custom.error;
    if (++populated > RECIPIENT_IMPORT_LIMIT) reason = 'Batas 10.000 penerima per impor tercapai.';
    else if (mapping.phoneColumn < 0 || mapping.nameColumn === mapping.phoneColumn) reason = 'Pilih kolom nomor dan nama yang berbeda.';
    else if (cell instanceof Date) reason = 'Nomor terbaca sebagai tanggal. Ubah format kolom Excel menjadi Teks.';
    else if (typeof cell === 'number' && (!Number.isSafeInteger(cell) || cell <= 0)) reason = 'Angka tidak utuh atau kehilangan presisi. Simpan nomor sebagai Teks.';
    else if (/[eE][+-]?\d+$/.test(raw)) reason = 'Notasi ilmiah tidak boleh ditebak. Simpan nomor lengkap sebagai Teks.';
    else if (typeof cell === 'number' && raw.startsWith('8') && !mapping.localEight) reason = 'Nomor 8… mungkin kehilangan 0 awal. Pilih opsi nomor Indonesia atau tulis +kode negara sebagai Teks.';
    if (mapping.localEight && /^8\d+$/.test(raw)) raw = `0${raw}`;
    const number = normalizePhone(raw);
    if (!reason && !isValidPhone(number)) reason = 'Nomor tidak valid; gunakan 08… atau +kode negara dan 7–15 digit.';
    if (!reason && name.length > 200) reason = 'Nama melebihi 200 karakter.';
    const variables = Object.fromEntries(custom.columns.map(({ column, key }) => [key, cellText(cells[column])]));
    if (!reason && Object.values(variables).some(value => [...value].length > 2000)) reason = 'Nilai variabel melebihi 2.000 karakter.';
    if (reason) return [{ row, raw: cellText(cell), number: '', name, status: 'invalid' as const, reason }];
    if (seen.has(number)) return [{ row, raw: cellText(cell), number, name, status: 'duplicate' as const, reason: seen.get(number) && name && seen.get(number) !== name ? 'Nomor sama dengan nama berbeda; nama penerima sebelumnya dipertahankan.' : 'Nomor sudah ada di daftar atau baris sebelumnya.' }];
    seen.set(number, name);
    return [{ row, raw: cellText(cell), number, name, ...(custom.columns.length ? { variables } : {}), status: 'valid' as const, reason: 'Siap ditambahkan' }];
  });
}

export function appendImportedRecipients(existing: string, recipients: Recipient[]): string {
  const parsed = analyzeRecipients(existing);
  if ([...parsed.recipients, ...recipients].some(r => Object.keys(r.variables || {}).length)) {
    if (parsed.invalid) throw new Error('Perbaiki daftar penerima yang sudah ada sebelum menambahkan kolom variabel.');
    const map = new Map(parsed.recipients.map(r => [r.number, r]));
    for (const r of recipients) if (isValidPhone(r.number) && !map.has(r.number)) map.set(r.number, r);
    return serializeRecipients([...map.values()]);
  }
  const seen = new Set(existing.split('\n').map(parseRecipientLine).filter(row => row.number).map(row => row.number));
  const lines = [existing.trim()];
  for (const recipient of recipients) {
    if (!isValidPhone(recipient.number) || seen.has(recipient.number)) continue;
    seen.add(recipient.number);
    const name = recipient.name.replace(/\s+/g, ' ').trim();
    lines.push(name ? `${recipient.number},"${name.replace(/"/g, '""')}"` : recipient.number);
  }
  return lines.filter(Boolean).join('\n');
}

export async function readRecipientFile(file: File): Promise<ImportSheet[]> {
  if (!/\.(csv|xlsx)$/i.test(file.name)) throw new Error('Gunakan file .csv atau .xlsx.');
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error('File harus berisi data dan berukuran maksimal 5 MB.');
  let sheets: ImportSheet[];
  if (/\.csv$/i.test(file.name)) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    let source = new TextDecoder(encoding, { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
    if (source.includes('\0')) throw new Error('Isi file bukan CSV teks yang valid.');
    const separator = source.match(/^sep=([,;\t|])\r?\n/i);
    if (separator) source = source.slice(separator[0].length);
    // Ignore blank rows only for delimiter detection, then retain them so the
    // preview's row numbers still refer to the original file.
    const delimiter = separator?.[1] || Papa.parse(source, { skipEmptyLines: true, preview: 20 }).meta.delimiter;
    const parsed = Papa.parse<string[]>(source, { header: false, dynamicTyping: false, skipEmptyLines: false, delimiter });
    if (parsed.errors.some(error => error.code !== 'UndetectableDelimiter')) throw new Error('Format CSV tidak valid. Periksa tanda kutip dan pemisah kolom.');
    sheets = [{ name: file.name, rows: parsed.data }];
  } else {
    const { default: readExcelFile } = await import('read-excel-file/browser');
    const workbook = await readExcelFile(file);
    sheets = workbook.map(sheet => ({ name: sheet.sheet, rows: sheet.data }));
  }
  sheets = sheets.filter(sheet => sheet.rows.some(row => row.some(value => value !== null && value !== undefined && value !== '')));
  if (!sheets.length) throw new Error('File tidak berisi data penerima.');
  if (sheets.some(sheet => sheet.rows.filter(row => row.some(value => value !== null && value !== undefined && value !== '')).length > RECIPIENT_IMPORT_LIMIT + 1 || sheet.rows.some(row => row.length > 100))) throw new Error(`Maksimal ${RECIPIENT_IMPORT_LIMIT.toLocaleString('id-ID')} baris dan 100 kolom per sheet.`);
  return sheets;
}
