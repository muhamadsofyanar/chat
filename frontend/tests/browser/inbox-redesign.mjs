// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

// All API requests use synthetic fixtures. Never send to a real WA recipient.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const diagnostics = [];
page.on('console', message => { if (message.type() === 'error') diagnostics.push(message.text()); });
page.on('requestfailed', request => diagnostics.push(`${request.method()} ${request.url()} ${request.failure()?.errorText}`));
const artifacts = process.env.INBOX_ARTIFACTS || '../.tmp/inbox-redesign';
await mkdir(artifacts, { recursive: true });
const sender = '628111111111';
const agents = [{ id: 1, name: 'Customer Care', ai_enabled: false }, { id: 2, name: 'Penjualan', ai_enabled: false }];
const rich = [
  { media_type: 'document', file_name: 'halobumil-admin-v2.apk' },
  { media_type: 'image' },
  { message: 'Halo *Maya*! Ada lead baru dari campaign *September*.\n\nCustomer sudah diarahkan ke WhatsApp kamu. Segera follow up! 💬\n\nSaat deal *closing*, balas pesan ini:\n*CLOSING [nomor WA customer]*\n_Contoh: CLOSING 628812345678_\n\nhttps://example.com/dashboard/leads/485' },
  { reply: 'Baik, saya bantu cek ya.', from_human: true },
];
const messages = [...Array.from({ length: 245 }, (_, i) => ({ message: `Riwayat percakapan ${i + 1}` })), ...rich].map((row, i) => ({
  id: i + 1, sender, message: '', reply: '', from_human: false, media_type: '',
  wa_msg_id: `fixture-${i + 1}`, delivery_status: 'read', media_available: false, media_downloadable: true,
  created_at: new Date(Date.UTC(2026, 8, 28, 8, i)).toISOString(), ...row,
}));
const contacts = [{ sender, name: 'Maya Putri', profile_name: 'Profil berbeda', last_msg: 'Baik, saya bantu cek ya.', last_at: messages.at(-1).created_at, unread_count: 2 },
  { sender: '628222222222', name: '', profile_name: 'Jangan tampilkan profil', last_msg: 'Halo, saya ingin bertanya.', last_at: messages[0].created_at }];
await page.route('**/api/**', async route => {
  const { pathname: p } = new URL(route.request().url());
  // Vite source modules can also contain a directory named api.
  if (!p.startsWith('/api/')) return route.continue();
  let data = { data: [] };
  if (p === '/api/agents') data = { data: agents };
  else if (p === '/api/agents-status') data = { data: { 1: 'connected', 2: 'connected' } };
  else if (p.endsWith('/status')) data = { status: 'connected' };
  else if (p.endsWith('/contacts')) data = { data: contacts };
  else if (p.endsWith('/conversation')) data = { data: messages, sender, has_more: false, media_token: 'fixture-only' };
  else if (p.endsWith('/conversation-work')) data = { data: [], operators: [], current_user_id: 1, can_manage: true, sla_minutes: 15 };
  else if (p.includes('history-sync')) data = { data: { state: 'idle' } };
  else if (p.endsWith('/brief')) data = { data: null };
  else if (p.endsWith('/link-preview')) data = { data: { url: 'https://example.com/dashboard/leads/485', title: 'Dashboard pelanggan dan campaign', description: 'Lihat informasi lead dan tindak lanjut pelanggan.', site_name: 'EXAMPLE.COM' } };
  else if (p.includes('profile-picture')) return route.fulfill({ status: 404, body: '' });
  else if (p.includes('/media/')) return route.fulfill({ status: 410, contentType: 'application/json', body: JSON.stringify({ error: 'Media lama sudah tidak tersedia di WhatsApp.' }) });
  else if (p.endsWith('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
  else if (p.endsWith('/incoming-cursor')) data = { data: { cursor: 0, events: [], has_more: false } };
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
});

async function bottomDistance() {
  return page.locator('[data-local-message-id]').last().evaluate(row => {
    let scroll = row.parentElement;
    while (scroll && getComputedStyle(scroll).overflowY !== 'auto') scroll = scroll.parentElement;
    return scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight;
  });
}

try {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'fixture-only'); localStorage.setItem('user', JSON.stringify({ id: 1, name: 'Admin Uji', role: 'admin' }));
    localStorage.setItem('wai_tab', 'inbox'); localStorage.setItem('wai_agent', '1');
    localStorage.setItem('chatloop_inbox_sound', 'off'); localStorage.setItem('chatloop_sidebar_collapsed', 'false');
  });
  await page.goto(process.env.INBOX_URL || 'http://127.0.0.1:5173/app');
  await page.getByText('Maya Putri', { exact: true }).first().click();
  const composer = page.getByRole('textbox', { name: 'Pesan WhatsApp' });
  await composer.waitFor();
  await page.getByText('Baik, saya bantu cek ya.', { exact: true }).last().waitFor();
  await page.waitForTimeout(800);
  const sidebar = page.getByRole('complementary', { name: 'Navigasi dashboard' });
  assert.equal(await sidebar.getAttribute('data-collapsed'), 'true');
  assert.equal(Math.round((await sidebar.boundingBox()).width), 72);
  assert.equal(await page.getByText('Jangan tampilkan profil', { exact: true }).count(), 0);
  assert.ok(await page.getByText('+628222222222', { exact: true }).count());
  assert.ok(await bottomDistance() < 6, 'initial history must anchor to bottom');
  assert.ok(await page.locator('[data-local-message-id]').count() < messages.length, 'long history should remain virtualized');
  await composer.fill('Baris satu\nBaris dua\nBaris tiga\nBaris empat');
  await page.waitForTimeout(250);
  assert.ok((await composer.boundingBox()).height > 80, 'composer should grow with new lines');
  const attach = await page.getByRole('button', { name: 'Lampirkan foto, video, audio, atau dokumen' }).boundingBox();
  const input = await composer.boundingBox();
  assert.ok(Math.abs(attach.y + attach.height / 2 - input.y - input.height / 2) < 3, 'controls should stay vertically centered');
  assert.ok(await bottomDistance() < 6, 'composer resizing must keep the last message visible');
  await composer.fill(''); await page.waitForTimeout(150);
  await page.getByRole('link', { name: 'Unduh halobumil-admin-v2.apk' }).scrollIntoViewIfNeeded();
  await page.getByText('Media tidak tersedia', { exact: true }).waitFor();
  const failedMedia = await page.getByText('Media tidak tersedia', { exact: true }).locator('..').boundingBox();
  assert.ok(failedMedia.height < 145, 'unavailable media should use a compact card');
  await page.screenshot({ path: `${artifacts}/desktop-light.png` });
  await page.getByRole('button', { name: 'Aktifkan mode gelap', exact: true }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  assert.equal(await page.evaluate(() => localStorage.getItem('chatloop_theme')), 'dark');
  await page.screenshot({ path: `${artifacts}/desktop-dark.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText('Maya Putri', { exact: true }).first().click();
  await composer.waitFor();
  await composer.fill('Baris satu\nBaris dua\nBaris tiga'); await page.waitForTimeout(250);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'mobile should not overflow horizontally');
  await page.screenshot({ path: `${artifacts}/mobile-dark.png` });
  await page.reload();
  await page.getByText('Maya Putri', { exact: true }).first().click(); await composer.waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'theme should persist on reload');
  assert.deepEqual(errors, []);
  console.log('PASS: full viewport, icon sidebar, saved names, virtual history, multiline alignment, media cards, dark persistence, mobile.');
} catch (error) {
  await page.screenshot({ path: `${artifacts}/failure.png` }).catch(() => {});
  console.error({ errors, diagnostics, screen: await page.locator('body').innerText().catch(() => '') });
  throw error;
} finally { await browser.close(); }
