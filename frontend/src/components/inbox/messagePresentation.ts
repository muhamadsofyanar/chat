// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

/** Origin is independent of authorship: an AI reply is also an outgoing message.
 * Legacy rows with both message and reply keep their attachment on the inbound side.
 */
export function isOutgoingHistoryMessage(message: { message?: string; reply?: string; from_human?: boolean }) {
  return !message.message?.trim() && Boolean(message.reply?.trim() || message.from_human);
}

/** WhatsApp stanza IDs are opaque; local database IDs must never be sent as quotes. */
/** Emoji reaksi cepat ala WhatsApp (satu pesan, satu reaksi per orang). */
export const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

export function messageActions(message: {
  wa_msg_id?: string; message?: string; reply?: string; from_human?: boolean;
  media_type?: string; revoked?: boolean; delivery_status?: string; sender?: string; participant_jid?: string;
}, side: 'left' | 'right') {
  if (message.media_type === 'call' || message.media_type === 'system') return { canReply: false, canRevoke: false, canReact: false };
  const canonicalOutgoing = isOutgoingHistoryMessage(message);
  const failed = ['failed_send', 'pending_retry', 'uncertain', 'pending', 'sending'].includes(message.delivery_status || '');
  const hasID = Boolean(message.wa_msg_id?.trim()) && !message.revoked && !failed;
  const incomingGroup = side === 'left' && message.sender?.endsWith('@g.us');
  return {
    canReply: hasID && (side === 'left' || canonicalOutgoing) && (!incomingGroup || Boolean(message.participant_jid)),
    canRevoke: hasID && side === 'right' && canonicalOutgoing,
    canReact: hasID,
  };
}

export function deliveryPresentation(status: string) {
  switch (status.toLowerCase()) {
    case 'read': case 'read_inferred': case 'played': return { icon: 'double', label: 'Pesan sudah dibaca', read: true } as const;
    case 'delivered': return { icon: 'double', label: 'Pesan sudah diterima', read: false } as const;
    case 'sent': return { icon: 'single', label: 'Pesan sudah dikirim', read: false } as const;
    case 'failed_send': return { icon: 'error', label: 'Pesan gagal dikirim', read: false } as const;
    case 'uncertain': return { icon: 'clock', label: 'Pengiriman belum dipastikan', read: false } as const;
    default: return { icon: 'clock', label: 'Pesan menunggu dikirim', read: false } as const;
  }
}

export type TextPart = { kind: 'text'; text: string } | { kind: 'code'; text: string } | { kind: 'link'; text: string } | { kind: 'bold' | 'italic' | 'strike'; children: TextPart[] };

/** Parse a small WhatsApp formatting subset. React renders text; HTML is never interpreted. */
export function whatsappTextParts(text: string, depth = 0): TextPart[] {
  if (depth > 4) return [{ kind: 'text', text }];
  const pattern = /https?:\/\/[^\s<>"`]+|```([\s\S]+?)```|`([^`\n]+)`|(?<![\p{L}\p{N}])\*(\S(?:[^\n]*?\S)?)\*(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])_(\S(?:[^\n]*?\S)?)_(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])~(\S(?:[^\n]*?\S)?)~(?![\p{L}\p{N}])/gu;
  const parts: TextPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > cursor) parts.push({ kind: 'text', text: text.slice(cursor, match.index) });
    const raw = match[0];
    if (/^https?:\/\//.test(raw)) {
      const url = raw.replace(/[.,;:!?）】」』"')\]]+$/, '');
      parts.push({ kind: 'link', text: url });
      if (url.length < raw.length) parts.push({ kind: 'text', text: raw.slice(url.length) });
    } else if (match[1] !== undefined || match[2] !== undefined) {
      parts.push({ kind: 'code', text: match[1] ?? match[2] });
    } else {
      const kind = match[3] !== undefined ? 'bold' : match[4] !== undefined ? 'italic' : 'strike';
      parts.push({ kind, children: whatsappTextParts(match[3] ?? match[4] ?? match[5], depth + 1) });
    }
    cursor = match.index + raw.length;
  }
  if (cursor < text.length) parts.push({ kind: 'text', text: text.slice(cursor) });
  return parts;
}
