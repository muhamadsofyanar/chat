// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const screenshotDir = process.env.SCREENSHOT_DIR;
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });

async function fixture(page) {
  const now = new Date().toISOString(), expires = new Date(Date.now() + 86400000).toISOString();
  const a = '628111111111', b = '628222222222';
  const row = (id, wa_msg_id, message, extra = {}) => ({ id, wa_msg_id, sender: a, message, reply: '', media_type: '', from_human: false, delivery_status: 'sent', created_at: now, ...extra });
  const old = row(1, 'old-pinned', 'Informasi pembayaran:\n- Transfer setelah invoice diterima.\n- Kirim bukti pembayaran ke chat ini.\nhttps://example.com/pembelian', { created_at: '2026-01-01T09:00:00Z' });
  const media = row(2, 'media-pinned', 'Panduan checkout', { media_type: 'image', media_available: true, media_downloadable: true });
  const pin = (message_id, message) => ({ message_id, message, pinned_at: now, expires_at: expires });
  const state = { pins: [pin(old.wa_msg_id, old), pin(media.wa_msg_id, media), pin('missing-pinned', null), { ...pin('expired', row(3, 'expired', 'EXPIRED_HIDDEN')), expires_at: '2020-01-01T00:00:00Z' }], streams: [], failB: true, aiCalls: 0, sends: 0, syncRequests: 0, history: { state: 'idle' } };
  state.contacts = [{ sender: a, name: 'Budi Pelanggan', last_msg: 'Pesan terbaru', last_at: now, unread_count: 0 }, { sender: b, name: 'Sari Pelanggan', last_msg: 'Pesan lain', last_at: now, unread_count: 0, pinned: true, pinned_at: now }, { sender: '628444444444', profile_name: '✨ adi', last_msg: 'Nama profil tersedia', last_at: now, unread_count: 0 }, { sender: '628555555555', name: '+628555555555', last_msg: 'Nama belum tersedia', last_at: now, unread_count: 0 }];
  state.contacts.push(
    { sender: '120363000000001@g.us', name: 'Grup Reseller', is_group: true, last_msg: 'Anda menyematkan pesan', last_at: new Date(Date.now() - 3600000).toISOString(), unread_count: 0, pinned: true, pinned_at: new Date(Date.now() + 60000).toISOString() },
    { sender: '120363000000002@g.us', name: 'Grup Lama', is_group: true, last_msg: '', last_at: '0001-01-01T00:00:00Z', unread_count: 0, pinned: true, pinned_at: new Date(Date.now() + 120000).toISOString() }
  );
  state.revision = 1;
  state.inboxSync = { state: 'waiting', error: 'Sinkronisasi akan dicoba lagi otomatis.', checked_at: now };
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    let body = { data: [] };
    if (path.includes('/inbox/events')) { state.streams.push(route); return; }
    if (path.includes('/profile-picture')) return route.fulfill({ status: 404, body: '' });
    if (path.includes('/media/')) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="280" height="180"><rect width="280" height="180" fill="#dcfce7"/><text x="30" y="90">Panduan pembayaran</text></svg>' });
    if (path.includes('/test-chat') || path.endsWith('/reanalyze')) state.aiCalls++;
    if (path.endsWith('/send') || path.endsWith('/send-media')) state.sends++;
    if (path === '/api/agents') body = { data: [{ id: 1, name: 'CS Utama', number: '628333333333', ai_enabled: true, permissions: { connect: true, manage_ai: true } }] };
    else if (path === '/api/agents-status') body = { data: { 1: 'connected' } };
    else if (path.endsWith('/wa/status')) body = { status: 'connected', inbox_sync: state.inboxSync };
    else if (path.endsWith('/contacts')) body = { data: state.contacts };
    else if (path.endsWith('/conversation')) body = { data: [row(100, 'latest', url.searchParams.get('sender') === b ? 'Khusus percakapan Sari' : 'Pesan terbaru', { sender: url.searchParams.get('sender') })], sender: url.searchParams.get('sender'), has_more: true, next_before_id: 100, next_before_at: now, media_token: 'fixture-only', needs_human: false };
    else if (path.endsWith('/conversation-work')) body = { data: [], operators: [], current_user_id: 7, can_manage: false, sla_minutes: 15 };
    else if (path.endsWith('/pinned-messages')) {
      const sender = url.searchParams.get('sender');
      if (sender === b && state.failB) { state.failB = false; return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'fixture temporary failure' }) }); }
      body = { data: sender === a ? state.pins : [pin('latest', row(100, 'latest', 'Khusus percakapan Sari', { sender: b }))], sender, media_token: 'fixture-only' };
    } else if (path.includes('unread')) body = { data: [], agents: [], total_unread: 0 };
    else if (path.includes('/history-sync')) {
      if (request.method() === 'POST') {
        assert.equal(request.postDataJSON().sender, a);
        state.syncRequests++;
        const at = new Date().toISOString();
        state.history = { state: 'completed', sender: a, started_at: at, finished_at: at, progress: 100, imported: 0, skipped: 84, diagnostics: { received_at: at, matched_request: true, messages: 84, pin_events: 0, pin_stubs: 0 } };
      }
      body = { data: state.history };
    }
    else if (path.includes('/brief')) body = { data: { intent: 'Informasi pelanggan', summary: 'Percakapan pelanggan.', key_facts: [], open_items: [] } };
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('token', 'fixture-only'); localStorage.setItem('user', JSON.stringify({ id: 7, name: 'CS Uji', role: 'cs' })); localStorage.setItem('wai_agent', '1'); localStorage.setItem('wai_tab', 'inbox');
  });
  state.emit = async (kind) => {
    for (let i = 0; i < 100 && !state.streams.length; i++) await page.waitForTimeout(20);
    assert(state.streams.length, 'Inbox SSE did not connect');
    const streams = state.streams.splice(0);
    state.revision++;
    for (const stream of streams) await stream.fulfill({ contentType: 'text/event-stream', body: `id: ${state.revision}\nevent: inbox\ndata: ${JSON.stringify({ agent_id: 1, sender: a, kind, revision: state.revision })}\n\n` });
  };
  state.emitUnpin = async () => { state.pins = []; await state.emit('pin'); };
  return state;
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
try {
  for (const width of [1440, 768, 390, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 950 } });
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(12000);
    page.on('pageerror', e => errors.push(e.message));
    const state = await fixture(page);
    await page.goto(process.env.APP_URL || 'http://127.0.0.1:8181/app');
    const contactRows = page.getByRole('button', { name: /^[BS] (Budi|Sari) Pelanggan / });
    await page.getByRole('button', { name: /^A \+628444444444 / }).waitFor();
    assert.equal(await page.getByRole('button', { name: /^\+628555555555 / }).locator('.MuiAvatar-root').textContent(), '', 'unknown profile must use a person icon, not + or a fabricated initial');
    assert.match(await contactRows.first().innerText(), /Sari Pelanggan/, 'pinned chat must be first');
    const pinnedRows = page.getByRole('button').filter({ has: page.getByRole('img', { name: 'Chat tersemat' }) });
    assert.equal(await pinnedRows.count(), 3, 'private and both pinned groups must be visible');
    assert.match(await pinnedRows.nth(0).innerText(), /Sari Pelanggan/);
    assert.match(await pinnedRows.nth(1).innerText(), /Grup Reseller/);
    assert.match(await pinnedRows.nth(2).innerText(), /Grup Lama/);
    assert.match(await pinnedRows.nth(2).innerText(), /Riwayat belum tersedia/);
    await page.getByRole('status').filter({ hasText: 'Sematan chat belum tersinkron' }).waitFor();
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/pinned-chat-list-${width}.png` });
    state.inboxSync = { state: 'synced', checked_at: new Date().toISOString() };
    await page.getByRole('status').filter({ hasText: 'Sematan chat belum tersinkron' }).waitFor({ state: 'hidden' });
    state.contacts[0].pinned = true; state.contacts[0].pinned_at = new Date().toISOString(); state.contacts[1].pinned = false;
    await state.emit('chat_pin');
    await contactRows.first().filter({ hasText: 'Budi Pelanggan' }).waitFor();
    assert.equal(await page.getByRole('button', { name: /^B Budi Pelanggan / }).getByRole('img', { name: 'Chat tersemat' }).count(), 1);
    await page.getByRole('button', { name: /^B Budi Pelanggan / }).click();
    const bar = page.getByRole('button', { name: 'Lihat 3 pesan tersemat', exact: true });
    await bar.waitFor();
    assert.equal(await page.locator('[data-wa-msg-id="old-pinned"]').count(), 0, 'old pin must not depend on the loaded message page');
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/pins-bar-${width}.png` });
    await bar.click();
    const dialog = page.getByRole('dialog', { name: 'Pesan tersemat' });
    await dialog.waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('.MuiDialog-container')].every(node => getComputedStyle(node).opacity === '1'), { timeout: 12000 }); 
    assert.equal(await dialog.getByRole('link', { name: 'https://example.com/pembelian' }).getAttribute('href'), 'https://example.com/pembelian');
    await dialog.getByText('Panduan checkout', { exact: true }).waitFor();
    await dialog.getByText('Pesan sudah disematkan di WhatsApp, tetapi isinya belum tersedia di riwayat yang tersimpan.', { exact: true }).waitFor();
    assert.equal(await dialog.getByText('EXPIRED_HIDDEN').count(), 0);
    assert.equal(await dialog.getByRole('button', { name: 'Lihat di chat' }).count(), 0, 'do not offer a jump to a message outside loaded history');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/pins-detail-${width}.png` });
    await page.getByRole('button', { name: 'Tutup pesan tersemat' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await state.emitUnpin();
    await bar.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Pesan tersemat', exact: true }).click();
    await dialog.getByText('Belum ada sematan yang tersimpan', { exact: true }).waitFor();
    assert.equal(state.syncRequests, 0, 'opening the pin panel must not request WhatsApp history automatically');
    await dialog.getByRole('button', { name: 'Sinkronkan riwayat', exact: true }).click();
    await dialog.getByText('Paket riwayat diterima, tetapi tidak memuat data sematan. Ini belum memastikan bahwa tidak ada sematan di WhatsApp.', { exact: true }).waitFor();
    assert.equal(state.syncRequests, 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/pins-empty-${width}.png` });
    await dialog.getByRole('button', { name: 'Tutup pesan tersemat', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    if (width < 900) await page.getByRole('button', { name: 'Kembali', exact: true }).click();
    await page.getByRole('button', { name: /^S Sari Pelanggan / }).click();
    await page.getByText('Sematan belum bisa dimuat.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
    await page.getByRole('button', { name: 'Lihat 1 pesan tersemat', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Lihat 1 pesan tersemat', exact: true }).getByText('Khusus percakapan Sari', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Lihat 1 pesan tersemat', exact: true }).click();
    await page.getByRole('button', { name: 'Lihat di chat', exact: true }).click();
    await page.getByRole('dialog', { name: 'Pesan tersemat' }).waitFor({ state: 'hidden' });
    await page.locator('[data-wa-msg-id="latest"]').waitFor();
    assert.equal(await page.getByText('Informasi pembayaran:', { exact: true }).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    assert.equal(state.aiCalls, 0); assert.equal(state.sends, 0); assert.deepEqual(errors, []);
    console.log(JSON.stringify({ width, passed: true, checks: 'profile initials, unknown contact icon, realtime chat pin order, old pinned text, media, expiry, missing source, realtime unpin, empty pin access, explicit history sync, chat scope and retry' }));
    await context.close();
  }
} finally { // Some local Chrome builds close before their automation transport settles.
  // Only stop waiting after Chrome has actually disconnected.
  let timer;
  try {
    await Promise.race([
      browser.close(),
      new Promise((resolve, reject) => {
        timer = setTimeout(() => browser.isConnected()
          ? reject(new Error("Browser cleanup timed out while still connected"))
          : resolve(), 5000);
      }),
    ]);
  } finally { clearTimeout(timer); } }

// All assertions and browser cleanup have finished; end this standalone CLI.
process.exit(0);
