// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useCallback, useEffect, useState } from 'react';

function readMarks(key: string) {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(raw)) return new Set<string>(raw.filter(item => typeof item === 'string'));
  } catch { /* Private mode or a corrupted value. */ }
  return new Set<string>();
}

// A preference for this operator and linked WhatsApp account on this browser.
// Keep message content, drafts, names and media out of persistent storage.
export function useInboxMarks(scope: string, kind: 'favorites' | 'stars' | 'ignored') {
  const key = 'chatloop.inbox.' + kind + '.v1.' + scope;
  const [marks, setMarks] = useState(() => readMarks(key));
  const toggle = useCallback((id: string) => {
    setMarks(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const setMany = useCallback((ids: readonly string[], marked: boolean) => {
    setMarks(previous => {
      const next = new Set(previous);
      for (const id of ids) {
        if (marked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);
  useEffect(() => {
    try {
      if (marks.size) localStorage.setItem(key, JSON.stringify([...marks]));
      else localStorage.removeItem(key);
    } catch { /* Still available in this session. */ }
  }, [marks, key]);
  return { marks, toggle, setMany };
}
