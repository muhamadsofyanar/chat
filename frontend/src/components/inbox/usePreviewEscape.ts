// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect } from 'react';

// At a paging/zoom limit the focused button becomes disabled. Chromium can
// then dispatch Escape to <body> instead of the active MUI dialog.
export function usePreviewEscape(onClose: () => void, busy = false) {
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (busy || event.key !== 'Escape' || event.defaultPrevented || event.isComposing ||
          event.target !== document.body || document.querySelectorAll('.MuiModal-root').length !== 1) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [busy, onClose]);
}
