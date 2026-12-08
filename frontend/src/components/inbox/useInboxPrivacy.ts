// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';

const storageKey = 'chatloop.inbox.privacy.v1';
export const inboxPrivacyOptions = [
  ['photos', 'Foto daftar chat'],
  ['previews', 'Pratinjau pesan'],
  ['contact', 'Info kontak aktif'],
  ['outgoing', 'Pesan keluar'],
  ['incoming', 'Pesan masuk'],
] as const;
export type PrivacyKey = typeof inboxPrivacyOptions[number][0];
export type Privacy = Record<PrivacyKey, boolean>;

function readPrivacy(): Privacy {
  let saved: Partial<Privacy> = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch { /* default visible */ }
  return Object.fromEntries(inboxPrivacyOptions.map(([key]) => [key, saved[key] === true])) as Privacy;
}

export function useInboxPrivacy() {
  const [privacy, setPrivacy] = useState(readPrivacy);
  const toggle = (key: PrivacyKey) => setPrivacy(current => {
    const next = { ...current, [key]: !current[key] };
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* private browser still works this session */ }
    return next;
  });
  // Parent selectors avoid re-rendering every virtualized contact/message on
  // a privacy toggle. Blur has no effect on the server or message processing.
  const styles = Object.fromEntries(inboxPrivacyOptions.map(([key]) => [
    `& [data-inbox-private="${key}"]`,
    { filter: privacy[key] ? 'blur(6px)' : 'none', userSelect: privacy[key] ? 'none' : 'auto' },
  ]));
  return { privacy, toggle, styles };
}
