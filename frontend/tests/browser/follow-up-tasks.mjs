// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.APP_URL || 'http://127.0.0.1:8181/app';
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });

async function fixture(page, role) {
  const agent = { id: 1, name: 'CS Penjualan', ai_enabled: true, agentic_enabled: true, permissions: { connect: true, manage_ai: true }, number: '6281111111111' };
  const state = { requests: [], token: 'context-v1', conflict: true, created: 0, tasks: [
    { id: 1, agent_id: 1, number: '6281234567890', name: 'Budi Santoso', reason: 'Melanjutkan konsultasi paket bisnis', draft: 'Halo kak, apakah sekarang waktu yang pas untuk melanjutkan?', due_at: new Date(Date.now() - 3600_000).toISOString(), status: 'pending', source: 'ai', source_text: 'Kak ingatkan besok sore ya', version: 1, outcome: '' },
  ] };
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname, method = request.method();
    state.requests.push({ path, method });
    let body = { data: [] }, code = 200;
    if (path === '/api/agents') body = { data: [agent] };
    else if (path === '/api/agents-status') body = { data: { 1: 'connected' } };
    else if (path.endsWith('/wa/status')) body = { status: 'connected', number: agent.number };
    else if (path.endsWith('/crm/contacts')) body = { data: [{ id: 4, number: '6281234567890', name: 'Budi Santoso' }], total: 1, page: 1, limit: 25, all_tags: [], stage_counts: {} };
    else if (path.endsWith('/follow-up-tasks') && method === 'GET') {
      const tomorrow = new Date(); const ymd = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
      tomorrow.setTime(Date.parse(`${ymd}T00:00:00+07:00`) + 86400_000);
      const bucket = task => ['completed', 'cancelled'].includes(task.status) ? 'done' : Date.parse(task.due_at) < tomorrow.getTime() ? 'today' : 'scheduled';
      const q = url.searchParams.get('q')?.toLowerCase() || '';
      const rows = state.tasks.filter(task => bucket(task) === (url.searchParams.get('view') || 'today') && `${task.name} ${task.number} ${task.reason}`.toLowerCase().includes(q));
      body = { data: rows, total: rows.length, page_size: 25, counts: Object.fromEntries(['today', 'scheduled', 'done'].map(view => [view, state.tasks.filter(task => bucket(task) === view).length])) };
    } else if (path.endsWith('/follow-up-tasks') && method === 'POST') {
      const input = request.postDataJSON();
      assert(input.request_id.length >= 16); assert.equal(input.number, '6281234567890');
      assert(input.reason && input.due_at);
      const task = { ...input, id: 2, agent_id: 1, status: 'pending', source: 'manual', version: 1 };
      state.tasks.push(task); state.created++; body = { data: task }; code = 201;
    } else if (/\/follow-up-tasks\/\d+$/.test(path)) {
      const task = state.tasks.find(item => item.id === Number(path.split('/').at(-1)));
      if (method === 'PUT') { Object.assign(task, request.postDataJSON(), { version: task.version + 1 }); body = { ok: true }; }
      else body = { data: task, opted_out: false, context: { context_token: state.token, messages: [{ id: 10, message: state.token === 'context-v1' ? 'Bisa dibantu pilih paket?' : 'Saya mau tanya cara pembayarannya', reply: '', from_human: false }] } };
    } else if (path.endsWith('/draft')) body = { draft: 'Halo kak, mau dibantu melanjutkan pilihan paketnya?', context_token: state.token };
    else if (/\/follow-up-tasks\/\d+\/send$/.test(path)) {
      const task = state.tasks.find(item => item.id === Number(path.split('/').at(-2)));
      const input = request.postDataJSON(); assert(input.draft && input.context_token);
      if (state.conflict) { state.conflict = false; state.token = 'context-v2'; code = 409; body = { error: 'Percakapan berubah. Muat ulang dan tinjau pesan terbaru sebelum mengirim.' }; }
      else { assert.equal(input.context_token, 'context-v2'); task.status = 'completed'; task.outcome = 'sent'; task.version++; body = { ok: true }; }
    } else if (/\/follow-up-tasks\/\d+\/finish$/.test(path)) {
      const task = state.tasks.find(item => item.id === Number(path.split('/').at(-2)));
      task.status = request.postDataJSON().action === 'cancel' ? 'cancelled' : 'completed'; task.version++; body = { ok: true };
    } else if (path.endsWith('/follow-ups')) { assert.equal(role, 'admin'); body = { data: [] }; }
    else if (path.endsWith('/agent-unread-summary')) body = { data: [] };
    await route.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.addInitScript(({ role }) => {
    localStorage.setItem('token', 'fixture-follow-up-only');
    localStorage.setItem('user', JSON.stringify({ id: 7, role, name: 'CS Andi' }));
    localStorage.setItem('wai_agent', '1'); localStorage.setItem('wai_tab', 'follow-up');
  }, { role });
  return state;
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
try {
  for (const [role, width, height] of [['admin', 1440, 1000], ['cs', 768, 900], ['cs', 390, 780], ['cs', 320, 680]]) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage(); const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const state = await fixture(page, role);
    await page.goto(base); await page.getByText('Melanjutkan konsultasi paket bisnis', { exact: true }).waitFor();
    if (role === 'cs') assert.equal(await page.getByRole('button', { name: 'Urutan otomatis', exact: true }).count(), 0);
    if (screenshots) await page.screenshot({ path: `${screenshots}/followup-${role}-${width}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Tinjau pesan', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('Bisa dibantu pilih paket?', { exact: false }).waitFor();
    const send = dialog.getByRole('button', { name: 'Kirim sekarang', exact: true });
    assert(await send.isDisabled());
    await dialog.getByRole('button', { name: 'Susun dengan AI', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('textarea[aria-label="Draf pesan tindak lanjut"]')?.value.includes('pilihan paketnya'));
    await dialog.getByRole('checkbox').check(); await send.click();
    await dialog.getByText('Percakapan berubah.', { exact: false }).waitFor();
    assert(await send.isDisabled());
    await dialog.getByRole('button', { name: 'Muat ulang', exact: true }).click();
    await dialog.getByText('Saya mau tanya cara pembayarannya', { exact: false }).waitFor();
    if (screenshots) await page.screenshot({ path: `${screenshots}/followup-review-${width}.png` });
    await dialog.getByRole('checkbox').check(); await send.click();
    await page.getByText('Pesan terkirim. Tindak lanjut masuk daftar Selesai.', { exact: true }).waitFor();
    await page.getByRole('tab', { name: /^Selesai/ }).click();
    await page.getByText('Pesan terkirim', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Tambah pengingat', exact: true }).click();
    await page.getByRole('combobox', { name: 'Pelanggan', exact: true }).fill('081234567890');
    await page.getByRole('textbox', { name: 'Tujuan tindak lanjut', exact: true }).fill('Membantu pelanggan menyelesaikan pembelian');
    await page.getByRole('button', { name: 'Simpan pengingat', exact: true }).click();
    await page.getByText('Pengingat tersimpan.', { exact: false }).waitFor();
    assert.equal(state.created, 1);
    if (role === 'admin') { await page.getByRole('button', { name: 'Urutan otomatis', exact: true }).click(); await page.getByText('Follow-up Otomatis', { exact: true }).waitFor(); }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `overflow ${width}`);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ role, width, passed: true, flow: 'review -> reject stale context -> reload -> send -> done -> create' }));
    await context.close();
  }
} finally { await browser.close(); }
