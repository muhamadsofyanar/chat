// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// All tabs still consume every event and refresh their data. Only the tab
// that claims the event may play audio or create the desktop notification.
const name = 'chatloop.inbox.alerts.v1';
const lifetime = 120_000;
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

async function fingerprint(value: string) {
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(digest, 0, 16), x => x.toString(16).padStart(2, '0')).join('');
  }
  // Non-secure development origins lack SubtleCrypto and Web Locks.
  let a = 2166136261, b = 5381;
  for (let i = 0; i < value.length; i++) {
    a = Math.imul(a ^ value.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ value.charCodeAt(i);
  }
  return (a >>> 0).toString(16) + '-' + (b >>> 0).toString(16);
}

type Claim = { id: string; time: number; ticket: string };
function recent() {
  const raw: Claim[] = JSON.parse(localStorage.getItem(name) || '[]');
  return Array.isArray(raw) ? raw.filter(item => item?.time > Date.now() - lifetime) : [];
}

export async function claimInboxAlert(scope: string, identity: string, signal: AbortSignal) {
  if (!identity) return !signal.aborted;
  try {
    const id = await fingerprint(JSON.stringify([scope, identity]));
    if (document.hidden || !document.hasFocus()) await wait(120);
    if (signal.aborted) return false;
    const ticket = Math.random().toString(36).slice(2);
    const claim = () => {
      const rows = recent();
      if (signal.aborted || rows.some(item => item.id === id)) return false;
      rows.push({ id, time: Date.now(), ticket });
      localStorage.setItem(name, JSON.stringify(rows.slice(-512)));
      return true;
    };
    if (navigator.locks?.request) return await navigator.locks.request(name, claim);
    if (!claim()) return false;
    // On old browsers check that a competing tab has not replaced our claim.
    await wait(50);
    return !signal.aborted && recent().some(item => item.id === id && item.ticket === ticket);
  } catch {
    // Storage blocked: the existing in-memory per-tab filter is still active.
    return !signal.aborted;
  }
}
