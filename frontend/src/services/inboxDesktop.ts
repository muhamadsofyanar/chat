// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { Agent, InboxRealtimeEvent } from '../types';

export type DesktopMode = 'off' | 'direct' | 'all';
export function notificationScope(operator: string, device: Pick<Agent, 'id' | 'inbox_owner_number' | 'number'>) {
  return JSON.stringify([operator, device.id + '/' + (device.inbox_owner_number || device.number || '')]);
}

const key = (scope: string) => 'chatloop.inbox.desktop.v1.' + scope;
export function desktopMode(scope: string): DesktopMode {
  try {
    const value = localStorage.getItem(key(scope));
    return value === 'direct' || value === 'all' ? value : 'off';
  } catch { return 'off'; }
}

export function desktopPermission(): NotificationPermission | 'unsupported' {
  if (typeof Notification === 'undefined' || !window.isSecureContext || !Notification.requestPermission) return 'unsupported';
  return Notification.permission;
}

const active = new Map<string, Notification>();
const pendingTitle = '● Pesan baru · ChatLoop';
const maxAge = 90_000;
type PendingAlert = {
  scope: string;
  previousTitle: string;
  expires: number;
  show: () => void;
  timer: ReturnType<typeof setTimeout>;
};
let pending: PendingAlert | undefined;

function clearPending() {
  if (!pending) return;
  clearTimeout(pending.timer);
  if (document.title === pendingTitle) document.title = pending.previousTitle;
  pending = undefined;
}

// Browser acknowledgement does not tell us whether the OS showed a banner.
// Keep only the latest event in this tab, with no message text in the title.
function rememberAlert(scope: string, expires: number, show: () => void) {
  clearPending();
  const timer = setTimeout(clearPending, Math.max(0, expires - Date.now()));
  pending = { scope, expires, previousTitle: document.title, show, timer };
  document.title = pendingTitle;
}

export function watchDesktopAlerts() {
  let returning: number | undefined;
  const onFocus = () => {
    window.clearTimeout(returning);
    if (!pending || document.hidden) return;
    // Let a click on the native notification open its chat first.
    returning = window.setTimeout(() => {
      if (!pending || document.hidden || !document.hasFocus()) return;
      const alert = pending;
      closeDesktopAlerts(alert.scope);
      if (alert.expires > Date.now()) alert.show();
    }, 150);
  };
  const onStorage = (event: StorageEvent) => {
    const prefix = key('');
    if (event.key?.startsWith(prefix)) closeDesktopAlerts(event.key.slice(prefix.length));
  };
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onFocus);
  window.addEventListener('storage', onStorage);
  return () => {
    window.clearTimeout(returning);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onFocus);
    window.removeEventListener('storage', onStorage);
    closeDesktopAlerts();
  };
}

export function closeDesktopAlerts(scope?: string) {
  if (!scope || pending?.scope === scope) clearPending();
  for (const [id, notice] of active) {
    if (scope && scope !== id) continue;
    active.delete(id);
    notice.close();
  }
}

export function saveDesktopMode(scope: string, mode: DesktopMode) {
  localStorage.setItem(key(scope), mode);
  closeDesktopAlerts(scope);
}

// Suppress only the conversation actually being read. Never expose content,
// the correspondent's name, or their number on the lock screen.
export type InboxBanner = { title: string; number: string; open: () => void };
export function desktopIncoming(scope: string, event: InboxRealtimeEvent, account: string, open: () => void,
  foreground?: { reading: boolean; show: (notice: InboxBanner) => void }) {
  const mode = desktopMode(scope);
  if (mode === 'off' || event.kind !== 'incoming' || !event.sender || !account ||
      (event.sender.endsWith('@g.us') && mode === 'direct')) return;
  const at = Date.parse(event.created_at || '');
  const now = Date.now();
  const expires = (Number.isFinite(at) ? Math.min(at, now) : now) + maxAge;
  if (expires <= now) return;
  const title = event.sender.endsWith('@g.us') ? 'Pesan grup baru' : 'Pesan baru';
  const number = '•••• ' + account.slice(-4);
  const show = () => {
    if (foreground && !foreground.reading && desktopMode(scope) === mode) {
      foreground.show({ title, number, open: () => { if (desktopMode(scope) === mode) open(); } });
    }
  };
  closeDesktopAlerts(scope);
  if (!document.hidden && document.hasFocus()) {
    show();
    return;
  }
  if (foreground) rememberAlert(scope, expires, show);
  if (desktopPermission() !== 'granted') return;
  try {
    const options = {
      body: 'Buka Inbox nomor ' + number,
      tag: 'chatloop-inbox-' + event.agent_id, silent: true, renotify: true,
    };
    const notice = new Notification(title + ' · ChatLoop', options);
    active.set(scope, notice);
    notice.onclose = () => { if (active.get(scope) === notice) active.delete(scope); };
    notice.onclick = () => {
      if (active.get(scope) !== notice || desktopMode(scope) !== mode) return;
      closeDesktopAlerts(scope);
      window.focus();
      open();
    };
  } catch { /* The in-app fallback still works without native notifications. */ }
}

// Real browser API, invoked only by the test button. This does not change
// saved preferences or close a notification belonging to an actual message.
export function testDesktopNotification(): Promise<'shown' | 'unconfirmed' | 'failed'> {
  if (desktopPermission() !== 'granted') return Promise.resolve('failed');
  return new Promise(resolve => {
    try {
      const notice = new Notification('Uji notifikasi ChatLoop', {
        body: 'Notifikasi desktop tersedia. Tidak ada pesan WhatsApp yang dikirim.',
        tag: 'chatloop-desktop-test', silent: true,
      });
      const timeout = setTimeout(() => resolve('unconfirmed'), 4000);
      notice.onshow = () => { clearTimeout(timeout); resolve('shown'); };
      notice.onerror = () => { clearTimeout(timeout); resolve('failed'); };
      setTimeout(() => notice.close(), 10000);
    } catch { resolve('failed'); }
  });
}
