// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { ChatMsg } from '../../types';

export const searchKinds = ['Semua', 'Media', 'Tautan', 'Dokumen', 'Berbintang'] as const;
export type SearchKind = typeof searchKinds[number];
const mediaLabels: Record<string, string> = {
  image: 'Foto', video: 'Video', audio: 'Audio', sticker: 'Stiker', document: 'Dokumen', contact: 'Kontak', call: 'Panggilan',
};

export function starKey(message: ChatMsg, outgoing: boolean) {
  return JSON.stringify([message.sender, message.wa_msg_id || message.id, outgoing]);
}

// A legacy row may hold both an inbound stanza and a separate AI reply.
// The WhatsApp ID belongs to only one of those two bubbles.
export function whatsappStars(messages: ChatMsg[], local: ReadonlySet<string>, shared: boolean) {
  const stars = new Set(local);
  const ids = new Map<string, string>();
  if (shared) {
    for (const m of messages) {
      if (!m.wa_msg_id || m.revoked || ['view_once', 'system', 'call'].includes(m.media_type) ||
          ['failed_send', 'pending_retry', 'pending', 'sending'].includes(m.delivery_status || '')) continue;
      const outgoing = !m.message?.trim() && Boolean(m.reply?.trim() || m.from_human);
      const key = starKey(m, outgoing);
      ids.set(key, m.wa_msg_id);
      if (m.starred === true) stars.add(key);
      if (m.starred === false) stars.delete(key);
    }
  }
  return { stars, ids };
}

// Only index visible content. A row can contain both the customer's text and
// a reply. Do not leak withdrawn messages or private model analysis in search.
export function searchMessages(messages: ChatMsg[], kind: SearchKind, query: string, stars: ReadonlySet<string>) {
  const term = query.trim().toLowerCase();
  const matches: { id: number; date: string; snippet: string; outgoing: boolean }[] = [];
  if (kind === 'Semua' && !term) return matches;
  for (let index = messages.length - 1; index >= 0; index--) {
    const m = messages[index];
    if (m.revoked || ['view_once', 'system', 'deleted_for_me'].includes(m.media_type)) continue;
    if (kind === 'Media' && !['image', 'video', 'audio', 'sticker'].includes(m.media_type)) continue;
    if (kind === 'Dokumen' && m.media_type !== 'document') continue;
    const attachment = [mediaLabels[m.media_type], m.file_name].filter(Boolean).join(' · ');
    const outgoing = !m.message?.trim() && Boolean(m.reply?.trim() || m.from_human);
    const sides = [
      { outgoing: false, text: [m.message, !outgoing ? attachment : ''] },
      { outgoing: true, text: [m.reply, outgoing ? attachment : ''] },
    ];
    for (const side of sides) {
      if ((kind === 'Media' || kind === 'Dokumen') && side.outgoing !== outgoing) continue;
      if (kind === 'Berbintang' && !stars.has(starKey(m, side.outgoing))) continue;
      const value = side.text.filter(Boolean).join(' · ').trim();
      if (!value || (kind === 'Tautan' && !/https?:\/\/\S+/i.test(value))) continue;
      const at = value.toLowerCase().indexOf(term);
      if (at < 0) continue;
      const start = Math.max(0, at - 34);
      matches.push({ id: m.id, date: m.created_at, outgoing: side.outgoing,
        snippet: (start ? '…' : '') + value.slice(start, start + 175) });
      // Older records may contain a customer message and a separate reply.
    }
  }
  return matches;
}
