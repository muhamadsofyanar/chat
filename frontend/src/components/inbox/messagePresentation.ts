// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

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

export function deliveryPresentation(status: string, group = false) {
  switch (status.toLowerCase()) {
    case 'read': return { icon: 'double', label: group ? 'Dibaca oleh setidaknya satu anggota grup' : 'Pesan sudah dibaca', read: !group } as const;
    case 'played': return { icon: 'double', label: group ? 'Diputar oleh setidaknya satu anggota grup' : 'Media sudah diputar', read: !group } as const;
    case 'read_inferred': return { icon: 'clock', label: 'Diperkirakan dibaca, tanda baca WhatsApp belum diterima', read: false } as const;
    case 'delivered': return { icon: 'double', label: group ? 'Diterima oleh setidaknya satu anggota grup' : 'Pesan sudah diterima', read: false } as const;
    case 'sent': return { icon: 'single', label: 'Pesan sudah dikirim', read: false } as const;
    case 'failed_send': return { icon: 'error', label: 'Pesan gagal dikirim', read: false } as const;
    case 'uncertain': return { icon: 'clock', label: 'Pengiriman belum dipastikan', read: false } as const;
    case 'pending': case 'sending': case 'pending_retry': return { icon: 'clock', label: 'Pesan menunggu dikirim', read: false } as const;
    default: return { icon: 'clock', label: 'Status pengiriman belum diketahui', read: false } as const;
  }
}

export type TextPart = { kind: 'text'; text: string } | { kind: 'code'; text: string } | { kind: 'link'; text: string } | { kind: 'bold' | 'italic' | 'strike'; children: TextPart[] };

/** Parse a small WhatsApp formatting subset. React renders text; HTML is never interpreted. */
export function whatsappTextParts(text: string, depth = 0): TextPart[] {
  if (depth > 4) return [{ kind: 'text', text }];
  const pattern = /(?<![\p{L}\p{N}_@./-])(?:(?:https?:\/\/|www\.)[^\s<>"`]+|(?:[a-z0-9][a-z0-9-]*\.)+(?:com|id|net|org|co|io|me|ly|be|gl|app|dev|shop|store|online|site|info|my|link|xyz)\b(?![.-][\p{L}\p{N}])(?:[/?#][^\s<>"`]*)?)|```([\s\S]+?)```|`([^`\n]+)`|(?<![\p{L}\p{N}])\*(\S(?:[^\n]*?\S)?)\*(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])_(\S(?:[^\n]*?\S)?)_(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])~(\S(?:[^\n]*?\S)?)~(?![\p{L}\p{N}])/giu;
  const parts: TextPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > cursor) parts.push({ kind: 'text', text: text.slice(cursor, match.index) });
    const raw = match[0];
    if (match.slice(1).every(group => group === undefined)) {
      const url = raw.replace(/[.,;:!?）】」』"')\]}]+$/, '');
      parts.push({ kind: linkHref(url) ? 'link' : 'text', text: url });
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

export function linkHref(raw: string) {
  const href = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw;
  try {
    const parsed = new URL(href);
    if (parsed.username || parsed.password || !parsed.hostname.includes('.') || raw.includes('\\')) return '';
    return href;
  } catch {
    return '';
  }
}

function firstLink(parts: TextPart[]): string {
  for (const part of parts) {
    if (part.kind === 'link' && part.text.length <= 2048) return linkHref(part.text);
    if ('children' in part) {
      const link = firstLink(part.children);
      if (link) return link;
    }
  }
  return '';
}

// Use the same visible links for the clickable text, draft and message card.
export function firstInboxLink(text: string): string {
  return text.includes('.') ? firstLink(whatsappTextParts(text)) : '';
}

export function groupInviteCode(url: string) {
  return /^https:\/\/chat\.whatsapp\.com\/([a-zA-Z0-9_-]{16,64})\/?(?:[?#][^\s]*)?$/i.exec(url)?.[1] || '';
}

export function firstGroupInvite(text: string) {
  if (!/chat\.whatsapp\.com\//i.test(text)) return '';
  const find = (parts: TextPart[]): string => {
    for (const part of parts) {
      const code = part.kind === 'link' ? groupInviteCode(linkHref(part.text)) : 'children' in part ? find(part.children) : '';
      if (code) return code;
    }
    return '';
  };
  return find(whatsappTextParts(text));
}
