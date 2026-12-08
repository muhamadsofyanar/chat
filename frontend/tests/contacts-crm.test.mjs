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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const sourceRoot = new URL('../src/', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith(sourceRoot)) {
      const url = new URL(specifier, context.parentURL);
      for (const ext of ['.ts', '.tsx']) if (existsSync(fileURLToPath(url) + ext)) return next(url.href + ext, context);
    }
    try { return next(specifier, context); }
    catch (error) {
      if (error.code === 'ERR_UNSUPPORTED_DIR_IMPORT') return next(pathToFileURL(createRequire(context.parentURL).resolve(specifier)).href, context);
      throw error;
    }
  },
  load(url, context, next) {
    // Browser logging is irrelevant to SSR; keep real API, hooks and components.
    if (url.endsWith('/services/inboxDebug.ts')) return {
      format: 'module', shortCircuit: true,
      source: 'export const inboxDebugLog = () => {}; export const isInboxDebugActive = () => false;',
    };
    if (url.startsWith(sourceRoot) && /\.tsx?$/.test(url)) return {
      format: 'module', shortCircuit: true,
      source: ts.transpileModule(readFileSync(new URL(url), 'utf8').replaceAll('import.meta.env.DEV', 'false'), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      }).outputText,
    };
    return next(url, context);
  },
});
const { default: ContactsPanel } = await import('../src/components/ContactsPanel.tsx');
const { default: FollowUpTaskDialog } = await import('../src/components/FollowUpTaskDialog.tsx');
const { useCrmContacts } = await import('../src/hooks.ts');
const { default: api } = await import('../src/services/api.ts');
const { default: appTheme } = await import('../src/theme.ts');
const theme = createTheme(appTheme, { components: { MuiDialog: { defaultProps: { disablePortal: true } } } });
const callback = () => {};
const props = { agentId: 1, onBroadcast: callback, onOpenChat: callback };
function render(element, client) {
  return renderToStaticMarkup(React.createElement(ThemeProvider, { theme },
    React.createElement(QueryClientProvider, { client }, element))).replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');
}
function setup(data, error) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, gcTime: Infinity } } });
  // Let the actual hook register its current query key before seeding state.
  render(React.createElement(ContactsPanel, props), client);
  const query = client.getQueryCache().find({ queryKey: ['crm-contacts', 1], exact: false });
  if (error) query.setState({ status: 'error', fetchStatus: 'idle', error });
  else client.setQueryData(query.queryKey, data);
  return client;
}
const contact = {
  id: 1, number: '6281234567890', name: 'Rina', notes: 'Minta katalog', tags: 'VIP', lead_stage: 'hot',
  lead_stage_source: 'manual', lead_stage_locked: true, last_at: '2026-09-08T08:00:00Z',
  next_follow_up: { id: 12, due_at: '2026-09-08T09:00:00Z', reason: 'Kirim katalog', status: 'pending' },
};
const response = { data: [contact], total: 1, page: 1, limit: 20, all_tags: ['VIP'],
  stage_counts: { new: 0, cold: 0, warm: 0, hot: 1, customer: 0, unqualified: 0 },
  segment_counts: { due: 1, unplanned: 0, inactive: 0 }, server_now: '2026-09-09T02:00:00Z' };

test('CRM fetch failure offers retry instead of claiming the contact book is empty', () => {
  const client = setup(null, new Error('fixture offline'));
  const html = render(React.createElement(ContactsPanel, props), client);
  assert.ok(html.includes('Kontak belum bisa dimuat'));
  assert.ok(html.includes('Coba lagi'));
  assert.ok(!html.includes('Belum ada kontak'));
  client.clear();
});

test('CRM renders priority segments and existing follow-up reason on contact rows', () => {
  const client = setup(response);
  const html = render(React.createElement(ContactsPanel, props), client);
  for (const text of ['Jatuh tempo', 'Prospek tanpa pengingat', 'Tidak aktif 7 hari', 'Kirim katalog', 'Tinjau follow-up Rina']) {
    assert.ok(html.includes(text), `missing ${text}`);
  }
  client.clear();
});

test('contact shortcut opens a reminder with the intended recipient already selected', () => {
  const client = new QueryClient();
  const html = render(React.createElement(FollowUpTaskDialog, {
    agentId: 1, initialContact: contact, onClose: callback, onSaved: callback, onOpenChat: callback,
  }), client);
  assert.ok(html.includes('Rina'));
  assert.ok(html.includes('+6281234567890'));
  client.clear();
});

test('CS retains contact and follow-up actions without forbidden broadcast or bulk delete controls', () => {
  const client = setup(response);
  const html = render(React.createElement(ContactsPanel, { ...props, canBroadcast: false, canBulkDelete: false }), client);
  assert.ok(html.includes('Buka chat Rina'));
  assert.ok(html.includes('Tinjau follow-up Rina'));
  assert.ok(!html.includes('Blast semua'));
  assert.ok(!html.includes('Hapus semua'));
  client.clear();
});

test('CRM request carries segment, sorting and an abort signal', async () => {
  const client = new QueryClient();
  function Probe() { useCrmContacts(1, '', '', '', 1, 'due', 'follow_up'); return null; }
  render(React.createElement(Probe), client);
  const query = client.getQueryCache().find({ queryKey: ['crm-contacts', 1], exact: false });
  const controller = new AbortController();
  const previousStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => null };
  const previousAdapter = api.defaults.adapter;
  let config;
  api.defaults.adapter = async input => { config = input; return { data: response, status: 200, statusText: 'OK', headers: {}, config: input }; };
  try {
    await query.options.queryFn({ signal: controller.signal, queryKey: query.queryKey });
    assert.equal(config.params.segment, 'due');
    assert.equal(config.params.sort, 'follow_up');
    assert.equal(config.signal, controller.signal);
  } finally { api.defaults.adapter = previousAdapter; globalThis.localStorage = previousStorage; client.clear(); }
});
