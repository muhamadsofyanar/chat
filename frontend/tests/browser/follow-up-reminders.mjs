// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.APP_URL || 'http://127.0.0.1:8181/app';
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
try {
 for (const width of (process.env.TEST_WIDTH ? [Number(process.env.TEST_WIDTH)] : [1440, 768, 390, 320])) {
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  const now = new Date().toISOString();
  const task = { id: 42, agent_id: 2, agent_name: 'CS Budi', assigned_user_id: 7, assigned_name: 'Andi', number: '6281234567890', name: 'Edi Santoso', reason: 'Membantu melanjutkan pembelian paket bisnis', due_at: new Date(Date.now() - 10 * 60000).toISOString(), status: 'pending', draft: 'Halo kak, boleh dilanjutkan?', version: 1 };
  const agents = [1, 2].map(id => ({ id, name: id === 1 ? 'CS Utama' : 'CS Budi', ai_enabled: true, permissions: { connect: true, manage_ai: true }, number: `628111111111${id}` }));
  const state = { claimed: false, snoozed: false, claims: 0, sends: 0, finishes: 0, error: false, settings: { enabled: false, number: '', dashboard_url: '' } };
  const errors = [];
  await context.addInitScript(() => {
   localStorage.setItem('token', 'fixture-reminders-no-external-access');
   localStorage.setItem('user', JSON.stringify({ id: 7, role: 'admin', name: 'Andi' }));
   if (!localStorage.getItem('wai_tab')) localStorage.setItem('wai_tab', 'dashboard');
   localStorage.setItem('wai_agent', '1'); localStorage.setItem('chatloop_inbox_sound', 'off');
  });
  await context.route('**/api/**', async route => {
   const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
   let body = { data: [] }, status = 200;
   if (path === '/api/agents') body = { data: agents };
   else if (path === '/api/agents-status') body = { data: { 1: 'connected', 2: 'disconnected' } }; // Reminders include offline workspaces.
   else if (path.endsWith('/wa/status')) body = { status: 'connected', number: agents[0].number };
   else if (path === '/api/follow-up-reminders') {
    body = { data: [task], due_count: 1, next: null, notification_ids: !state.claimed && !state.snoozed ? [42] : [], server_now: now };
    if (state.error) { status = 503; body = { error: 'Pengingat belum bisa dimuat.' }; }
   } else if (path === '/api/follow-up-reminders/claim') {
    assert.deepEqual(req.postDataJSON().ids, [42]);
    const accepted = !state.claimed && !state.snoozed;
    if (accepted) { state.claimed = true; state.claims++; }
    body = { data: accepted ? [task] : [] };
   } else if (path.endsWith('/42/snooze')) { state.snoozed = true; state.claimed = false; body = { snoozed_until: new Date(Date.now() + 900000).toISOString() }; }
   else if (path.endsWith('/follow-up-tasks/42')) { assert(path.includes('/agents/2/')); body = { data: task, opted_out: false, context: { context_token: 'fixture-context', messages: [{ id: 1, message: 'Hubungi saya sore ya', reply: '' }] } }; }
   else if (path.endsWith('/crm/contacts')) body = { data: [{ id: 1, number: task.number, name: task.name }], total: 1, page: 1, all_tags: [], stage_counts: {} };
   else if (path.endsWith('/follow-up-tasks')) body = { data: [task], total: 1, page_size: 25, counts: { today: 1, scheduled: 0, done: 0 }, server_now: now };
   else if (path.endsWith('/follow-up-notifications')) {
    if (method === 'PUT') state.settings = req.postDataJSON();
    body = { settings: state.settings, latest: null };
   } else if (path.endsWith('/send')) state.sends++;
   else if (path.endsWith('/finish')) state.finishes++;
   await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  const card = page.getByTestId('follow-up-reminder-card');
  await card.getByText('1 tindak lanjut menunggu', { exact: true }).waitFor();
  await page.getByTestId('follow-up-toast').waitFor();
  const initialDue = task.due_at;
  await page.getByTestId('follow-up-toast').getByRole('button', { name: 'Ingatkan 15 menit lagi' }).click();
  await page.getByText('Notifikasi ditunda 15 menit.', { exact: false }).waitFor();
  assert(state.snoozed); assert.equal(task.due_at, initialDue);
  await card.getByText('1 tindak lanjut menunggu', { exact: true }).waitFor();
  await page.reload(); await card.waitFor();
  assert.equal(await page.getByTestId('follow-up-toast').count(), 0);
  state.snoozed = false;
  await page.reload(); await page.getByTestId('follow-up-toast').waitFor();
  assert.equal(state.claims, 2);
  await page.getByTestId('follow-up-toast').getByRole('button', { name: 'Tinjau pesan', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Hubungi saya sore ya', { exact: false }).waitFor();
  assert(await dialog.getByRole('button', { name: 'Kirim sekarang', exact: true }).isDisabled());
  await page.keyboard.press('Escape');
  const tab2 = await context.newPage(); await tab2.goto(base); await tab2.getByTestId('follow-up-reminder-card').waitFor();
  assert.equal(await tab2.getByTestId('follow-up-toast').count(), 0); assert.equal(state.claims, 2);
  await tab2.close(); await page.bringToFront();
  if (width < 1200) await page.getByRole('button', { name: 'Buka menu', exact: true }).click();
  const followup = page.getByRole('button', { name: 'Follow-up', exact: true });
  assert.match(await followup.innerText(), /1/);
  await followup.click();
  await page.getByRole('button', { name: 'Atur notifikasi', exact: true }).click();
  await page.getByText('Jika belum ditangani 5 menit', { exact: false }).waitFor();
  const toggle = page.getByRole('switch', { name: 'Kirim pengingat ke WhatsApp CS' });
  assert.equal(await toggle.isChecked(), false);
  await toggle.check();
  await page.getByRole('textbox', { name: /^Nomor WhatsApp khusus tim CS/ }).fill('6289999999999');
  await page.getByRole('button', { name: 'Simpan notifikasi', exact: true }).click();
  await page.getByText('Pengaturan tersimpan.', { exact: false }).waitFor();
  assert.equal(state.settings.enabled, true);
  // A due occurrence is notified while the operator is on a different menu.
  state.claimed = false;
  await page.reload(); await page.getByTestId('follow-up-toast').waitFor();
  assert.equal(state.claims, 3);
  await page.getByTestId('follow-up-toast').getByRole('button', { name: 'Tutup', exact: true }).click();
  await page.getByRole('button', { name: 'Atur notifikasi', exact: true }).click();
  await page.waitForTimeout(350); // Capture the expanded panel after the Collapse transition.
  if (screenshots) await page.screenshot({ path: `${screenshots}/reminder-settings-${width}.png`, fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `overflow ${width}`);
  await page.evaluate(() => localStorage.setItem('wai_tab', 'dashboard'));
  await page.reload(); await card.waitFor();
  if (screenshots) await page.screenshot({ path: `${screenshots}/reminder-dashboard-${width}.png`, fullPage: true });
  state.error = true;
  await page.reload(); await page.getByText('Jumlah pengingat belum bisa diperiksa.', { exact: true }).waitFor();
  assert.equal(await page.getByText('Tidak ada tindak lanjut yang terlambat', { exact: true }).count(), 0);
  assert.equal(state.sends, 0); assert.equal(state.finishes, 0); assert.deepEqual(errors, []);
  console.log(JSON.stringify({ width, passed: true, claims: state.claims, sends: 0, scope: 'dashboard, global toast, sidebar, snooze, cross-tab, correct workspace, opt-in settings, errors' }));
  await context.close();
 }
} finally { await browser.close(); }
