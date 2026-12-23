// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { isValidPhone, normalizePhone } from '../../services/phone.ts';
import type { Contact } from '../../types';

// Keep the canonical number for search, contact lookups and sends.
export function displayNumber(sender: string) {
  const match = /^62(8\d{2})(\d{4})(\d{3,5})$/.exec(sender);
  return match ? `+62 ${match[1]}-${match[2]}-${match[3]}` : `+${sender}`;
}

export function avatarColor(seed: string) {
  const colors = ['#60aefb', '#5cc9c4', '#c2a5fe', '#ecb464', '#f596a4', '#65c7f7', '#81d3a9', '#ed99c2'];
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return colors[h % colors.length];
}

export function contactInitial(...names: Array<string | undefined>) {
  for (const name of names) {
    const letter = name?.match(/\p{L}/u)?.[0];
    if (letter) return Array.from(letter.toLocaleUpperCase('id-ID'))[0];
  }
  return '';
}

export type Address = { number: string; name?: string };
export type Source = 'Semua' | 'WhatsApp' | 'CRM' | 'Inbox';
export type Entry = {
  number: string;
  name: string;
  sources: Source[];
  search: string;
};

const collator = new Intl.Collator('id-ID', { sensitivity: 'base', numeric: true });
const fold = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

// One row per canonical phone. Retain alternate names for search, even when
// the WhatsApp address book supplies a better name than the local directory.
export function buildDirectory(wa: Address[] = [], crm: Address[] = [], inbox: Contact[] = []) {
  const entries = new Map<string, Entry>();
  function add(source: Source, raw: string, ...names: (string | undefined)[]) {
    const number = normalizePhone(raw || '');
    if (!isValidPhone(number)) return;
    let entry = entries.get(number);
    if (!entry) {
      entry = { number, name: '', sources: [], search: '' };
      entries.set(number, entry);
    }
    if (!entry.sources.includes(source)) entry.sources.push(source);
    for (const name of names) {
      const label = name?.trim();
      if (!label || normalizePhone(label) === number) continue;
      entry.name ||= label;
      entry.search += fold(label) + '\n';
    }
  }
  for (const item of wa) add('WhatsApp', item.number, item.name);
  for (const item of crm) add('CRM', item.number, item.name);
  for (const item of inbox) {
    if (!item.is_group && !item.read_only) add('Inbox', item.sender, item.name, item.inbox_name, item.profile_name);
  }
  return Array.from(entries.values()).sort((a, b) =>
    Number(!a.name) - Number(!b.name) || collator.compare(a.name, b.name) || a.number.localeCompare(b.number));
}

// Group participants come exclusively from this account's WhatsApp address book.
export function groupDirectory(wa: Address[] = [], owner = '', members: { id: string; number?: string }[] = []) {
  const excluded = new Set(['16505361212', normalizePhone(owner)]);
  for (const member of members) {
    excluded.add(normalizePhone(member.number || '') || normalizePhone(member.id));
  }
  return buildDirectory(wa).filter(entry => !excluded.has(entry.number));
}

export function searchDirectory(entries: Entry[], search: string, source: Source) {
  const term = fold(search);
  const phone = term && normalizePhone(search);
  if (!term && source === 'Semua') return entries;
  const first: Entry[] = [];
  const rest: Entry[] = [];
  for (const entry of entries) {
    if (source !== 'Semua' && !entry.sources.includes(source)) continue;
    if (!term) rest.push(entry);
    else if (entry.number === phone) first.unshift(entry);
    else if (entry.search.startsWith(term) || (phone && entry.number.startsWith(phone))) first.push(entry);
    else if (entry.search.includes(term) || (phone && entry.number.includes(phone))) rest.push(entry);
  }
  return first.concat(rest);
}
