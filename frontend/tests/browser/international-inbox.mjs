// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

// Every API request is fulfilled locally, including sends and typing presence.
// The fixture never contacts WhatsApp or saves records to the user's database.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
const sent = [];
page.on('pageerror', error => errors.push(error.message));
const contacts = [
  { sender: '819012345678', name: '', profile_name: 'Do not show profile', last_msg: 'Pesan dari Jepang', last_at: '2026-09-28T08:00:00Z' },
  { sender: '8613123456789', name: 'Wei', profile_name: 'Different profile', last_msg: 'Pesan dari China', last_at: '2026-09-28T07:00:00Z' },
];
const message = sender => ({ id: 1, agent_id: 1, sender, message: `Riwayat +${sender}`, reply: '', wa_msg_id: 'international-fixture', created_at: '2026-09-28T08:00:00Z' });
await page.route('**/api/**', async route => {
  const url = new URL(route.request().url());
  const p = url.pathname;
  if (!p.startsWith('/api/')) return route.continue();
  let data = { data: [] };
  if (p === '/api/agents') data = { data: [{ id: 1, name: 'CS Internasional', number: '6581234567', ai_enabled: false }] };
  else if (p === '/api/agents-status') data = { data: { 1: 'connected' } };
  else if (p.endsWith('/status')) data = { status: 'connected' };
  else if (p.endsWith('/contacts')) data = { data: contacts };
  else if (p.endsWith('/conversation')) {
    const sender = url.searchParams.get('sender');
    data = { data: [message(sender)], sender, has_more: false, media_token: 'fixture-only' };
  } else if (p.endsWith('/conversation-work')) data = { data: [], operators: [], current_user_id: 1, can_manage: true, sla_minutes: 15 };
  else if (p.endsWith('/send')) {
    const body = route.request().postDataJSON();
    sent.push(body);
    data = { ok: true, message: { ...message(body.to), id: 2, message: '', reply: body.message, from_human: true, wa_msg_id: 'simulated-send' } };
  } else if (p.includes('history-sync')) data = { data: { state: 'idle' } };
  else if (p.endsWith('/brief')) data = { data: null };
  else if (p.includes('profile-picture')) return route.fulfill({ status: 404, body: '' });
  else if (p.endsWith('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
  else if (p.endsWith('/incoming-cursor')) data = { data: { cursor: 0, events: [], has_more: false } };
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
});

try {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'fixture-only');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: 'Admin Uji', role: 'admin' }));
    localStorage.setItem('wai_tab', 'inbox'); localStorage.setItem('wai_agent', '1');
    localStorage.setItem('chatloop_inbox_sound', 'off'); localStorage.setItem('chatloop_theme', 'dark');
  });
  await page.goto(process.env.INBOX_URL || 'http://127.0.0.1:4187/app');
  await page.getByText('+819012345678', { exact: true }).first().click();
  const composer = page.getByRole('textbox', { name: 'Pesan WhatsApp' });
  await composer.waitFor();
  assert.equal(await page.getByText('Do not show profile', { exact: true }).count(), 0);
  await page.getByText('Riwayat +819012345678', { exact: true }).waitFor();
  const search = page.getByPlaceholder('Cari atau mulai chat baru');
  for (const query of ['+81 90 1234 5678', '00819012345678']) {
    await search.fill(query);
    await page.waitForTimeout(150);
    assert.ok(await page.getByText('Pesan dari Jepang', { exact: true }).isVisible(), `search failed for ${query}`);
    assert.equal(await page.getByText('Pesan dari China', { exact: true }).count(), 0);
  }
  await composer.fill('Simulasi nomor internasional');
  await composer.press('Enter');
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Pesan WhatsApp"]')?.value === '');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, '819012345678');
  await search.fill('+86 131 2345 6789');
  await page.getByText('Wei', { exact: true }).first().click();
  await page.getByText('Riwayat +8613123456789', { exact: true }).waitFor();
  assert.equal(await page.getByText('Different profile', { exact: true }).count(), 0);
  const artifacts = process.env.INBOX_ARTIFACTS || '../.tmp/international-inbox';
  await mkdir(artifacts, { recursive: true });
  await page.screenshot({ path: `${artifacts}/dark.png` });
  assert.deepEqual(errors, []);
  console.log('PASS: international Inbox search, saved-name/number fallback, history, dark mode and simulated send');
} finally {
  await browser.close();
}
