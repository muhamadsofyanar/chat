// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { MentionDraft } from '../components/inbox/groupMentions';

const prefix = 'chatloop.inbox.tab.v1.';
const maxAge = 24 * 60 * 60 * 1000;
const sessions = new Set<InboxAttempts>();
let generation = 0;
export type RetryPayload = {
  to: string; message?: string; reply_to?: string; mentions?: string[]; disable_link_preview?: boolean;
  contact?: { name: string; number: string };
  file?: { name: string; size: number; type: string }; caption?: string; view_once?: boolean;
  sticker?: boolean; voice_note?: boolean; audio_seconds?: number;
};
export type Attempt = {
  key: string; at: number; payload: RetryPayload; state: 'sending' | 'unknown' | 'failed'; hidden?: boolean;
};
type Draft = { at: number; text: string; mentions?: MentionDraft; omitted?: string };

// Only this browser tab may recover unfinished work. No tokens, file bytes,
// customer history or quoted message bodies go into these records.
export function clearInboxSession() {
  generation++;
  try {
    for (let n = sessionStorage.length - 1; n >= 0; n--) {
      const k = sessionStorage.key(n);
      if (k?.startsWith(prefix)) sessionStorage.removeItem(k);
    }
  } catch { /* storage disabled */ }
}

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(sessionStorage.getItem(key) || 'null') ?? fallback; }
  catch { return fallback; }
}

function token() {
  try { return localStorage.getItem('token'); } catch { return null; }
}

function save(key: string, value: unknown, owner: string | null) {
  if (!owner || token() !== owner) return;
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch { /* In private mode or on quota errors the in-memory copy still works. */ }
}

export class InboxDrafts extends Map<string, string> {
  readonly mentions = new Map<string, MentionDraft>();
  readonly dismissed = new Map<string, string>();
  private readonly key: string;
  private readonly owner = token();
  private readonly session = generation;
  private readonly dates = new Map<string, number>();
  private timer?: ReturnType<typeof setTimeout>;

  constructor(scope: string) {
    super();
    this.key = prefix + 'drafts.' + scope;
    const stored = read<[string, Draft][]>(this.key, []);
    if (!Array.isArray(stored)) return;
    for (const pair of stored) {
      if (!Array.isArray(pair)) continue;
      const [to, entry] = pair;
      if (typeof to !== 'string' || typeof entry?.text !== 'string' || !(entry.at > Date.now() - maxAge)) continue;
      super.set(to, entry.text);
      this.dates.set(to, entry.at);
      if (entry.mentions?.value === entry.text && Array.isArray(entry.mentions.tags)) this.mentions.set(to, entry.mentions);
      if (typeof entry.omitted === 'string') this.dismissed.set(to, entry.omitted);
    }
  }

  override set(to: string, text: string) {
    super.set(to, text);
    this.dates.set(to, Date.now());
    clearTimeout(this.timer);
    this.timer = setTimeout(this.flush, 180);
    return this;
  }

  override delete(to: string) {
    this.dates.delete(to);
    this.mentions.delete(to);
    this.dismissed.delete(to);
    const existed = super.delete(to);
    if (existed) this.flush();
    return existed;
  }

  flush = () => {
    clearTimeout(this.timer);
    const rows = [...this.dates].filter(([, at]) => at > Date.now() - maxAge)
      .sort((a, b) => b[1] - a[1]).slice(0, 60)
      .map(([to, at]) => [to, { at, text: this.get(to), mentions: this.mentions.get(to), omitted: this.dismissed.get(to) }]);
    if (generation !== this.session) return;
    save(this.key, rows.length ? rows : null, this.owner);
  };

  connect() {
    window.addEventListener('pagehide', this.flush);
    return () => {
      window.removeEventListener('pagehide', this.flush);
      this.flush();
    };
  }
}

export class PendingReplyError extends Error {}

// Keep a bounded receipt before starting HTTP. An interrupted request must
// re-use its key even if the page reloads before the server answers.
export class InboxAttempts {
  private readonly key: string;
  private readonly owner = token();
  private readonly session = generation;
  private rows: Attempt[];
  private listeners = new Set<() => void>();

  constructor(scope: string) {
    this.key = prefix + 'attempts.' + scope;
    this.rows = this.recover();
  }

  private recover(): Attempt[] {
    const stored = read<Attempt[]>(this.key, []);
    return Array.isArray(stored) ? stored.filter(row => row?.at > Date.now() - maxAge &&
      typeof row.payload?.to === 'string' && typeof row.key === 'string')
      .map(row => row.state === 'sending' ? { ...row, state: 'unknown' } : row) : [];
  }

  snapshot = () => this.rows;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  connect() {
    sessions.add(this);
    return () => { sessions.delete(this); };
  }

  private latest() {
    if (sessions.has(this)) return this.rows;
    // A request from an unmounted account may finish after switching back.
    // Preserve any newer pending sends from the replacement panel.
    for (const view of sessions) {
      if (view.key === this.key && view.owner === this.owner && view.session === this.session) return view.rows;
    }
    return this.rows;
  }

  private commit(next: Attempt[]) {
    if (generation !== this.session || this.owner !== token()) return;
    this.rows = next.filter(row => row.at > Date.now() - maxAge).slice(-32);
    save(this.key, this.rows.length ? this.rows : null, this.owner);
    this.listeners.forEach(listener => listener());
    // A send may complete after this account was unmounted and reopened.
    for (const view of sessions) {
      if (view === this || view.key !== this.key || view.owner !== this.owner || view.session !== this.session) continue;
      view.rows = this.rows;
      view.listeners.forEach(listener => listener());
    }
  }

  begin(body: object, key: string) {
    const input = body as RetryPayload;
    if (generation !== this.session || token() !== this.owner) throw new Error('Sesi berubah.');
    // Explicitly select fields in stable order for a reload or a retry.
    const { to, message, mentions, contact, disable_link_preview, reply_to, caption,
      view_once, sticker, voice_note, audio_seconds } = input;
    const payload: RetryPayload = { to, message, mentions, disable_link_preview, reply_to,
      caption, view_once, sticker, voice_note, audio_seconds };
    if (contact) payload.contact = { name: contact.name, number: contact.number };
    if (input.file) {
      const { name, size, type } = input.file;
      payload.file = { name, size, type };
    }
    const identity = JSON.stringify(payload);
    const rows = this.latest().filter(row => row.at > Date.now() - maxAge);
    const previous = rows.find(row => JSON.stringify(row.payload) === identity);
    if (!previous && !reply_to && message && rows.some(row => row.state !== 'failed' && !row.hidden &&
        row.payload.to === to && row.payload.reply_to && row.payload.message === message)) {
      throw new PendingReplyError('Balasan ini belum terkonfirmasi. Pilih Periksa status atau Coba lagi pada pesan tertunda.');
    }
    const reuse = previous && previous.state !== 'failed';
    const attempt: Attempt = { key: reuse ? previous.key : key, at: Date.now(), state: 'sending', payload };
    this.commit([...rows.filter(row => row !== previous), attempt]);
    return { key: attempt.key, reuse: !!reuse };
  }

  update(key: string, state: 'failed' | 'unknown' | 'done' | 'dismiss') {
    const rows = this.latest();
    if (!rows.some(row => row.key === key)) return;
    this.commit(rows.flatMap(row => {
      if (row.key !== key) return [row];
      if (state === 'done' || (state === 'dismiss' && row.state === 'failed')) return [];
      if (state === 'dismiss') return [{ ...row, hidden: true }];
      return [{ ...row, state }];
    }));
  }

  forget(to: string) {
    this.commit(this.latest().filter(row => row.payload.to !== to));
  }
}
