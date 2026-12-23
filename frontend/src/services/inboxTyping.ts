// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { InboxRealtimeEvent } from '../types';

function chatKey(value?: string) {
  const raw = (value || '').trim();
  if (raw.endsWith('@g.us')) return raw;
  if (raw.includes('@') && !/@(?:s\.whatsapp\.net|c\.us)$/.test(raw)) return '';
  return raw.split('@', 1)[0].split(':', 1)[0].replace(/\D/g, '');
}

type Activity = { label: string; revision: number; timer: ReturnType<typeof setTimeout> };

// One store per linked account. An activity update should only render the
// matching contact row and, if open, its thread. Never persist these signals.
export function createInboxTyping(agentId: number, account: string) {
  const chats = new Map<string, Map<string, Activity>>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());
  function clear() {
    for (const members of chats.values()) for (const active of members.values()) clearTimeout(active.timer);
    chats.clear();
  }
  function apply(event: InboxRealtimeEvent) {
    if (event.agent_id && event.agent_id !== agentId) return;
    if (event.kind === 'typing_snapshot' || event.kind === 'reset') {
      clear();
      for (const entry of event.typing || []) {
        if (entry.kind === 'typing' && entry.active && (!entry.agent_id || entry.agent_id === agentId)) update(entry, false);
      }
      notify();
    } else if (event.kind === 'typing' || event.kind === 'incoming') {
      update(event);
    }
  }
  function update(event: InboxRealtimeEvent, emit = true) {
    const key = chatKey(event.sender || event.number || event.chat);
    if (!key) return;
    const group = key.endsWith('@g.us');
    const actor = group ? event.actor || event.member || '' : '';
    const active = event.kind === 'typing' && event.active && (event.remaining_ms == null || event.remaining_ms > 0);
    const members = chats.get(key) || new Map<string, Activity>();
    const previous = members.get(actor);
    // Replayed messages pre-dating a live snapshot cannot end newer activity.
    if (event.revision && previous && event.revision <= previous.revision) return;
    if (previous) {
      clearTimeout(previous.timer);
      members.delete(actor);
    }
    if (!active) {
      if (!previous) return;
    } else {
      const ttl = event.recording ? 18_000 : 8_000;
      const label = [group && event.member, event.recording ? 'sedang merekam audio…' : 'mengetik…'].filter(Boolean).join(' ');
      const timer = setTimeout(() => {
        if (members.get(actor)?.timer !== timer) return;
        members.delete(actor);
        if (!members.size) chats.delete(key);
        notify();
      }, Math.min(ttl, event.remaining_ms ?? ttl));
      members.set(actor, { label, timer, revision: event.revision || 0 });
    }
    if (members.size) chats.set(key, members);
    else chats.delete(key);
    if (emit) notify();
  }
  return {
    account, apply, clear,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    label(sender: string) {
      const members = chats.get(chatKey(sender));
      let latest = '';
      if (members) for (const member of members.values()) latest = member.label;
      return latest;
    },
  };
}
export type InboxTyping = ReturnType<typeof createInboxTyping>;
