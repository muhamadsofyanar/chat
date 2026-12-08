// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = (process.env.APP_URL || 'http://127.0.0.1:8181').replace(/\/app.*$/, '');
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });
const videoPath = fileURLToPath(new URL('../../../backend/services/testdata/status/video.mp4', import.meta.url));

async function setup(page) {
  const now = new Date().toISOString();
  const state = { connected: true, failCreate: false, cancelConflict: false, calls: [], items: [
    { id: 11, text: 'Status terjadwal', media_type: '', status: 'scheduled', run_at: new Date(Date.now()+3600000).toISOString(), created_at: now },
    { id: 12, text: 'Promo minggu ini\nhttps://example.com/promo', media_type: 'image', status: 'done', run_at: now, updated_at: now, created_at: now },
    { id: 13, text: 'Video produk', media_type: 'video', status: 'interrupted', error: 'Periksa Status WhatsApp sebelum mengirim ulang.', run_at: now, created_at: now },
  ] };
  await page.addInitScript(() => { localStorage.setItem('token', 'fixture'); localStorage.setItem('user', JSON.stringify({ id: 7, name: 'Admin Fixture', role: 'admin' })); localStorage.setItem('wai_tab', 'status'); localStorage.setItem('wai_agent', '1'); });
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    let status = 200, data = { data: [] };
    if (path === '/api/agents') data = { data: [{ id: 1, name: 'CS Utama', number: '6280000000000', ai_enabled: true }] };
    else if (path === '/api/agents-status') data = { data: { 1: state.connected ? 'connected' : 'disconnected' } };
    else if (path.endsWith('/wa/status')) data = { status: state.connected ? 'connected' : 'disconnected' };
    else if (path.endsWith('/statuses')) data = { data: state.items };
    else if (path.endsWith('/status') && request.method() === 'POST') {
      const body = request.postDataBuffer().toString('utf8');
      const field = name => (body.match(new RegExp(`name="${name}"\\r\\n\\r\\n([\\s\\S]*?)\\r\\n--`))?.[1] || '').replace(/\r\n/g, '\n');
      state.calls.push({ body, text: field('text'), runAt: field('run_at') });
      status = state.failCreate ? 500 : 202;
      if (state.failCreate) data = { error: 'Media belum berhasil disimpan. Coba unggah ulang.' };
      else {
        const item = { id: 100 + state.calls.length, text: field('text'), media_type: body.includes('filename="video.mp4"') ? 'video' : body.includes('name="file"') ? 'image' : '', status: 'scheduled', run_at: field('run_at') || new Date().toISOString(), created_at: new Date().toISOString() };
        state.items.unshift(item); data = { data: item };
      }
    } else if (/\/status\/\d+$/.test(path) && request.method() === 'DELETE') {
      const item = state.items.find(s => s.id === Number(path.split('/').at(-1)));
      status = state.cancelConflict ? 409 : 200;
      if (item) item.status = state.cancelConflict ? 'running' : 'cancelled';
      data = state.cancelConflict ? { error: 'Status sudah diproses atau tidak tersedia. Muat ulang riwayat untuk memeriksa hasilnya.' } : { ok: true };
    } else if (path.includes('unread')) data = { data: [], total_unread: 0, total_needs_human: 0 };
    else if (path.includes('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  });
  return state;
}
async function fit(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'page overflow');
  for (const selector of ['main', 'form', '[aria-label="Jadwal dan riwayat status"]']) {
    assert.equal(await page.locator(selector).last().evaluate(n => n.scrollWidth > n.clientWidth + 1), false, `${selector} overflow`);
  }
}
async function confirm(page) { await page.getByRole('button', { name: 'Ya', exact: true }).click(); }
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
try {
  for (const width of [1440, 1024, 768, 390, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 }, timezoneId: 'Asia/Jakarta', reducedMotion: 'reduce' });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const state = await setup(page);
    await page.goto(`${base}/app`);
    const form = page.getByRole('form', { name: 'Form status' });
    await form.getByRole('button', { name: 'Posting status', exact: true }).waitFor();
    await fit(page);
    if (screenshots) await page.screenshot({ path: `${screenshots}/status-${width}.png`, fullPage: true, animations: 'disabled' });
    if (![1440, 390].includes(width)) {
      await form.getByRole('button', { name: 'Video', exact: true }).click();
      await form.locator('input[type=file]').setInputFiles(videoPath);
      await page.getByRole('region', { name: 'Pratinjau status' }).locator('video').waitFor();
      await fit(page); assert.deepEqual(errors, []); await page.close();
      console.log(JSON.stringify({ width, layout: 'passed' })); continue;
    }
    await form.getByRole('button', { name: 'Posting status', exact: true }).click();
    await form.getByText('Isi teks atau tautan terlebih dahulu.', { exact: true }).waitFor();
    assert.equal(state.calls.length, 0);
    await form.getByLabel('Teks status', { exact: true }).fill('Promo');
    await form.getByLabel('Teks status', { exact: true }).evaluate(input => input.setSelectionRange(0, 5));
    await form.getByRole('button', { name: 'Bold', exact: true }).click();
    assert.equal(await form.getByLabel('Teks status', { exact: true }).inputValue(), '*Promo*');
    await form.getByLabel('Teks status', { exact: true }).fill('');
    await form.getByLabel('Tautan (opsional)', { exact: true }).fill('javascript:alert(1)');
    await form.getByRole('button', { name: 'Posting status', exact: true }).click();
    assert.equal(state.calls.length, 0);
    await form.getByLabel('Tautan (opsional)', { exact: true }).fill('https://example.com/beli?paket=a&ref=wa#harga');
    await form.evaluate(node => { node.requestSubmit(); node.requestSubmit(); });
    await confirm(page);
    await page.getByRole('article', { name: 'Status 101', exact: true }).waitFor();
    assert.equal(state.calls.length, 1, 'double submit');
    assert.equal(state.calls[0].text, 'https://example.com/beli?paket=a&ref=wa#harga');
    await page.getByRole('article', { name: 'Status 101', exact: true }).getByText('Menunggu giliran', { exact: true }).waitFor();
    state.items[0].status = 'done'; state.items[0].updated_at = new Date().toISOString();
    await page.getByRole('article', { name: 'Status 101', exact: true }).getByText('Terposting', { exact: true }).waitFor({ timeout: 12000 });
    // Scheduled photo + caption + URL. The local date input must become a UTC instant.
    await form.getByRole('button', { name: 'Foto', exact: true }).click();
    const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width=160; c.height=120; const g=c.getContext('2d'); g.fillStyle='#128c7e'; g.fillRect(0,0,160,120); return c.toDataURL('image/png').split(',')[1]; });
    await form.locator('input[type=file]').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(png,'base64') });
    await form.getByLabel('Caption (opsional)', { exact: true }).fill('Promo foto 👋');
    await form.getByLabel('Tautan (opsional)', { exact: true }).fill('https://example.com/promo?a=1&b=2');
    await form.getByRole('button', { name: 'Jadwalkan', exact: true }).click();
    await form.getByLabel('Tanggal & waktu', { exact: true }).fill('2020-01-01T10:00');
    await form.getByRole('button', { name: 'Simpan jadwal', exact: true }).click();
    await form.getByText('Pilih tanggal dan waktu di masa depan.', { exact: true }).waitFor();
    assert.equal(state.calls.length, 1);
    const local = await page.evaluate(() => { const d=new Date(Date.now()+3600000); const p=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; });
    const expectedISO = await page.evaluate(value => new Date(value).toISOString(), local);
    await form.getByLabel('Tanggal & waktu', { exact: true }).fill(local);
    await form.getByRole('button', { name: 'Simpan jadwal', exact: true }).click(); await confirm(page);
    await page.getByRole('article', { name: 'Status 102', exact: true }).waitFor();
    assert.equal(state.calls[1].text, 'Promo foto 👋\n\nhttps://example.com/promo?a=1&b=2');
    assert.equal(state.calls[1].runAt, expectedISO);
    assert.ok(state.calls[1].body.includes('filename="foto.png"'));
    // File limits + playable MP4, no silent conversion to an image request.
    await form.getByRole('button', { name: 'Video', exact: true }).click();
    await form.locator('input[type=file]').setInputFiles({ name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('invalid') });
    await form.getByText('Pilih video MP4 dengan format H.264/AAC.', { exact: true }).waitFor();
    await form.locator('input[type=file]').setInputFiles(videoPath);
    await page.locator('video').evaluate(video => video.readyState >= 1 ? Promise.resolve() : new Promise(resolve => video.addEventListener('loadedmetadata', resolve, { once: true })));
    await form.getByLabel('Caption (opsional)', { exact: true }).fill('Video produk terbaru');
    await form.getByLabel('Tautan (opsional)', { exact: true }).fill('https://example.com/video');
    state.failCreate = true;
    await form.getByRole('button', { name: 'Simpan jadwal', exact: true }).click(); await confirm(page);
    await form.getByText('Media belum berhasil disimpan. Coba unggah ulang.', { exact: true }).waitFor();
    assert.equal(await form.getByLabel('Caption (opsional)', { exact: true }).inputValue(), 'Video produk terbaru');
    assert.ok(await form.getByText('video.mp4', { exact: true }).isVisible());
    state.failCreate = false;
    await form.getByRole('button', { name: 'Simpan jadwal', exact: true }).click(); await confirm(page);
    await page.getByRole('article', { name: 'Status 104', exact: true }).waitFor();
    assert.ok(state.calls[3].body.includes('filename="video.mp4"'));
    assert.equal(state.calls[3].text, 'Video produk terbaru\n\nhttps://example.com/video');
    state.cancelConflict = true;
    await page.getByRole('button', { name: 'Batalkan status 104', exact: true }).click(); await confirm(page);
    await page.getByRole('article', { name: 'Status 104', exact: true }).getByText('Sedang dikirim', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Batalkan status 104', exact: true }).count(), 0);
    state.cancelConflict = false;
    await page.getByRole('button', { name: 'Batalkan status 102', exact: true }).click(); await confirm(page);
    await page.getByRole('article', { name: 'Status 102', exact: true }).getByText('Dibatalkan', { exact: true }).waitFor();
    state.connected = false;
    state.items.find(s => s.id === 11).run_at = new Date(Date.now()-60000).toISOString();
    await page.getByRole('article', { name: 'Status 11', exact: true }).getByText('Menunggu WhatsApp', { exact: true }).waitFor({ timeout:12000 });
    await form.getByRole('button', { name: 'Sekarang', exact: true }).click();
    assert.ok(await form.getByRole('button', { name: 'Posting status', exact: true }).isDisabled());
    await form.getByRole('button', { name: 'Jadwalkan', exact: true }).click();
    assert.ok(await form.getByRole('button', { name: 'Simpan jadwal', exact: true }).isEnabled());
    await fit(page); assert.deepEqual(errors, []);
    console.log(JSON.stringify({ width, passed:true, checks:'queue vs sent, polling, photo/video caption links, timezone, validation, save failure, cancellation conflict, offline queue, duplicate submit' }));
    await page.close();
  }
} finally { await browser.close(); }
