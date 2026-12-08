// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { normalizePhone, isValidPhone } from '../../services/phone.ts';

export function readInboxLink(search: string): { agentId: number; value: string; n: number } | null {
  const params = new URLSearchParams(search);
  const agentId = Number(params.get('agent'));
  const value = normalizePhone(params.get('sender') || '');
  if (params.get('tab') !== 'inbox' || !Number.isSafeInteger(agentId) || agentId <= 0 || !isValidPhone(value)) return null;
  return { agentId, value, n: -1 };
}

// Preserve only the supported local Inbox destination across login. Never trust
// a free-form return URL or allow an external redirect.
export function inboxLoginDestination(search: string): string {
  const link = readInboxLink(search);
  if (!link) return '/app';
  const params = new URLSearchParams({ tab: 'inbox', agent: String(link.agentId), sender: link.value });
  return `/app?${params}`;
}
