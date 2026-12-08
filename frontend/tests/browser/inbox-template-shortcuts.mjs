// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

// All API calls, including sends and attachment downloads, use local fixtures.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, hasTouch: true });
const artifacts = process.env.INBOX_ARTIFACTS || '../.tmp/inbox-template-shortcuts';
await mkdir(artifacts, { recursive: true });
const errors = [];
const sent = [];
let mediaDelay = 0;
let mediaFailure = false;
let templateRows = [
  { id: 1, title: 'Salam pembuka', body: 'Halo {nama}, ada yang bisa dibantu?', sort_order: 0 },
  { id: 2, title: 'Jam operasional', body: 'Kami buka pukul 08.00–17.00.', sort_order: 1 },
  { id: 3, title: 'Katalog produk', body: 'Ini katalog untuk {nama}.', sort_order: 2, file_name: 'katalog.txt', mimetype: 'text/plain', media_type: 'document' },
];
const contacts = ['Maya Putri', 'Budi'].map((name, index) => ({
  sender: `62811111111${index}`, name, last_msg: 'Halo', last_at: '2026-10-08T08:00:00Z',
}));
page.on('pageerror', error => errors.push(error.message));
await page.route('**/api/**', async route => {
  const url = new URL(route.request().url());
  const p = url.pathname;
  if (!p.startsWith('/api/')) return route.continue();
  let data = { data: [] };
  if (p === '/api/agents') data = { data: [{ id: 1, name: 'Customer Care', ai_enabled: false }] };
  else if (p === '/api/agents-status') data = { data: { 1: 'connected' } };
  else if (p.endsWith('/status')) data = { status: 'connected' };
  else if (p.endsWith('/contacts')) data = { data: contacts };
  else if (p.endsWith('/templates')) data = { data: templateRows };
  else if (p.endsWith('/templates/3/media')) {
    if (mediaDelay) await new Promise(resolve => setTimeout(resolve, mediaDelay));
    return route.fulfill({ status: mediaFailure ? 500 : 200, contentType: 'text/plain', body: 'Katalog fixture' });
  } else if (p.endsWith('/conversation')) data = { data: [], sender: url.searchParams.get('sender'), has_more: false };
  else if (p.endsWith('/conversation-work')) data = { data: [], operators: [], current_user_id: 1, can_manage: true, sla_minutes: 15 };
  else if (p.endsWith('/send') || p.endsWith('/send-media')) { sent.push(route.request().postData()); data = { ok: true }; }
  else if (p.includes('history-sync')) data = { data: { state: 'idle' } };
  else if (p.endsWith('/brief')) data = { data: null };
  else if (p.includes('profile-picture')) return route.fulfill({ status: 404, body: '' });
  else if (p.endsWith('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
  else if (p.endsWith('/incoming-cursor')) data = { data: { cursor: 0, events: [], has_more: false } };
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
});
await page.addInitScript(() => {
  localStorage.setItem('token', 'fixture-only');
  localStorage.setItem('user', JSON.stringify({ id: 1, name: 'Admin Uji', role: 'admin' }));
  localStorage.setItem('wai_tab', 'inbox');
  localStorage.setItem('wai_agent', '1');
  localStorage.setItem('chatloop_inbox_sound', 'off');
});
const composer = page.getByRole('textbox', { name: 'Pesan WhatsApp' });
const list = page.getByRole('listbox', { name: 'Template pesan' });
const valueIs = async value => {
  await page.waitForFunction(expected => document.querySelector('textarea[aria-label="Pesan WhatsApp"]')?.value === expected, value);
};
async function openInbox() {
  await page.goto(process.env.INBOX_URL || 'http://127.0.0.1:5173/app');
  await page.getByText('Maya Putri', { exact: true }).first().click();
  await composer.waitFor();
}

try {
  await openInbox();
  await composer.fill('/');
  await list.getByRole('option').nth(2).waitFor();
  assert.equal(await list.getByRole('option').count(), 3);
  assert.equal(await composer.evaluate(input => document.activeElement === input), true);
  await page.screenshot({ path: `${artifacts}/desktop-light.png` });
  await composer.press('ArrowDown');
  await composer.press('Enter');
  await valueIs('Kami buka pukul 08.00–17.00.');
  assert.equal(sent.length, 0, 'Enter selects a template without sending it');
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/send')),
    composer.press('Enter'),
  ]);
  await valueIs('');
  assert.equal(sent.length, 1, 'the next Enter sends the prepared draft normally');

  await composer.fill('Sebelumnya /SAL');
  await list.getByRole('option').waitFor();
  assert.equal(await list.getByRole('option').count(), 1);
  await list.getByRole('option').click();
  await valueIs('Sebelumnya Halo Maya Putri, ada yang bisa dibantu?');
  await composer.fill('Awal /jam akhir');
  for (let index = 0; index < 6; index++) await composer.press('ArrowLeft');
  await list.getByRole('option').waitFor();
  await composer.press('Tab');
  await valueIs('Awal Kami buka pukul 08.00–17.00. akhir');

  for (const text of ['https://example.com/path', 'Tanggal 08/10/2026', 'Pesan biasa']) {
    await composer.fill(text);
    assert.equal(await list.count(), 0, `must not open templates for ${text}`);
  }
  await composer.fill('/tidak-ada');
  await list.getByText('Template tidak ditemukan.').waitFor();
  await composer.press('Enter');
  assert.equal(sent.length, 1);
  assert.equal(await composer.inputValue(), '/tidak-ada');
  await composer.press('Escape');
  await list.waitFor({ state: 'hidden' });
  await composer.fill('/');
  await composer.press('Escape');
  await composer.press('s');
  await list.waitFor();
  await composer.press('Backspace');
  await list.waitFor();
  assert.equal(await list.getByRole('option').count(), 3, 'editing after Escape must allow the original slash query again');
  await composer.press('Shift+Enter');
  await valueIs('/\n');
  await list.waitFor({ state: 'hidden' });

  await composer.fill('/katalog');
  await composer.press('Enter');
  const caption = page.getByRole('textbox', { name: 'Caption lampiran' });
  await caption.waitFor();
  assert.equal(await caption.inputValue(), 'Ini katalog untuk Maya Putri.');
  assert.equal(sent.length, 1, 'attachment selection must only open a preview');
  await page.getByRole('dialog').press('Escape');
  await composer.waitFor();

  await composer.fill('');
  await page.getByRole('button', { name: 'Pilih template', exact: true }).click();
  await page.getByRole('menuitem').filter({ hasText: 'Katalog produk' }).click();
  await caption.waitFor();
  assert.equal(await caption.inputValue(), 'Ini katalog untuk Maya Putri.');
  await page.getByRole('dialog').press('Escape');

  mediaDelay = 450;
  await composer.fill('/katalog');
  await composer.press('Enter');
  await composer.fill('Draft baru saat lampiran dimuat');
  await page.waitForTimeout(600);
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal(await composer.inputValue(), 'Draft baru saat lampiran dimuat');
  await composer.fill('/katalog');
  await composer.press('Enter');
  await page.getByText('Budi', { exact: true }).first().click();
  await page.waitForTimeout(600);
  assert.equal(await composer.inputValue(), '');
  assert.equal(await page.getByRole('dialog').count(), 0);
  await page.getByText('Maya Putri', { exact: true }).first().click();
  mediaDelay = 0;
  mediaFailure = true;
  await composer.fill('/katalog');
  await composer.press('Enter');
  await page.getByText('Lampiran template belum berhasil dimuat. Coba pilih lagi.').waitFor();
  assert.equal(await composer.inputValue(), '/katalog');
  assert.equal(await page.getByRole('dialog').count(), 0);
  await page.getByText('Lampiran template belum berhasil dimuat. Coba pilih lagi.').waitFor({ state: 'hidden' });
  mediaFailure = false;

  await composer.fill('/');
  await list.waitFor();
  await page.getByRole('button', { name: 'Aktifkan mode gelap', exact: true }).click();
  await composer.fill('/sal');
  await list.waitFor();
  await page.screenshot({ path: `${artifacts}/desktop-dark.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await composer.fill('/');
  await list.waitFor();
  const bounds = await list.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390, 'mobile popup fits the viewport');
  await page.screenshot({ path: `${artifacts}/mobile-dark.png` });
  await list.getByRole('option').first().tap();
  await valueIs('Halo Maya Putri, ada yang bisa dibantu?');

  templateRows = [];
  await openInbox();
  await composer.fill('/');
  await list.getByText('Belum ada template. Buat di menu Template.').waitFor();
  assert.deepEqual(errors, []);
  assert.equal(sent.length, 1);
  console.log('PASS: slash list, search, keyboard/mouse, personalization, draft preservation, attachment preview/error/cancellation, empty state, dark/mobile layout, normal send.');
} catch (error) {
  await page.screenshot({ path: `${artifacts}/failure.png` }).catch(() => {});
  console.error({ errors, screen: await page.locator('body').innerText().catch(() => '') });
  throw error;
} finally {
  await browser.close();
}
