// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const source = await readFile('backend/services/assistant_instructions.go', 'utf8');
const standardPrompt = source.match(/const DefaultAssistantInstructions = `([\s\S]*?)`/)[1];
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const artifacts = process.env.SCREENSHOT_DIR || '.tmp/assistant-setup';
await mkdir(artifacts, { recursive: true });
const base = process.env.APP_URL || 'http://127.0.0.1:5173/app';

async function fixture(page, role = 'admin', theme = 'light', initialProfile, options = {}) {
  let agent = { id: 1, name: 'Admin Nusa', number: '628111111111', system_prompt: initialProfile ?? 'Nusa menjual perlengkapan rumah.\nSapa pelanggan dengan Kak. Pertahankan arahan bisnis ini.', tone: 'custom', response_length: 'detailed', agentic_enabled: true, ai_enabled: false, auto_read: true, greeting_enabled: true, greeting_message: 'Selamat datang.', business_hours_enabled: true, business_start: '08:00', business_end: '17:00', away_message: 'Tim kembali besok.', permissions: { manage_ai: true } };
  let failSave = false, failReadiness = false, failPreview = !!options.failPreview;
  let releasePreview;
  const previewGate = options.holdPreview ? new Promise(resolve => { releasePreview = resolve; }) : Promise.resolve();
  const secondAgent = { ...agent, id: 2, name: 'Bima', system_prompt: 'Instruksi khusus Bima yang harus tetap utuh.' };
  const writes = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => { if (message.type() === 'error') console.log('browser:', message.text()); });
  page.on('requestfailed', request => console.log('request failed:', new URL(request.url()).pathname, request.failure()?.errorText));
  await page.route('**/api/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (!path.startsWith('/api/')) return route.continue();
    if (path.endsWith('/inbox/client-debug')) return route.fulfill({ contentType: 'application/json', body: '{"ok":true}' });
    let data = { data: [] }, status = 200;
    if (path.endsWith('/persona/regenerate')) {
      await previewGate;
      return route.fulfill({ status: failPreview ? 503 : 200, contentType: 'application/json', body: JSON.stringify(failPreview ? { error: 'Coba lagi.' } : { system_prompt: standardPrompt, source: 'defaults', preview: true }) });
    }
    if (req.method() !== 'GET') writes.push({ path, method: req.method(), body: req.postDataJSON() });
    if (path === '/api/agents/1' && req.method() === 'PUT') {
      if (failSave) { status = 500; data = { error: 'Penyimpanan sedang tidak tersedia.' }; }
      else if (req.postDataJSON().ai_enabled) { status = 409; data = { error: 'Uji percakapan terlebih dahulu.', readiness: { ready: false, checks: [] } }; }
      else { agent = { ...agent, ...req.postDataJSON() }; data = { data: agent }; }
    } else if (path === '/api/agents') data = { data: options.twoAgents ? [agent, secondAgent] : [agent] };
    else if (path === '/api/agents-status') data = { data: { 1: 'connected' } };
    else if (path.endsWith('/wa/status')) data = { status: 'connected', number: agent.number };
    else if (path.endsWith('/ai-readiness')) {
      if (failReadiness) { status = 503; data = { error: 'Unavailable' }; }
      else data = { ready: false, checks: ['persona', 'provider', 'knowledge', 'index', 'answer_test', 'handoff_test'].map(code => ({ code, label: code, ready: ['provider', 'knowledge', 'index'].includes(code) || code === 'persona' && !!agent.system_prompt, required: true, detail: '' })) };
    } else if (path.endsWith('/knowledge')) data = { data: [{ id: 1, question: 'Syarat retur?', answer: 'Retur dalam 7 hari dengan barang belum dipakai.', active: true, review_status: 'published' }] };
    else if (path.endsWith('/knowledge-usage')) data = { used_chars: 70, max_chars: 0, max_pages: 0, available: 1, embedded: 1 };
    else if (path.endsWith('/test-chat')) data = { reply: 'Retur dalam 7 hari dengan barang belum dipakai.', escalate: false, response_mode: agent.response_length, response_preference_source: 'settings', response_max_chars: 1200, response_chars: 48, response_validated: true, response_kind: 'answer', tool_names: 'search_knowledge,check_answer', tool_calls: 2, answer_sources: [{ id: 1, question: 'Syarat retur?', excerpt: 'Retur dalam 7 hari dengan barang belum dipakai.', scope: 'general', url: 'https://example.test/retur' }] };
    else if (path.includes('unread')) data = { data: [], total_unread: 0, total_needs_human: 0 };
    else if (path.endsWith('/events')) return route.fulfill({ contentType: 'text/event-stream', body: '' });
    else if (path.endsWith('/incoming-cursor')) data = { data: { cursor: 0, events: [], has_more: false } };
    else if (path.includes('reminders')) data = { due_count: 0, data: [], next: null };
    else if (path.endsWith('/crawl')) data = { job: null, pages: [] };
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  });
  await page.addInitScript(({ role, theme }) => {
    localStorage.setItem('token', 'fixture-only'); localStorage.setItem('user', JSON.stringify({ id: 9, name: 'Pengguna uji', role }));
    localStorage.setItem('wai_tab', 'agent-ai'); localStorage.setItem('wai_agent', '1'); localStorage.setItem('chatloop_theme', theme); localStorage.setItem('chatloop_inbox_sound', 'off');
  }, { role, theme });
  return { releasePreview: () => releasePreview?.(), setFailPreview: value => { failPreview = value; }, writes, errors, saved: () => agent, setFailSave: value => { failSave = value; }, setFailReadiness: value => { failReadiness = value; } };
}
async function fits(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'horizontal overflow');
}
const results = [];
try {
  for (const [width, theme] of [[1440, 'light'], [1440, 'dark'], [768, 'light'], [390, 'light'], [390, 'dark']]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
    const f = await fixture(page, 'admin', theme);
    await page.goto(base);
    await page.getByRole('textbox', { name: 'Nama asisten', exact: true }).waitFor({ timeout: 10000 }).catch(async error => {
      console.log(JSON.stringify({ url: page.url(), errors: f.errors, text: await page.locator('body').innerText() }));
      await page.screenshot({ path: `${artifacts}/failure.png`, fullPage: true }); throw error;
    });
    await page.getByRole('button', { name: 'Uji pertanyaan tentang bisnis' }).waitFor();
    assert.equal(await page.locator('#assistant-instructions').inputValue(), f.saved().system_prompt);
    assert.equal(await page.getByRole('combobox', { name: 'Gaya bahasa' }).innerText(), 'Sesuai instruksi');
    assert.equal(await page.getByRole('combobox', { name: 'Panjang jawaban' }).innerText(), 'Terperinci');
    assert(await page.getByRole('button', { name: 'Simpan profil', exact: true }).isDisabled());
    assert.equal(f.writes.length, 0, JSON.stringify(f.writes));
    await fits(page); await page.screenshot({ path: `${artifacts}/profile-${width}-${theme}.png`, fullPage: true });
    await page.getByRole('tab', { name: 'Pengetahuan', exact: true }).click();
    await page.getByText('Syarat retur?', { exact: true }).waitFor();
    await fits(page); await page.screenshot({ path: `${artifacts}/knowledge-${width}-${theme}.png`, fullPage: true });
    await page.getByRole('tab', { name: 'Profil asisten', exact: true }).click();
    if (width === 1440 && theme === 'light') {
      const original = f.saved();
      await page.getByRole('textbox', { name: 'Nama asisten', exact: true }).fill('Maya Nusa');
      await page.getByRole('combobox', { name: 'Gaya bahasa' }).click();
      await page.getByRole('option', { name: 'Ramah', exact: true }).click();
      await page.getByRole('combobox', { name: 'Panjang jawaban' }).click();
      await page.getByRole('option', { name: 'Seimbang', exact: true }).click();
      await page.getByRole('switch', { name: 'Balasan otomatis' }).click();
      assert.equal(f.writes.length, 0, 'activation must not silently use an unsaved draft');
      assert(!await page.getByRole('switch', { name: 'Balasan otomatis' }).isChecked());
      await page.getByRole('button', { name: 'Simpan profil', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Tersimpan' }).waitFor();
      assert.equal(f.saved().system_prompt, original.system_prompt, 'existing instructions changed without editing');
      for (const key of ['auto_read', 'greeting_enabled', 'greeting_message', 'business_hours_enabled', 'business_start', 'business_end', 'away_message']) assert.equal(f.saved()[key], original[key], key);
      assert.equal(f.saved().tone, 'ramah'); assert.equal(f.saved().response_length, 'balanced'); assert.equal(f.saved().agentic_enabled, true);
      await page.reload();
      await page.getByRole('textbox', { name: 'Nama asisten', exact: true }).waitFor();
      assert.equal(await page.getByRole('textbox', { name: 'Nama asisten', exact: true }).inputValue(), 'Maya Nusa');
      await page.getByRole('button', { name: 'Buat otomatis', exact: true }).click();
      const editor = page.getByRole('textbox', { name: 'Instruksi asisten', exact: true });
      assert.equal(await editor.inputValue(), standardPrompt);
      assert.equal(f.saved().system_prompt, original.system_prompt, 'generation silently saved instructions');
      await page.getByRole('button', { name: 'Urungkan', exact: true }).click();
      assert.equal(await editor.inputValue(), original.system_prompt);
      await page.getByRole('button', { name: 'Buat otomatis', exact: true }).click();
      await editor.fill(standardPrompt + '\nSapa pelanggan dengan Kak.');
      await page.getByRole('textbox', { name: 'Nama asisten', exact: true }).fill('Maya Baru');
      await page.getByText('Nama perkenalan: Maya Baru', { exact: true }).waitFor();
      assert.equal(await editor.inputValue(), standardPrompt + '\nSapa pelanggan dengan Kak.', 'rename changed the custom instructions');
      await page.screenshot({ path: `${artifacts}/generated-editable-1440.png`, fullPage: true });
      f.setFailSave(true);
      await page.getByRole('button', { name: 'Simpan & uji', exact: true }).click();
      await page.getByText('Penyimpanan sedang tidak tersedia.', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('wai_tab')), 'agent-ai');
      assert.equal(await page.locator('#assistant-instructions').inputValue(), standardPrompt + '\nSapa pelanggan dengan Kak.');
      f.setFailSave(false);
      await page.getByRole('button', { name: 'Simpan & uji', exact: true }).click();
      await page.getByRole('textbox', { name: 'Pesan simulasi' }).waitFor();
      assert.equal(f.saved().system_prompt, standardPrompt + '\nSapa pelanggan dengan Kak.');
      assert.equal(await page.evaluate(() => localStorage.getItem('wai_tab')), 'coba-chat');
      assert.equal(f.saved().ai_enabled, false, 'profile save must not enable automatic replies');
      await page.getByRole('textbox', { name: 'Pesan simulasi' }).fill('Syarat retur?');
      await page.getByRole('button', { name: 'Kirim pesan simulasi', exact: true }).click();
      await page.locator('summary').filter({ hasText: 'Lihat proses & durasi' }).click();
      await page.getByText('Lolos pemeriksaan jawaban', { exact: true }).waitFor();
      assert.equal(await page.getByRole('link', { name: 'Buka sumber asli', exact: true }).getAttribute('href'), 'https://example.test/retur');
    }
    assert.deepEqual(f.errors, []); results.push({ width, theme, passed: true }); await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const f = await fixture(page, 'cs', 'light', ''); f.setFailReadiness(true);
  await page.goto(base);
  await page.getByText('Instruksi standar siap digunakan. Edit hanya jika diperlukan.', { exact: true }).waitFor();
  assert.equal(await page.locator('#assistant-instructions').inputValue(), standardPrompt);
  assert.equal(f.saved().system_prompt, '', 'auto generation persisted without Save');
  await page.screenshot({ path: `${artifacts}/generated-390.png`, fullPage: true });
  assert.equal(await page.getByRole('button', { name: 'Kelola produk' }).count(), 0);
  await page.getByText('Status belum bisa dimuat.', { exact: true }).waitFor({ timeout: 20000 });
  f.setFailReadiness(false); await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
  await page.getByText('Simpan perubahan profil, lalu uji ulang percakapan.', { exact: true }).waitFor();
  await page.getByRole('switch', { name: 'Balasan otomatis' }).click();
  assert.equal(f.writes.length, 0, 'auto-generated draft must be saved before activation');
  await page.getByRole('button', { name: 'Simpan profil', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Tersimpan' }).waitFor();
  await page.getByRole('switch', { name: 'Balasan otomatis' }).click();
  await page.getByText('Uji percakapan terlebih dahulu.', { exact: true }).waitFor();
  assert(!await page.getByRole('switch', { name: 'Balasan otomatis' }).isChecked());
  assert.deepEqual(f.errors, []); await fits(page);
  results.push({ role: 'cs', emptyProfile: true, readinessRecovery: true, activationGuard: true, passed: true });
  await page.close();
  // A slow template must preserve an edit made while the request was pending.
  for (const scenario of ['edit', 'switch', 'rename', 'retry']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const f = await fixture(page, 'admin', 'light', '', { holdPreview: scenario !== 'retry', failPreview: scenario === 'retry', twoAgents: scenario === 'switch' });
    await page.goto(base);
    await page.getByRole('textbox', { name: 'Nama asisten', exact: true }).waitFor();
    if (scenario === 'edit') {
      await page.getByRole('button', { name: 'Lihat / edit instruksi', exact: true }).click();
      await page.getByRole('textbox', { name: 'Instruksi asisten', exact: true }).fill('Arahan manual yang sedang dikerjakan.');
      const arrived = page.waitForResponse(response => response.url().endsWith('/persona/regenerate'));
      f.releasePreview(); await arrived;
      await page.waitForFunction(() => ![...document.querySelectorAll('button')].find(button => button.textContent === 'Buat otomatis')?.disabled);
      assert.equal(await page.locator('#assistant-instructions').inputValue(), 'Arahan manual yang sedang dikerjakan.');
    } else if (scenario === 'switch') {
      await page.getByRole('combobox', { name: 'Nomor CS', exact: true }).fill('Bima');
      await page.getByRole('option').filter({ hasText: 'Bima' }).click();
      await page.getByText('Nama perkenalan: Bima', { exact: true }).waitFor();
      const arrived = page.waitForResponse(response => response.url().includes('/agents/2/persona/regenerate'));
      f.releasePreview(); await arrived;
      assert.equal(await page.locator('#assistant-instructions').inputValue(), 'Instruksi khusus Bima yang harus tetap utuh.');
      await page.getByRole('combobox', { name: 'Nomor CS', exact: true }).fill('Admin Nusa');
      await page.getByRole('option').filter({ hasText: 'Admin Nusa' }).click();
      await page.getByText('Instruksi standar siap digunakan. Edit hanya jika diperlukan.', { exact: true }).waitFor();
      assert.equal(await page.locator('#assistant-instructions').inputValue(), standardPrompt);
    } else if (scenario === 'rename') {
      await page.getByRole('textbox', { name: 'Nama asisten', exact: true }).fill('Maya Renamed');
      f.releasePreview();
      await page.getByText('Instruksi standar siap digunakan. Edit hanya jika diperlukan.', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Simpan profil', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Tersimpan' }).waitFor();
      assert.equal(f.saved().name, 'Maya Renamed'); assert.equal(f.saved().system_prompt, standardPrompt);
    } else {
      await page.getByText('Instruksi otomatis belum bisa dimuat. Isian Anda tetap tersedia.', { exact: true }).waitFor();
      assert.equal(await page.locator('#assistant-instructions').inputValue(), '');
      f.setFailPreview(false);
      await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
      await page.getByText('Instruksi standar siap digunakan. Edit hanya jika diperlukan.', { exact: true }).waitFor();
      assert.equal(await page.locator('#assistant-instructions').inputValue(), standardPrompt);
    }
    assert.deepEqual(f.errors, []); await fits(page); await page.close();
    results.push({ scenario, passed: true });
  }
  await writeFile(`${artifacts}/results.json`, JSON.stringify(results, null, 2));
  console.log('PASS automatic editable instructions, authoritative name display, undo, late-response isolation, template errors/retry, profile persistence, save errors, save-before-simulation, activation guards, CS permissions, and responsive light/dark views.');
} finally { await browser.close(); }
