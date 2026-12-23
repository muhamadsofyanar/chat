// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { Person } from './groupTools';

type Mention = { start: number; end: number; id: string };
export type MentionDraft = { value: string; tags: Mention[] };

export function mentionAt(value: string, cursor: number) {
  const match = /(?:^|[\s([{,;:])@([\p{L}\p{M}\p{N}_.+-]*)$/u.exec(value.slice(0, cursor));
  if (!match) return null;
  const suffix = /^[\p{L}\p{M}\p{N}_+-]*/u.exec(value.slice(cursor))?.[0] || '';
  return { value, start: cursor - match[1].length - 1, end: cursor + suffix.length, query: match[1].toLowerCase() };
}

// Move untouched spans with the text. Editing a name clears its WhatsApp
// target, even if another group member has exactly the same display name.
export function editMentionDraft(draft: MentionDraft | undefined, value: string): MentionDraft | undefined {
  if (!draft || !value) return;
  if (value === draft.value) return draft;
  const old = draft.value;
  let left = 0;
  let right = 0;
  const length = Math.min(value.length, old.length);
  while (left < length && value[left] === old[left]) left++;
  while (right < length - left && value[value.length - 1 - right] === old[old.length - 1 - right]) right++;
  const shift = value.length - old.length;
  const tags: Mention[] = [];
  for (const tag of draft.tags) {
    if (tag.end <= left) tags.push(tag);
    else if (tag.start >= old.length - right) tags.push({ ...tag, start: tag.start + shift, end: tag.end + shift });
  }
  return tags.length ? { value, tags } : undefined;
}

export function mentionName(person: Person) {
  return person.name?.trim().replace(/\s+/g, ' ') || (person.number ? '+' + person.number : 'Anggota');
}

export function insertMention(draft: MentionDraft | undefined, token: NonNullable<ReturnType<typeof mentionAt>>, person: Person) {
  const label = '@' + mentionName(person);
  const value = token.value.slice(0, token.start) + label + ' ' + token.value.slice(token.end);
  const tag = { id: person.id, start: token.start, end: token.start + label.length };
  const tags = [...(editMentionDraft(draft, value)?.tags || []), tag].sort((a, b) => a.start - b.start);
  return { draft: { value, tags }, cursor: tag.end + 1 };
}

export function mentionPayload(value: string, draft?: MentionDraft) {
  if (!draft || draft.value !== value) return { text: value.trim(), mentions: undefined };
  const mentions = new Set<string>();
  let text = '';
  let offset = 0;
  for (const tag of draft.tags) {
    if (tag.start < offset || (tag.start && !/[\s([{,;:]/.test(value[tag.start - 1])) ||
        /^[\p{L}\p{N}_]/u.test(value.slice(tag.end)) || !/^\d+@(?:lid|s\.whatsapp\.net)$/.test(tag.id)) continue;
    text += value.slice(offset, tag.start) + '@' + tag.id.split('@')[0];
    offset = tag.end;
    mentions.add(tag.id);
  }
  return { text: (text + value.slice(offset)).trim(), mentions: mentions.size ? [...mentions] : undefined };
}

// Older sync records contain visible @LID tokens. Only substitute identities
// matched by this account. Leave e-mail addresses and URL paths alone.
export function displayMentions(text: string, names?: Record<string, string>) {
  if (!names) return text;
  return text.replace(/(^|[\s([{,;:])@(\d{1,32})(?![\p{L}\p{N}_])/gu,
    (token, prefix, key) => names[key] ? prefix + '@' + names[key] : token);
}
