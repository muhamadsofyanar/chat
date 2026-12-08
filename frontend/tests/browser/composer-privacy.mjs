// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const base = process.env.APP_URL || 'http://127.0.0.1:5173/app';
const artifacts = process.env.SCREENSHOT_DIR || '../.tmp/composer-ui-20261009/browser';
await mkdir(artifacts, { recursive: true });
async function setup(page) {
  const errors = [], writes = []; let failSchedule = false;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', async route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname;
    if (!p.startsWith('/api/')) return route.continue();
    if (req.method() !== 'GET') writes.push({ path: p, body: req.postData() });
    let data = { data: [] };
    if (p === '/api/agents') data = { data: [{ id: 1, name: 'Rina', number: '628111111111', ai_enabled: true }] };
    else if (p === '/api/agents-status') data = { data: { 1: 'connected' } };
    else if (p.endsWith('/status')) data = { status: 'connected' };
    else if (p.endsWith('/groups')) data = { data: [{ jid: '120363000000001@g.us', name: 'Komunitas Uji', member_count: 2 }] };
    else if (p.endsWith('/schedule')) {
      if (failSchedule) return route.fulfill({ status: 500, json: { error: 'Fixture jadwal gagal. Coba kembali.' } });
      data = { data: { id: 101 } };
    }
    else if (p.endsWith('/contacts')) data = { data: [{ sender: '628111111110', name: 'Maya Putri', last_msg: 'Pesan rahasia', last_at: new Date().toISOString() }], media_token: 'fixture-media' };
    else if (p.endsWith('/conversation')) data = { data: [
      { id: 1, agent_id: 1, sender: '628111111110', message: 'Pertanyaan pelanggan', created_at: new Date().toISOString(), wa_msg_id: 'in-1' },
      { id: 2, agent_id: 1, sender: '628111111110', reply: 'Balasan layanan', created_at: new Date().toISOString(), wa_msg_id: 'out-2', delivery_status: 'sent' },
    ], sender: url.searchParams.get('sender'), has_more: false, media_token: 'fixture-media' };
    else if (p.endsWith('/conversation-work')) data = { data: [], operators: [], current_user_id: 1, can_manage: true, sla_minutes: 15 };
    else if (p.includes('history-sync')) data = { data: { state: 'idle' } };
    else if (p.endsWith('/brief')) data = { data: null };
    else if (p.includes('profile-picture')) return route.fulfill({ status: 404, body: '' });
    else if (p.endsWith('/events')) return route.fulfill({ contentType: 'text/event-stream', body: '' });
    else if (p.endsWith('/incoming-cursor')) data = { data: { cursor: 0, events: [], has_more: false } };
    else if (p.endsWith('/reminders')) data = { data: [], due_count: 0 };
    return route.fulfill({ json: data });
  });
  await page.addInitScript(() => {
    if (localStorage.getItem('composer-fixture')) return;
    localStorage.setItem('composer-fixture', '1'); localStorage.setItem('token', 'fixture-only');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: 'Admin Uji', role: 'admin' }));
    localStorage.setItem('wai_tab', 'template'); localStorage.setItem('wai_agent', '1');
    localStorage.setItem('chatloop_theme', 'light'); localStorage.setItem('chatloop_inbox_sound', 'off');
  });
  return { errors, writes, failSchedule: value => { failSchedule = value; } };
}
async function navigate(page, name) {
  if (page.viewportSize().width < 1024) await page.getByRole('button', { name: 'Buka menu', exact: true }).click();
  await page.getByRole('navigation', { name: 'Menu utama' }).getByRole('button', { name, exact: true }).click();
}
async function fits(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'page overflow');
  assert(await page.locator('.MuiDialog-paper, .MuiPopover-paper').evaluateAll(items => items.every(n => n.scrollWidth <= n.clientWidth + 1)), 'popup overflow');
}
async function exerciseEditor(page, label, screenshot) {
  const editor = page.getByRole('textbox', { name: label, exact: true });
  await editor.fill('Awal akhir');
  await editor.evaluate(el => { el.focus(); el.setSelectionRange(5, 5); });
  await page.getByRole('button', { name: 'Pilih emoji', exact: true }).click();
  const emoji = page.getByRole('dialog', { name: 'Pilih emoji', exact: true });
  await emoji.getByPlaceholder('Cari emoji…').fill('roket');
  const rocket = emoji.locator('button[data-unified="1f680"]').last();
  await rocket.waitFor();
  await fits(page); await page.screenshot({ path: `${artifacts}/${screenshot}-emoji.png` });
  await rocket.click();
  await page.waitForFunction(el => document.activeElement === el && el.selectionStart === 7 && el.selectionEnd === 7, await editor.elementHandle());
  assert.equal(await editor.inputValue(), 'Awal 🚀akhir', 'emoji must insert at the cursor');
  await editor.evaluate(el => { el.focus(); el.setSelectionRange(0, 4); });
  await page.getByRole('button', { name: 'Sisipkan spin text', exact: true }).click();
  let spin = page.getByRole('dialog', { name: 'Spin text', exact: true });
  await spin.getByRole('combobox', { name: 'Pilihan kata' }).fill('Halo');
  await spin.getByRole('combobox', { name: 'Pilihan kata' }).press('Enter');
  await spin.getByRole('combobox', { name: 'Pilihan kata' }).fill('Selamat pagi');
  await fits(page); await page.waitForTimeout(250); await page.screenshot({ path: `${artifacts}/${screenshot}-spin.png` });
  await spin.getByRole('button', { name: 'Tambah spin text' }).click();
  assert.equal(await editor.inputValue(), '{Awal|Halo|Selamat pagi} 🚀akhir', 'pending option and selection retained');
  await page.waitForFunction(el => document.activeElement === el && el.selectionStart === '{Awal|Halo|Selamat pagi}'.length, await editor.elementHandle());
  await editor.evaluate(el => { el.focus(); el.setSelectionRange(8, 8); });
  await page.getByRole('button', { name: 'Sisipkan spin text', exact: true }).click();
  spin = page.getByRole('dialog', { name: 'Spin text', exact: true });
  assert.equal(await spin.getByText('Selamat pagi', { exact: true }).count(), 1);
  await spin.getByRole('combobox', { name: 'Pilihan kata' }).fill('Hai');
  await spin.getByRole('button', { name: 'Simpan perubahan' }).click();
  assert.equal(await editor.inputValue(), '{Awal|Halo|Selamat pagi|Hai} 🚀akhir');
  return editor;
}
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 }, timezoneId: 'Asia/Jakarta', reducedMotion: 'reduce' });
    page.setDefaultTimeout(12000);
    const state = await setup(page);
    try {
      await page.goto(base);
      await page.getByRole('button', { name: 'Tambah template', exact: true }).click();
      await exerciseEditor(page, 'Isi pesan', `template-${width}`);
      await page.getByRole('button', { name: 'Batal', exact: true }).click();
      await navigate(page, 'Blast');
      await page.getByRole('button', { name: 'Buat Blast', exact: true }).click();
      await exerciseEditor(page, 'Pesan', `blast-${width}`);
      await page.getByRole('button', { name: 'Tutup editor Blast' }).click();
      await navigate(page, 'Jadwal Blast');
      await page.getByRole('button', { name: 'Buat Jadwal', exact: true }).click();
      await exerciseEditor(page, 'Pesan', `schedule-${width}`);
      const recipients = page.getByRole('textbox', { name: 'Tempel data penerima', exact: true });
      await recipients.fill('+65 8123 4567,Alex\n6581234567,Duplikat');
      await page.getByLabel('Tanggal', { exact: true }).fill('2020-01-01');
      await page.getByLabel('Jam', { exact: true }).fill('09:30');
      await page.getByRole('button', { name: /Simpan jadwal/i }).click();
      assert.equal(state.writes.filter(w => w.path.endsWith('/schedule')).length, 0, 'past schedule sent');
      const date = new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
      await page.getByLabel('Tanggal', { exact: true }).fill(date);
      await fits(page); await page.screenshot({ path: `${artifacts}/schedule-review-${width}.png` });
      state.failSchedule(true);
      await page.getByRole('button', { name: /Simpan jadwal/i }).click();
      await page.getByText('Fixture jadwal gagal. Coba kembali.', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Tanggal', { exact: true }).inputValue(), date);
      state.failSchedule(false);
      await page.getByRole('button', { name: /Simpan jadwal/i }).click();
      await page.getByRole('button', { name: 'Buat Jadwal', exact: true }).waitFor();
      const body = state.writes.filter(w => w.path.endsWith('/schedule')).at(-1).body;
      assert(body.includes('6581234567') && !body.includes('Duplikat'), 'recipients not deduplicated');
      assert(body.includes(`${date}T02:30:00.000Z`), 'Jakarta time not converted to UTC');
      assert(body.includes('{Awal|Halo|Selamat pagi|Hai} 🚀akhir'), 'saved spintax changed');
      await page.getByRole('button', { name: 'Buat Jadwal', exact: true }).click();
      await page.getByRole('textbox', { name: 'Pesan', exact: true }).fill('Pesan grup');
      await page.getByRole('button', { name: 'Grup WhatsApp', exact: true }).click();
      await page.getByRole('checkbox', { name: 'Pilih grup Komunitas Uji' }).check();
      await page.getByRole('button', { name: /Simpan jadwal/i }).click();
      await page.getByRole('button', { name: 'Buat Jadwal', exact: true }).waitFor();
      assert(state.writes.filter(w => w.path.endsWith('/schedule')).at(-1).body.includes('120363000000001@g.us'));

      await navigate(page, 'Inbox');
      await page.getByText('Maya Putri', { exact: true }).first().click();
      await page.getByRole('textbox', { name: 'Pesan WhatsApp' }).waitFor();
      await page.getByRole('button', { name: 'Privasi Inbox', exact: true }).click();
      let privacy = page.getByRole('dialog', { name: 'Privasi Inbox' });
      for (const name of ['Foto daftar chat', 'Pratinjau pesan', 'Info kontak aktif', 'Pesan keluar']) await privacy.getByRole('switch', { name, exact: true }).check();
      await fits(page); await page.screenshot({ path: `${artifacts}/privacy-settings-${width}.png` });
      await privacy.getByRole('button', { name: 'Tutup privasi' }).click();
      const blurred = async key => page.locator(`[data-inbox-private="${key}"]`).first().evaluate(el => getComputedStyle(el).filter);
      assert.equal(await blurred('outgoing'), 'blur(6px)'); assert.equal(await blurred('incoming'), 'none');
      assert.equal(await blurred('contact'), 'blur(6px)');
      if (width >= 1024) { assert.equal(await blurred('photos'), 'blur(6px)'); assert.equal(await blurred('previews'), 'blur(6px)'); }
      await page.screenshot({ path: `${artifacts}/privacy-applied-${width}.png` });
      await page.reload(); await page.getByText('Maya Putri', { exact: true }).first().click();
      await page.getByRole('textbox', { name: 'Pesan WhatsApp' }).waitFor();
      assert.equal(await blurred('outgoing'), 'blur(6px)', 'privacy not persisted');
      await page.getByRole('button', { name: 'Privasi Inbox', exact: true }).click();
      privacy = page.getByRole('dialog', { name: 'Privasi Inbox' });
      await privacy.getByRole('switch', { name: 'Pesan masuk', exact: true }).check();
      await privacy.getByRole('switch', { name: 'Pesan keluar', exact: true }).uncheck();
      await privacy.getByRole('button', { name: 'Tutup privasi' }).click();
      assert.equal(await blurred('incoming'), 'blur(6px)'); assert.equal(await blurred('outgoing'), 'none');
      await navigate(page, 'Jadwal Blast');
      await page.evaluate(() => localStorage.setItem('chatloop_theme', 'dark'));
      await page.reload();
      await page.getByRole('button', { name: 'Buat Jadwal', exact: true }).click();
      await exerciseEditor(page, 'Pesan', `schedule-dark-${width}`);
      await page.getByRole('button', { name: 'Tutup editor Blast' }).click();
      assert.deepEqual(state.errors, []);
      console.log(JSON.stringify({ width, passed: true, checks: 'emoji Indonesian search/cursor; spin chips/selection/edit; schedule validation/retry/UTC/dedup/groups; privacy independent/persisted', actualWhatsAppSends: 0 }));
    } catch (error) {
      await page.screenshot({ path: `${artifacts}/failure-${width}.png`, fullPage: true });
      console.error((await page.locator('body').innerText()).slice(-4500)); throw error;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
