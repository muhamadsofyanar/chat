// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { isValidPhone, normalizePhone } from './phone.ts';
import Papa from 'papaparse';
import { customRecipientColumns, nameColumnIndex, phoneColumnIndex } from './recipientColumns.ts';
import { recipientVariableKeys } from './messageVariables.ts';

export type Recipient = { number: string; name: string; variables?: Record<string, string> };

export function serializeRecipients(recipients: Recipient[]): string {
  const keys = recipientVariableKeys(recipients);
  if (keys.length) return Papa.unparse({ fields: ['nomor', 'nama', ...keys], data: recipients.map(r => [r.number, r.name, ...keys.map(key => r.variables?.[key] || '')]) }, { newline: '\n' });
  return recipients.map(({ number, name }) => name ? `${number},${/[",\n\r]/.test(name) ? `"${name.replace(/"/g, '""')}"` : name}` : number).join('\n');
}

// Selecting a WhatsApp source refreshes those recipients' names, including
// clearing an old profile name when the number is not in the address book.
export function mergeWhatsAppRecipients(existing: string, contacts: Recipient[]) {
  const map = new Map(analyzeRecipients(existing).recipients.map(recipient => [recipient.number, recipient]));
  for (const contact of contacts) {
    const number = normalizePhone(contact.number);
    if (!isValidPhone(number)) continue;
    map.set(number, { ...map.get(number), number, name: (contact.name || '').replace(/\s+/g, ' ').trim() });
  }
  return serializeRecipients([...map.values()]);
}

// The editor, review and payload must agree on normalization and deduplication.
export function analyzeRecipients(text: string) {
  const unique = new Map<string, Recipient>();
  let invalid = 0, duplicate = 0;
  const csv = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' });
  const headers = csv.data[0] || [];
  const phone = phoneColumnIndex(headers), name = nameColumnIndex(headers);
  if (phone >= 0) {
    const custom = customRecipientColumns(headers, phone, name);
    const error = custom.error || (csv.errors.some(e => e.code !== 'UndetectableDelimiter') ? 'Format CSV tidak valid. Periksa tanda kutip dan pemisah kolom.' : '');
    if (error) return { recipients: [], invalid: 1, duplicate: 0, error };
    for (const cells of csv.data.slice(1)) {
      const number = normalizePhone(cells[phone] || '');
      if (!isValidPhone(number) || cells.length > headers.length) { invalid++; continue; }
      const recipient: Recipient = { number, name: name < 0 ? '' : (cells[name] || '').replace(/\s+/g, ' ').trim(),
        ...(custom.columns.length ? { variables: Object.fromEntries(custom.columns.map(({ column, key }) => [key, cells[column] || ''])) } : {}) };
      if (unique.has(number)) { duplicate++; continue; }
      unique.set(number, recipient);
    }
    return { recipients: [...unique.values()], invalid, duplicate };
  }
  for (const line of text.split('\n').map(value => value.trim()).filter(Boolean)) {
    const recipient = parseRecipientLine(line);
    if (!recipient.number) { invalid++; continue; }
    const prior = unique.get(recipient.number);
    if (prior) { duplicate++; if (!prior.name && recipient.name) unique.set(recipient.number, recipient); }
    else unique.set(recipient.number, recipient);
  }
  return { recipients: [...unique.values()], invalid, duplicate };
}

// Shared by recipient previews and submission, including formatted international
// numbers. Extract names here; the phone normalizer itself rejects arbitrary text.
export function parseRecipientLine(line: string): Recipient {
  // Preserve names from CSV imports, including commas and escaped quotes.
  const delimited = line.match(/^([+\d\s().-]+)[,;\t|](.*)$/);
  if (delimited) {
    const number = normalizePhone(delimited[1]);
    if (isValidPhone(number)) {
      let name = delimited[2].trim();
      if (name.startsWith('"') && name.endsWith('"')) name = name.slice(1, -1).replace(/""/g, '"');
      return { number, name: name.replace(/\s+/g, ' ').trim() };
    }
  }
  const phoneMatch = line.match(/(?:\+?\d[\d \t().-]{5,}\d)/);
  if (phoneMatch?.index !== undefined) {
    const number = normalizePhone(phoneMatch[0]);
    const name = `${line.slice(0, phoneMatch.index)} ${line.slice(phoneMatch.index + phoneMatch[0].length)}`
      .replace(/[\t,;|]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (isValidPhone(number)) return { number, name };
  }
  return { number: '', name: '' };
}
