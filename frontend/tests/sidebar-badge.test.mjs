// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTheme, ThemeProvider } from '@mui/material/styles';

// Exercise the real React/MUI output without requiring a browser process.
const sourceRoot = new URL('../src/', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith(sourceRoot)) {
      const url = new URL(specifier, context.parentURL);
      for (const extension of ['.ts', '.tsx']) {
        if (existsSync(fileURLToPath(url) + extension)) return next(url.href + extension, context);
      }
    }
    try { return next(specifier, context); }
    catch (error) {
      // MUI's ESM transition imports use package directories understood by Vite.
      if (error.code === 'ERR_UNSUPPORTED_DIR_IMPORT') return next(pathToFileURL(createRequire(context.parentURL).resolve(specifier)).href, context);
      throw error;
    }
  },
  load(url, context, next) {
    if (url.startsWith(sourceRoot) && url.endsWith('.png')) return { format: 'module', source: 'export default "fixture-logo.png";', shortCircuit: true };
    if (url.startsWith(sourceRoot) && /\.tsx?$/.test(url)) return {
      format: 'module', shortCircuit: true,
      source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      }).outputText,
    };
    return next(url, context);
  },
});
const { default: DashboardSidebar } = await import('../src/components/DashboardSidebar.tsx');
const { default: appTheme } = await import('../src/theme.ts');
const theme = createTheme(appTheme, { components: { MuiUseMediaQuery: { defaultProps: {
  ssrMatchMedia: query => ({ matches: query.includes('min-width: 1024px') }),
} } } });

function renderSidebar(counts, collapsed = true) {
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => String(collapsed) };
  try {
    return renderToStaticMarkup(React.createElement(ThemeProvider, { theme }, React.createElement(DashboardSidebar, {
      groups: [{ section: 'Layanan Pelanggan', items: [
        { id: 'inbox', label: 'Inbox', icon: React.createElement('svg') },
        { id: 'handoff', label: 'Butuh CS', icon: React.createElement('svg') },
        { id: 'follow-up', label: 'Follow-up', icon: React.createElement('svg') },
      ] }],
      activeTab: 'inbox', userName: 'Fixture', isCS: false,
      unreadCount: counts[0], handoffCount: counts[1], reminderCount: counts[2],
      soundEnabled: false, addingAgent: false,
      ...Object.fromEntries(['onNavigate', 'onProfileMenu', 'onProfile', 'onAddAgent', 'onManageAgents', 'onToggleSound', 'onLogout'].map(key => [key, () => {}])),
    })));
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
}

test('collapsed sidebar displays actual unread, handoff and follow-up counts instead of empty dots', () => {
  const html = renderSidebar([3, 12, 150]);
  assert.ok(html.includes('data-collapsed="true"'), 'Must render the compact desktop sidebar');
  const badges = [...html.matchAll(/class="[^\"]*MuiBadge-badge[^\"]*"[^>]*>([^<]*)<\/span>/g)].map(match => match[1]);
  assert.deepEqual(badges, ['3', '12', '99+']);
});

test('zero counts stay hidden and expanded counts remain visible', () => {
  const compact = renderSidebar([0, 0, 0]);
  const badges = [...compact.matchAll(/class="([^\"]*MuiBadge-badge[^\"]*)"[^>]*>([^<]*)<\/span>/g)];
  assert.equal(badges.length, 3);
  assert.ok(badges.every(match => match[1].includes('MuiBadge-invisible')));
  const expanded = renderSidebar([3, 12, 150], false).replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');
  for (const count of ['3', '12', '99+']) assert.ok(expanded.includes(`>${count}</span>`));
});
