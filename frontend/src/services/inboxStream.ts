// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import type { InboxRealtimeEvent } from '../types';

type Listener = { event: (event: InboxRealtimeEvent) => void; health: (healthy: boolean) => void };
const listeners = new Map<number, Set<Listener>>();
let controller: AbortController | undefined;
let restartTimer: ReturnType<typeof setTimeout> | undefined;
let connected = false;
let lastPacketAt = 0;
let lastRevision = 0;
let currentToken = '';

export function inboxStreamHealthy() {
  return connected && Date.now() - lastPacketAt < 45_000;
}

function setHealthy(value: boolean) {
  if (connected === value) return;
  connected = value;
  for (const group of listeners.values()) for (const listener of group) listener.health(value);
}

function dispatch(event: InboxRealtimeEvent) {
  if (event.agent_id) {
    for (const listener of listeners.get(event.agent_id) || []) listener.event(event);
  } else {
    for (const [id, group] of listeners) for (const listener of group) listener.event({ ...event, agent_id: id });
  }
}

function scheduleRestart() {
  clearTimeout(restartTimer);
  controller?.abort();
  setHealthy(false);
  // React mounts all account subscriptions in the same turn. Coalesce them.
  restartTimer = setTimeout(() => {
    if (!listeners.size) { lastRevision = 0; return; }
    controller = new AbortController();
    void consume(controller);
  }, 80);
}

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const finish = () => { clearTimeout(timer); signal.removeEventListener('abort', finish); resolve(); };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
    if (signal.aborted) finish();
  });
}

async function consume(owner: AbortController) {
  const token = localStorage.getItem('token') || '';
  if (!token) return;
  if (token !== currentToken) { currentToken = token; lastRevision = 0; }
  const agentIDs = [...listeners.keys()].sort((a, b) => a - b).join(',');
  let retry = 1_000;
  while (!owner.signal.aborted) {
    const attempt = new AbortController();
    const abort = () => attempt.abort();
    owner.signal.addEventListener('abort', abort, { once: true });
    lastPacketAt = Date.now();
    const watchdog = setInterval(() => {
      if (Date.now() - lastPacketAt > 45_000) attempt.abort();
    }, 10_000);
    try {
      const params = new URLSearchParams({ agents: agentIDs });
      if (lastRevision > 0) params.set('since', String(lastRevision));
      const response = await fetch(`/api/inbox/events?${params}`, {
        headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
        cache: 'no-store', signal: attempt.signal,
      });
      if (response.status === 401 || response.status === 403) return;
      if (!response.ok || !response.body) throw new Error('Inbox stream unavailable');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (!attempt.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          lastPacketAt = Date.now();
          buffer += decoder.decode(value, { stream: true });
          buffer = buffer.replace(/\r\n/g, '\n');
          if (buffer.length > 65_536) throw new Error('Invalid inbox stream frame');
          let boundary: number;
          while ((boundary = buffer.indexOf('\n\n')) >= 0) {
            const frame = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            const payload = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
            if (!payload) continue;
            let event: InboxRealtimeEvent;
            try { event = JSON.parse(payload) as InboxRealtimeEvent; } catch { continue; }
            const revision = Number(event.revision) || 0;
            if (event.kind === 'ready') {
              lastRevision = revision;
              retry = 1_000;
              setHealthy(true);
              // Reconnect may follow a server restart or an exhausted replay
              // buffer. Refresh active data without sounding old notifications.
              dispatch({ agent_id: 0, sender: '', kind: 'reset', revision });
              continue;
            }
            if (revision > 0 && revision <= lastRevision) continue;
            if (revision > 0) lastRevision = revision;
            dispatch(event);
          }
        }
      } finally { await reader.cancel().catch(() => {}); }
    } catch {
      // Cursor polling covers proxy failures and a temporarily offline server.
    } finally {
      clearInterval(watchdog);
      owner.signal.removeEventListener('abort', abort);
      attempt.abort();
      if (controller === owner) setHealthy(false);
    }
    if (owner.signal.aborted) break;
    await delay(retry + Math.random() * 500, owner.signal);
    retry = Math.min(retry * 2, 30_000);
  }
}

export function subscribeInboxEvents(agentID: number, event: Listener['event'], health: Listener['health']) {
  let group = listeners.get(agentID);
  const isNew = !group;
  if (!group) { group = new Set(); listeners.set(agentID, group); }
  const listener = { event, health };
  group.add(listener);
  if (isNew) scheduleRestart();
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    group.delete(listener);
    if (!group.size) { listeners.delete(agentID); scheduleRestart(); }
  };
}
