// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

interface ReferenceFrameOptions {
  id: string;
  scriptUrl: string;
  parentOrigin: string;
  document: unknown;
  mode: 'light' | 'dark';
  colors: { background: string; surface: string; text: string; muted: string; accent: string; border: string };
}

const json = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

// The frame receives public documentation only, never the dashboard token or a
// generated API key. Its load signal also covers a 200 response containing HTML.
export function buildReferenceFrame({ id, scriptUrl, parentOrigin, document, mode, colors }: ReferenceFrameOptions) {
  const configuration = json({
    content: document, layout: 'modern', theme: 'none', forceDarkModeState: mode,
    hideDarkModeToggle: true, withDefaultFonts: false, persistAuth: false,
    telemetry: false, proxyUrl: '', showDeveloperTools: 'never', showToolbar: 'never',
    hideClientButton: true, hideModels: true, documentDownloadType: 'none',
    defaultHttpClient: { targetKey: 'shell', clientKey: 'curl' },
    authentication: { preferredSecurityScheme: 'bearerAuth' },
  });
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    :root, .light-mode, .dark-mode {
      color-scheme: ${mode};
      --scalar-font: Inter, Roboto, system-ui, sans-serif;
      --scalar-font-code: ui-monospace, SFMono-Regular, Menlo, monospace;
      --scalar-color-1: ${colors.text}; --scalar-color-2: ${colors.muted}; --scalar-color-3: ${colors.muted};
      --scalar-color-accent: ${colors.accent}; --scalar-background-1: ${colors.background};
      --scalar-background-2: ${colors.surface}; --scalar-background-3: ${colors.surface};
      --scalar-border-color: ${colors.border}; --scalar-sidebar-background-1: ${colors.surface};
      --scalar-sidebar-color-1: ${colors.muted}; --scalar-sidebar-color-active: ${colors.accent};
      --scalar-sidebar-width: 220px; --scalar-radius: 4px; --scalar-radius-lg: 6px; --scalar-radius-xl: 6px;
    }
    body { margin: 0; background: ${colors.background}; color: ${colors.text}; font-family: var(--scalar-font); }
    #loading { padding: 32px; color: ${colors.muted}; font-size: 14px; }
    a[href="https://www.scalar.com"], a[href="https://scalar.com"] { display: none !important; }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
  </style></head><body><div id="loading" role="status">Memuat dokumentasi API…</div><div id="reference"></div>
  <script>
  (() => {
    let finished = false;
    let observer;
    const finish = status => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      if (observer) observer.disconnect();
      const loading = document.getElementById('loading');
      if (status === 'ready') loading.remove();
      else loading.textContent = 'Dokumentasi interaktif belum bisa dimuat.';
      window.parent.postMessage({ type: 'chatloop-api-reference', id: ${json(id)}, status }, ${json(parentOrigin)});
    };
    const timeout = setTimeout(() => finish('failed'), 12000);
    const script = document.createElement('script');
    script.src = ${json(scriptUrl)};
    script.onerror = () => finish('failed');
    script.onload = () => {
      if (!window.Scalar || typeof window.Scalar.createApiReference !== 'function') return finish('failed');
      try {
        const target = document.getElementById('reference');
        const check = () => { if (target.textContent.trim().length > 50) finish('ready'); };
        observer = new MutationObserver(check);
        observer.observe(target, { childList: true, subtree: true, characterData: true });
        const result = window.Scalar.createApiReference('#reference', ${configuration});
        if (result && typeof result.catch === 'function') result.catch(() => finish('failed'));
        check();
      } catch { finish('failed'); }
    };
    document.head.appendChild(script);
  })();
  </script></body></html>`;
}
