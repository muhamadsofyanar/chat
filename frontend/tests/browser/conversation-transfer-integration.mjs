// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { base, sender, accounts } = JSON.parse(readFileSync(0, 'utf8'));
assert(['127.0.0.1', 'localhost'].includes(new URL(base).hostname), 'isolated API must be local');
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const errors = [], pages = [];
const api = async (account, path, method = 'GET', body) => {
  const r = await fetch(`${base}/api${path}`, { method, headers: { Authorization: `Bearer ${accounts[account].token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
};
const customer = page => page.getByRole('button', { name: /^P Pelanggan Uji Transfer / });
const filter = async (page, label) => {
  await page.getByRole('combobox', { name: 'Penanganan chat' }).click();
  await page.getByRole('option', { name: new RegExp(`^${label}`) }).click();
};
const transfer = async (page, label, queue = false) => {
  await page.getByRole('button', { name: 'Transfer', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Transfer percakapan' });
  await dialog.getByRole('combobox', { name: 'CS tujuan' }).click();
  await page.getByRole('option', { name: label, exact: true }).click();
  await dialog.getByRole('button', { name: queue ? 'Kembalikan ke antrean' : 'Transfer ke CS', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
};
const queue = async account => (await api(account, '/agents/3/conversation-work')).body;
try {
  for (const account of accounts) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(({ token, user }) => {
      localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user));
      localStorage.setItem('wai_agent', '3'); localStorage.setItem('wai_tab', 'inbox');
    }, account);
    await page.goto(`${base}/app`);
    await page.getByPlaceholder('Cari atau mulai chat baru').waitFor();
    pages.push(page);
  }
  const [admin, cs] = pages;
  assert.equal((await api(1, '/agents/1/conversation-work')).status, 404, 'CS must not see another number');
  assert.deepEqual((await api(0, '/agents/1/conversation-work')).body.operators.map(x => x.id), [1], 'separate number must not offer CS without access');
  const initial = await queue(0);
  assert.equal(initial.data[0].assigned_user_id, 1);
  assert.deepEqual(new Set(initial.operators.map(x => x.id)), new Set([1, 2]));
  await filter(admin, 'Chat Saya'); await filter(cs, 'Chat Saya');
  await customer(admin).waitFor();
  await customer(cs).waitFor({ state: 'hidden' });
  await customer(admin).click();
  const started = Date.now();
  await transfer(admin, 'budi');
  // This must arrive before the 15-second fallback poll, through the real SSE.
  await customer(cs).waitFor({ timeout: 8000 });
  const recipientLatencyMS = Date.now() - started;
  await customer(admin).waitFor({ state: 'hidden' });
  await customer(cs).click();
  await cs.locator('[data-wa-msg-id="internal-transfer-message"]').getByText('Percakapan khusus pengujian transfer.', { exact: true }).waitFor();
  assert.equal(await cs.getByPlaceholder('Ketik pesan').isEnabled(), true);
  const assigned = await queue(1);
  assert.equal(assigned.current_user_id, 2);
  assert.equal(assigned.data[0].assigned_user_id, 2);
  assert.equal(assigned.data[0].due_at, initial.data[0].due_at, 'transfer must preserve SLA');
  await filter(admin, 'Semua percakapan'); await customer(admin).click();
  assert.equal(await admin.getByPlaceholder('Ketik pesan').isDisabled(), true, 'old owner must not reply');
  const rejected = await api(0, '/agents/3/send', 'POST', { to: sender, message: 'MUST_NOT_SEND' });
  assert.equal(rejected.status, 409, 'real send endpoint must reject previous owner');
  assert.equal((await api(0, `/agents/3/conversation-work/${sender}`, 'POST', { action: 'transfer', assigned_user_id: 1, version: 1 })).status, 409, 'stale transfer must not override current owner');
  if (screenshots) {
    await admin.screenshot({ path: `${screenshots}/transfer-admin-after.png` });
    await cs.screenshot({ path: `${screenshots}/transfer-cs-received.png` });
  }
  await transfer(cs, 'Super Admin');
  await customer(cs).waitFor({ state: 'hidden' });
  await admin.getByPlaceholder('Ketik pesan').waitFor();
  await admin.waitForFunction(() => {
    const input = document.querySelector('textarea[placeholder="Ketik pesan"]');
    return input && !input.matches(':disabled');
  });
  assert.equal((await queue(0)).data[0].assigned_user_id, 1);
  await transfer(admin, 'Kembalikan ke antrean', true);
  await filter(cs, 'Belum ditangani'); await customer(cs).waitFor(); await customer(cs).click();
  await cs.getByRole('button', { name: 'Ambil chat', exact: true }).click();
  await cs.getByRole('button', { name: 'Ambil chat', exact: true }).waitFor({ state: 'hidden' });
  assert.equal((await queue(1)).data[0].assigned_user_id, 2);
  await cs.getByRole('button', { name: 'Tandai selesai', exact: true }).click();
  await cs.getByRole('region', { name: 'Penanganan percakapan', exact: true }).getByRole('button', { name: 'Buka kembali', exact: true }).waitFor();
  const resolvedBrief = (await api(1, `/agents/3/conversation/brief?sender=${sender}`)).body.data;
  assert.equal(resolvedBrief.current_state, 'Percakapan selesai');
  assert.equal(resolvedBrief.waiting_for, 'none');
  assert.deepEqual(resolvedBrief.open_items, []);
  await cs.getByRole('button', { name: 'Buka ringkasan', exact: true }).click();
  await cs.getByRole('region', { name: 'Ringkasan percakapan', exact: true }).getByText('Penanganan telah ditandai selesai oleh CS. Riwayat percakapan tetap tersedia.', { exact: true }).waitFor();
  await filter(cs, 'Selesai'); await customer(cs).waitFor();
  const final = (await queue(1)).data[0];
  assert.equal(final.status, 'resolved'); assert.equal(final.assigned_user_id, 0);
  const history = (await api(1, `/agents/3/conversation?sender=${sender}`)).body;
  assert.equal(history.data.length, 1); assert.equal(history.data[0].wa_msg_id, 'internal-transfer-message');
  for (const page of pages) assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ passed: true, recipientLatencyMS, checks: ['two authenticated accounts', 'actual API and database', 'SSE delivery', 'Chat Saya moves between owners', 'same number and history', 'old owner send rejected', 'CS transfer back', 'queue and claim', 'resolve releases handoff', 'foreign number denied', 'SLA preserved'], realWhatsAppSends: 0, aiCalls: 0 }));
} finally {
  let timer;
  try { await Promise.race([browser.close(), new Promise((resolve, reject) => { timer = setTimeout(() => browser.isConnected() ? reject(Error('browser close timed out')) : resolve(), 5000); })]); }
  finally { clearTimeout(timer); }
}
process.exit(0);
