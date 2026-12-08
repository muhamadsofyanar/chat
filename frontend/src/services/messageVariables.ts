// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import type { Recipient } from './recipients.ts';

const TOKEN = /\{([a-zA-Z][a-zA-Z0-9_]*)\}/g;
export const variableKey = (value: unknown) => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
export const validVariableKey = (key: string) => /^[a-z][a-z0-9_]{0,63}$/.test(key) && !['constructor', 'prototype'].includes(key);
export const messageVariableNames = (message: string) => [...new Set([...message.matchAll(TOKEN)].map(match => match[1].toLowerCase()))];

export function recipientVariableKeys(recipients: Recipient[]) {
  return [...new Set(recipients.flatMap(recipient => Object.keys(recipient.variables || {})))];
}

function valueFor(key: string, recipient: Recipient) {
  if (key === 'nama') return recipient.name.trim() || 'kak';
  if (key === 'nomor') return recipient.number;
  return Object.hasOwn(recipient.variables || {}, key) ? recipient.variables![key] : '';
}

export function messageVariableError(message: string, recipients: Recipient[]) {
  const keys = messageVariableNames(message);
  for (const [index, recipient] of recipients.entries()) {
    const variables = Object.entries(recipient.variables || {});
    if (variables.length > 50) return `Penerima ke-${index + 1}: maksimal 50 variabel tambahan.`;
    for (const [key, value] of variables) {
      if (!validVariableKey(key) || ['nama', 'nomor'].includes(key)) return `Nama variabel ${key} tidak valid.`;
      if ([...value].length > 2000) return `Penerima ke-${index + 1}: nilai {${key}} melebihi 2.000 karakter.`;
    }
    const missing = keys.filter(key => !valueFor(key, recipient).trim());
    if (missing.length) return `Penerima ke-${index + 1}${recipient.name ? ` (${recipient.name})` : ''}: isi ${missing.map(key => `{${key}}`).join(', ')} pada data penerima.`;
  }
  return '';
}

// One substitution pass: a value containing braces remains literal data.
export function previewRecipientMessage(message: string, recipient?: Recipient) {
  return recipient ? message.replace(TOKEN, (token, key: string) => valueFor(key.toLowerCase(), recipient) || token) : message;
}
