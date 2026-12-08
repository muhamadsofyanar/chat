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
    if (url.endsWith('/services/inboxDebug.ts')) return { format: 'module', shortCircuit: true, source: 'export const inboxDebugLog = () => {}; export const isInboxDebugActive = () => false;' };
    if (url.startsWith(sourceRoot) && /\.tsx?$/.test(url)) return {
      format: 'module', shortCircuit: true,
      source: ts.transpileModule(readFileSync(new URL(url), 'utf8').replaceAll('import.meta.env.DEV', 'false'), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      }).outputText,
    };
    return next(url, context);
  },
});
const { readSimulationStream, streamSimulationLog } = await import('../src/components/simulationStream.ts');
const { default: TestChatPanel } = await import('../src/components/TestChatPanel.tsx');
const { default: SimulationDiagnostics } = await import('../src/components/SimulationDiagnostics.tsx');
const { default: SimulationCorrectionDialog } = await import('../src/components/SimulationCorrectionDialog.tsx');
const { default: appTheme } = await import('../src/theme.ts');
const theme = createTheme(appTheme, { components: { MuiDialog: { defaultProps: { disablePortal: true } } } });
function render(element, client) {
  return renderToStaticMarkup(React.createElement(ThemeProvider, { theme }, React.createElement(QueryClientProvider, { client }, element))).replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');
}
const log = { turn_id: 'fixture-turn', session_id: 'fixture-session', agent_id: 1, status: 'running', content_mode: 'metadata', events: [
  { seq: 1, stage: 'tool_started', name: 'search_knowledge', status: 'running', elapsed_ms: 12, data: { note: 'Memeriksa café' } },
] };
const frame = data => `event: progress\ndata: ${JSON.stringify(data)}\n\n`;

test('real stream emits a UTF-8 tool event before the final response exists', async () => {
  let channel;
  const response = new Response(new ReadableStream({ start(controller) { channel = controller; } }), { headers: { 'Content-Type': 'text/event-stream' } });
  const seen = [];
  let notify;
  const first = new Promise(resolve => { notify = resolve; });
  const reading = readSimulationStream(response, data => { seen.push(data); notify(); });
  const bytes = new TextEncoder().encode((': keepalive\n\n' + frame(log)).replaceAll('\n', '\r\n'));
  // One-byte chunks exercise UTF-8 splits and split SSE boundaries.
  for (const byte of bytes) channel.enqueue(Uint8Array.of(byte));
  await first;
  assert.equal(seen.length, 1);
  assert.equal(seen[0].events[0].data.note, 'Memeriksa café');
  assert.equal(seen[0].status, 'running');
  channel.enqueue(new TextEncoder().encode(frame({ ...log, status: 'completed', events: [...log.events, { seq: 2, stage: 'finished', status: 'completed', elapsed_ms: 45 }] })));
  await reading;
  assert.equal(seen.at(-1).status, 'completed');
});

test('truncated stream and non-SSE HTTP responses fail instead of pretending completion', async () => {
  await assert.rejects(readSimulationStream(new Response(frame(log), { headers: { 'Content-Type': 'text/event-stream' } }), () => {}), /terputus/);
  await assert.rejects(readSimulationStream(new Response('{}', { status: 403 }), () => {}), /belum tersedia/);
});

test('stream keeps credentials in headers and rejects another assistant payload', async () => {
  const originalFetch = globalThis.fetch, originalStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => 'fixture-token' };
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/agents/1/test-chat/logs/fixture-turn/events');
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    assert.ok(options.signal instanceof AbortSignal);
    return new Response(frame({ ...log, agent_id: 2, status: 'completed' }), { headers: { 'Content-Type': 'text/event-stream' } });
  };
  try { await assert.rejects(streamSimulationLog(1, 'fixture-turn', new AbortController().signal, () => assert.fail('foreign data accepted')), /tidak sesuai/); }
  finally { globalThis.fetch = originalFetch; globalThis.localStorage = originalStorage; }
});

test('simulator explains saved settings and offers customer scenarios', () => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const html = render(React.createElement(TestChatPanel, { agentId: 1, agent: { agentic_enabled: true }, knowledge: [{ id: 2, question: 'Syarat retur?', answer: 'Barang belum dipakai.' }], hasUnsavedSettings: true }), client);
  for (const text of ['Coba layaknya pelanggan sedang chat', 'Syarat retur?', 'Pesanan saya bermasalah', 'Tidak mengirim ke WhatsApp', 'Ada pengaturan yang belum disimpan', 'Pesan simulasi']) assert.ok(html.includes(text), text);
  client.clear();
});

test('completed process details are collapsed and retain actual tool metadata', () => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  client.setQueryData(['simulation-log', 1, log.turn_id], { ...log, status: 'completed' });
  const html = render(React.createElement(SimulationDiagnostics, { agentId: 1, turnId: log.turn_id }), client);
  assert.ok(html.includes('Lihat proses &amp; durasi'));
  assert.ok(html.includes('search_knowledge'));
  assert.ok(!/<details[^>]*\sopen(?:=|\s|>)/.test(html));
  assert.ok(html.includes('Unduh log uji'));
  assert.ok(!html.includes('Lolos pemeriksaan jawaban'), 'a completed log alone must not imply a validated answer');
  client.clear();
});

test('answer evidence retains the source and only marks validated results as passed', () => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  client.setQueryData(['simulation-log', 1, log.turn_id], { ...log, status: 'completed' });
  const result = {
    reply: 'Barang belum dipakai.', response_kind: 'answer', response_mode: 'short',
    tool_names: 'search_knowledge,check_answer',
    answer_sources: [{ id: 12, question: 'Syarat retur?', excerpt: 'Barang belum dipakai.', scope: 'general' }],
  };
  for (const response_validated of [false, true]) {
    const html = render(React.createElement(SimulationDiagnostics, {
      agentId: 1, turnId: log.turn_id, result: { ...result, response_validated },
    }), client);
    for (const text of ['Pemeriksaan &amp; sumber', 'Syarat retur?', 'Barang belum dipakai.']) assert.ok(html.includes(text), text);
    assert.equal(html.includes('Lolos pemeriksaan jawaban'), response_validated);
    assert.ok(!/<details[^>]*\sopen(?:=|\s|>)/.test(html));
  }
  client.clear();
});

test('learning starts with an empty correct answer and requires a separate publication choice', () => {
  const client = new QueryClient();
  const html = render(React.createElement(SimulationCorrectionDialog, {
    agentId: 1, turnId: log.turn_id, question: 'Kalau paket itu?', reply: 'Jawaban yang ternyata keliru',
    sources: [{ id: 12, question: 'Harga paket Pro', excerpt: 'Harga lama', scope: 'general' }], onClose() {}, onSaved() {},
  }), client);
  for (const text of ['Ajarkan jawaban yang benar', 'Harga paket Pro', 'Jawaban yang benar', 'Simpan draf', 'Terbitkan koreksi']) assert.ok(html.includes(text), text);
  assert.ok(!html.match(/<textarea[^>]*>Jawaban yang ternyata keliru/), 'wrong answer must not prefill the correction');
  assert.match(html, /<button[^>]*disabled[^>]*>Terbitkan koreksi/);
  client.clear();
});

test('knowledge management exposes scoped single and bulk deletion without selecting records by default', async () => {
  const { default: KnowledgeCenter } = await import('../src/components/KnowledgeCenter.tsx');
  const client = new QueryClient();
  const items = [
    { id: 1, question: 'Harga paket', answer: 'Harga resmi', review_status: 'published', active: true, source: 'manual' },
    { id: 2, question: 'Draf baru', answer: 'Belum ditinjau', review_status: 'draft', active: false },
    { id: 3, question: 'Fakta lama', answer: 'Tidak berlaku', review_status: 'archived', active: false },
  ];
  const props = { agentId: 1, items, loading: false, error: false, onAdd() {}, onEdit() {}, onTest() {} };
  const active = render(React.createElement(KnowledgeCenter, props), client);
  assert.ok(active.includes('Hapus pengetahuan: Harga paket'));
  assert.ok(active.includes('Pilih pengetahuan: Harga paket'));
  assert.match(active, /<button[^>]*disabled[^>]*>Hapus terpilih/);
  assert.ok(!active.includes('Hapus permanen'), 'delete confirmation must be a deliberate second step');
  assert.ok(!active.includes('Hapus pengetahuan: Draf baru'));
  assert.ok(!active.includes('Hapus pengetahuan: Fakta lama'));
  for (const [filter, question] of [['draft', 'Draf baru'], ['archived', 'Fakta lama']]) {
    const html = render(React.createElement(KnowledgeCenter, { ...props, initialFilter: filter }), client);
    assert.ok(html.includes(`Hapus pengetahuan: ${question}`));
  }
  client.clear();
});

test('assistant profile preserves custom instructions alongside automatic defaults', async () => {
  const { default: AssistantPersonaPanel } = await import('../src/components/AssistantPersonaPanel.tsx');
  const client = new QueryClient();
  const html = render(React.createElement(AssistantPersonaPanel, {
    name: 'CS Nusa', tone: 'formal', responseLength: 'short', prompt: 'Layani pelanggan Nusa sesuai sumber resmi.',
    loading: false, saving: false, dirty: true, preparing: false, preparationError: false,
    defaultPrompt: 'Instruksi standar.', onRetry() {},
    onName() {}, onTone() {}, onResponseLength() {}, onPrompt() {}, onSave() {},
  }), client);
  for (const text of ['CS Nusa', 'Layani pelanggan Nusa sesuai sumber resmi.', 'Instruksi asisten', 'Buat otomatis', 'Belum disimpan', 'Simpan profil']) assert.ok(html.includes(text), text);
  assert.ok(!html.includes('Agentic AI otomatis'));
  client.clear();
});
