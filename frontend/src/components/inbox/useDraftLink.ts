// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useCallback, useEffect, useRef, useState } from 'react';
import { firstInboxLink } from './messagePresentation';

// Drafts and their dismissed cards share the same lifetime and account scope.
export function useDraftLink(sender: string, initial: string, dismissed: Map<string, string>) {
  const [url, setURL] = useState(() => {
    const link = firstInboxLink(initial);
    return link === dismissed.get(sender) ? '' : link;
  });
  const timer = useRef<number | undefined>(undefined);
  const update = useCallback((value: string) => {
    window.clearTimeout(timer.current);
    if (!value.includes('.')) {
      dismissed.delete(sender);
      setURL('');
      return;
    }
    setURL(previous => previous && value.includes(previous.replace(/^https?:\/\//i, '')) ? previous : '');
    timer.current = window.setTimeout(() => {
      const link = firstInboxLink(value);
      if (link && dismissed.get(sender) === link) {
        setURL('');
      } else {
        dismissed.delete(sender);
        setURL(link);
      }
    }, 350);
  }, [dismissed, sender]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const dismiss = useCallback(() => {
    if (url) dismissed.set(sender, url);
    setURL('');
  }, [dismissed, sender, url]);

  return { url, update, dismiss };
}
