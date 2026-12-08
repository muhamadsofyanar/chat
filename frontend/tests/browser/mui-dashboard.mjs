// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const base = process.env.APP_URL || 'http://127.0.0.1:5173/app';
const artifacts = process.env.SCREENSHOT_DIR || '.tmp/mui-dashboard/screenshots';
await mkdir(artifacts, { recursive: true });
// All API requests are fixtures, including any reads implemented as POST.
const agents = [
  { id: 1, name: 'Customer Care', number: '628111111111', ai_enabled: true, agentic_enabled: true, tone: 'ramah', response_length: 'balanced', system_prompt: 'Bantu pelanggan sesuai pengetahuan bisnis.' },
  { id: 2, name: 'Penjualan', number: '628222222222', ai_enabled: false, tone: 'ramah' },
];
const templates = Array.from({ length: 14 }, (_, i) => ({ id: i + 1, title: i ? `Template ${i + 1}` : 'Sapaan pelanggan', body: i ? `Pesan contoh ke-${i + 1} untuk pelanggan.` : 'Halo {nama}, terima kasih sudah menghubungi kami. Ada yang bisa dibantu?', file_name: i === 2 ? 'Katalog.pdf' : '', media_type: i === 2 ? 'document' : '' }));
const rules = [{ id: 1, keywords: 'jam buka, operasional', reply: 'Kami buka Senin–Jumat pukul 08.00–17.00 WIB.', match_type: 'contains', enabled: true }];
const pages = [
  ['dashboard', 'Dashboard'], ['handoff', 'Butuh CS'], ['follow-up', 'Follow-up'], ['kontak', 'Kontak'],
  ['agent-ai', 'Asisten AI'], ['coba-chat', 'Simulasi AI'], ['auto-reply', 'Auto-Reply'], ['alur', 'Alur Otomatis'],
  ['template', 'Template Pesan'], ['broadcast', 'Blast'], ['kalender', 'Jadwal Blast'], ['status', 'Status / Story'],
  ['widget', 'Widget & Link'], ['api', 'Integrasi API'], ['ai-model', 'AI & Model'], ['team', 'Pengguna CS'], ['grup', 'Anti-Spam Grup'], ['settings', 'Pengaturan'],
];
const navGroup = { widget: 'Integrasi', api: 'Integrasi', 'ai-model': 'Pengaturan', team: 'Pengaturan', grup: 'Pengaturan', settings: 'Pengaturan' };

async function setup(page, role = 'admin') {
  const errors = [], requests = [], writes = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url()), p = url.pathname;
    if (!p.startsWith('/api/')) return route.continue();
    requests.push(p); if (request.method() !== 'GET') writes.push(p);
    let data = { data: [] };
    const id = Number(p.match(/\/agents\/(\d+)/)?.[1] || 1);
    if (p === '/api/agents') data = { data: agents };
    else if (p === '/api/agents-status') data = { data: { 1: 'connected', 2: 'disconnected' } };
    else if (p.endsWith('/wa/status')) data = { status: id === 1 ? 'connected' : 'disconnected', number: agents[id - 1].number, name: agents[id - 1].name };
    else if (p.includes('unread')) data = { total_unread: 12, total_needs_human: 1, data: [{ agent_id: 1, unread_count: 12 }] };
    else if (p.endsWith('/handoffs')) data = { data: [{ id: 1, sender: '628333333333', last_msg: 'Saya ingin bertanya tentang pengiriman pesanan.', status: 'waiting', created_at: '2026-10-08T03:00:00Z' }] };
    else if (p.includes('reminders')) data = { due_count: 0, data: [], next: null, server_now: '2026-10-08T03:00:00Z' };
    else if (p.endsWith('/follow-up-tasks')) data = { data: [], total: 0, page_size: 20, counts: { today: 0, scheduled: 0, done: 0 } };
    else if (p.endsWith('-notifications')) data = { settings: { enabled: false, number: '', dashboard_url: '' }, latest: null };
    else if (p.endsWith('/templates')) data = { data: templates };
    else if (p.endsWith('/auto-replies')) data = { data: rules };
    else if (p.endsWith('/flow')) data = { data: { enabled: false, name: 'Layanan pelanggan', keywords: 'menu', structure: JSON.stringify({ root: 'welcome', nodes: { welcome: { message: 'Halo! Ada yang bisa kami bantu?', options: [] } } }), fallback: 'ai' } };
    else if (p.endsWith('/api')) data = { data: { api_enabled: true, api_key_set: false, webhook_enabled: false, webhook_url: '', webhook_events: [] } };
    else if (p.endsWith('/crm/contacts')) data = { data: [{ id: 1, name: 'Pelanggan Contoh', number: '628333333333', lead_stage: 'new', tags: 'pelanggan', created_at: '2026-10-08T03:00:00Z' }], total: 1, stage_counts: { new: 1 }, segment_counts: {}, page: 1, page_size: 20 };
    else if (p.endsWith('/settings/api-config')) data = { ai_provider: 'openrouter', api_key: '', api_model: '', deepseek_api_key: '', deepseek_model: '', vision_model: '', embedding_model: 'google/embeddinggemma-2' };
    else if (p.endsWith('/settings/embedding-status')) data = { state: 'ready', model: 'google/embeddinggemma-2', message: 'Pencarian lokal siap digunakan.' };
    else if (p.endsWith('/crawl')) data = { job: null, pages: [] };
    else if (p.endsWith('/knowledge-usage')) data = { used_chars: 0, max_chars: 0, max_pages: 0 };
    else if (p.endsWith('/events')) return route.fulfill({ contentType: 'text/event-stream', body: '' });
    else if (p.endsWith('/incoming-cursor')) data = { data: { cursor: 0, events: [], has_more: false } };
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
  });
  await page.addInitScript(role => {
    if (localStorage.getItem('mui-fixture')) return;
    localStorage.setItem('mui-fixture', 'true');
    localStorage.setItem('token', 'fixture-only'); localStorage.setItem('user', JSON.stringify({ id: 7, name: 'Admin ChatLoop', role }));
    localStorage.setItem('wai_tab', role === 'cs' ? 'cs-workspace' : 'dashboard'); localStorage.setItem('wai_agent', '1');
    localStorage.setItem('chatloop_theme', 'light'); localStorage.setItem('chatloop_inbox_sound', 'off');
  }, role);
  return { errors, requests, writes };
}
async function navigate(page, id, label) {
  const mobile = page.viewportSize().width < 1024;
  if (mobile) await page.getByRole('button', { name: 'Buka menu', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Menu utama' });
  const button = nav.getByRole('button', { name: label, exact: true });
  if (!await button.isVisible() && navGroup[id]) await nav.getByRole('button', { name: `Menu ${navGroup[id]}`, exact: true }).click();
  await button.click();
  await page.waitForFunction(id => localStorage.getItem('wai_tab') === id, id);
  await page.waitForTimeout(350);
}
async function fit(page) {
  const overflow = await page.evaluate(() => [...document.querySelectorAll('main, [data-dashboard-content]')].map(el => ({ width: el.clientWidth, scroll: el.scrollWidth })));
  assert(overflow.every(el => el.scroll <= el.width + 1), `Content overflow: ${JSON.stringify(overflow)}`);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
}
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 }, hasTouch: width < 1024, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const diagnostics = await setup(page);
    await page.goto(base);
    await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
    for (const [id, label] of pages) {
      try {
        await navigate(page, id, label);
        await page.getByRole('heading', { level: 1 }).first().waitFor();
        await fit(page);
        assert.deepEqual(diagnostics.errors, [], `${label}: runtime errors`);
        await page.screenshot({ path: `${artifacts}/${id}-${width}-review.png`, fullPage: width < 1024 });
      } catch (error) {
        await page.screenshot({ path: `${artifacts}/failure-${id}-${width}.png`, fullPage: true });
        console.error({ id, width, ...diagnostics, text: await page.locator('body').innerText() });
        throw error;
      }
    }
    // Search is scoped to the user's navigation and supports keyboard selection.
    await page.getByRole('button', { name: 'Cari menu', exact: true }).click();
    const search = page.getByRole('combobox', { name: 'Cari halaman' });
    await search.fill('Template'); await search.press('ArrowDown'); await search.press('Enter');
    await page.getByRole('heading', { name: 'Template Pesan', exact: true }).waitFor();
    await page.getByRole('table', { name: 'Daftar template pesan' }).waitFor();
    assert.equal(await page.getByRole('table').getByRole('row').count(), 11);
    await page.getByRole('button', { name: 'Halaman berikutnya' }).click();
    await page.getByText('Template 14', { exact: true }).waitFor();
    await page.getByRole('textbox', { name: 'Cari judul atau isi template' }).fill('Sapaan');
    await page.getByText('Sapaan pelanggan', { exact: true }).waitFor();
    assert.equal(await page.getByRole('table').getByRole('row').count(), 2);
    await page.getByRole('button', { name: 'Edit Sapaan pelanggan', exact: true }).click();
    await page.getByRole('dialog', { name: 'Edit Template' }).waitFor();
    assert.equal(await page.getByRole('textbox', { name: 'Judul', exact: true }).inputValue(), 'Sapaan pelanggan');
    await fit(page); await page.getByRole('button', { name: 'Batal', exact: true }).click();
    // Changing the CS number must retain number ownership in data requests.
    const number = page.getByRole('combobox', { name: 'Nomor CS', exact: true });
    await number.fill('Penjualan'); await page.getByRole('option', { name: /Penjualan/ }).click();
    await page.waitForFunction(() => localStorage.getItem('wai_agent') === '2');
    assert(diagnostics.requests.some(path => path === '/api/agents/2/templates'));
    await number.fill('Customer'); await page.getByRole('option', { name: /Customer Care/ }).click();
    await page.waitForFunction(() => localStorage.getItem('wai_agent') === '1');
    // Mode affects MUI components and stays set across navigation and refresh.
    await page.getByRole('button', { name: 'Aktifkan mode gelap', exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    for (const [id, label] of pages.filter(([id]) => ['dashboard', 'template', 'auto-reply', 'ai-model'].includes(id))) {
      await navigate(page, id, label); await fit(page);
      await page.screenshot({ path: `${artifacts}/${id}-${width}-dark-review.png`, fullPage: width < 1024 });
    }
    await page.reload(); await page.getByRole('heading', { name: 'AI & Model', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    assert.equal(await page.getByRole('region', { name: 'Nomor Customer Service' }).count(), 0);
    assert.deepEqual(diagnostics.errors, []);
    assert(diagnostics.writes.every(path => path.endsWith('/client-debug')), `Unexpected mutations: ${diagnostics.writes}`);
    console.log(JSON.stringify({ width, pages: pages.length, passed: true, checks: 'all menus, responsive layout, search keyboard, table paging/search/edit, number switching, dark mode persistence, no API mutations' }));
    await page.close();
  }
  const cs = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const diagnostics = await setup(cs, 'cs'); await cs.goto(base);
  await cs.getByRole('button', { name: 'Cari menu', exact: true }).click();
  await cs.getByRole('combobox', { name: 'Cari halaman' }).fill('AI & Model');
  await cs.getByText('Menu tidak ditemukan', { exact: true }).waitFor();
  assert.deepEqual(diagnostics.errors, []); await cs.close();
  console.log('PASS: CS navigation/search cannot expose administrator menus.');
} finally { await browser.close(); }
