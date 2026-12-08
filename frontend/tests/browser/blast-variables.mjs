// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const artifacts = process.env.SCREENSHOT_DIR || '../.tmp/blast-variables';
await mkdir(artifacts, { recursive: true });
const csv = 'nomor,nama,paket,tagihan,tanggal berangkat\n08111111111,Aisyah,Reguler,Rp5000000,10 November 2026\n08122222222,Nadia,Nyaman,Rp7000000,20 November 2026';
const message = 'Halo {nama}, paket {paket}, tagihan {tagihan}, berangkat {tanggal_berangkat}. Nomor {nomor}.';
try {
  for (const width of [1440, 390]) for (const mode of ['send', 'schedule']) {
    const page = await browser.newPage({ viewport: { width, height: 1050 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(15000);
    const errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      if (!path.startsWith('/api/')) return route.continue();
      let data = { data: [] };
      if (path === '/api/agents') data = { data: [{ id: 1, name: 'CS Uji', number: '628000000001', ai_enabled: false }] };
      else if (path === '/api/agents-status') data = { data: { 1: 'connected' } };
      else if (path.endsWith('/wa/status')) data = { status: 'connected' };
      else if ((path.endsWith('/broadcast') || path.endsWith('/schedule')) && req.method() === 'POST') {
        writes.push({ path, body: req.postData(), type: req.headers()['content-type'] }); data = { data: { id: 99 } };
      } else if (path.endsWith('/broadcasts/99')) data = { data: { broadcast: { id: 99, status: 'done', total: 2, sent: 2 }, recipients: [] } };
      else if (path.endsWith('/events')) return route.fulfill({ contentType: 'text/event-stream', body: '' });
      else if (path.endsWith('/incoming-cursor')) data = { data: { cursor: 0, events: [], has_more: false } };
      else if (path.endsWith('/reminders')) data = { data: [], due_count: 0 };
      else if (req.method() !== 'GET' && !path.endsWith('/client-debug')) errors.push(`Unexpected API mutation: ${path}`);
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
    });
    await page.addInitScript(({ tab }) => {
      localStorage.setItem('token', 'fixture-only'); localStorage.setItem('user', JSON.stringify({ id: 7, name: 'Admin Uji', role: 'admin' }));
      localStorage.setItem('wai_tab', tab); localStorage.setItem('wai_agent', '1'); localStorage.setItem('chatloop_theme', 'light');
    }, { tab: mode === 'send' ? 'broadcast' : 'kalender' });
    try {
      await page.goto(process.env.APP_URL || 'http://127.0.0.1:5173/app');
      await page.getByRole('button', { name: mode === 'send' ? 'Buat Blast' : 'Buat Jadwal', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: mode === 'send' ? 'Buat Blast' : 'Buat Jadwal Blast', exact: true });
      assert.equal(await dialog.getByRole('button', { name: 'Lanjut', exact: true }).count(), 0);
      const left = await dialog.getByRole('region', { name: 'Data penerima Blast' }).boundingBox();
      const right = await dialog.getByRole('region', { name: 'Pesan dan pratinjau Blast' }).boundingBox();
      if (width >= 900) { assert(left.x < right.x); assert(Math.abs(left.y - right.y) < 2); }
      else assert(left.y < right.y, 'mobile keeps recipients before message');
      await dialog.getByRole('button', { name: 'Impor CSV/XLSX' }).click();
      const imported = page.getByRole('dialog', { name: 'Impor penerima CSV / XLSX' });
      const fileInput = imported.getByLabel('File penerima CSV atau XLSX');
      if (width === 390) await fileInput.setInputFiles(fileURLToPath(new URL('../fixtures/recipient-variables.xlsx', import.meta.url)));
      else await fileInput.setInputFiles({ name: 'penerima.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
      await imported.getByText('2 valid', { exact: true }).waitFor();
      await imported.getByText('{tanggal_berangkat}', { exact: true }).waitFor();
      await imported.screenshot({ path: `${artifacts}/${mode}-import-${width}.png` });
      await imported.getByRole('button', { name: 'Tambahkan 2 penerima valid', exact: true }).click();
      const recipients = dialog.getByRole('textbox', { name: 'Tempel data penerima', exact: true });
      const complete = await recipients.inputValue();
      // Imported column names appear immediately as clickable variables beside the data.
      await dialog.getByRole('button', { name: '{tanggal_berangkat}', exact: true }).click();
      assert.equal(await dialog.getByRole('textbox', { name: 'Pesan', exact: true }).inputValue(), '{tanggal_berangkat}');
      await dialog.getByRole('textbox', { name: 'Pesan', exact: true }).fill(message);
      await recipients.fill(complete.replace('Rp7000000', ''));
      await dialog.getByRole('button', { name: mode === 'send' ? 'Mulai Blast (2)' : 'Simpan jadwal (2)', exact: true }).click();
      await dialog.getByText('Penerima ke-2 (Nadia): isi {tagihan} pada data penerima.', { exact: true }).waitFor();
      assert.equal(writes.length, 0, 'incomplete recipient must not start a job');
      await recipients.fill(complete);
      await dialog.getByRole('button', { name: 'Format otomatis', exact: true }).click();
      assert((await recipients.inputValue()).includes('Rp7000000'), 'format must retain custom values');
      await dialog.getByText('Halo Aisyah, paket Reguler, tagihan Rp5000000, berangkat 10 November 2026. Nomor 628111111111.', { exact: true }).waitFor();
      await dialog.getByRole('combobox', { name: 'Pratinjau penerima' }).click();
      await page.getByRole('option', { name: 'Nadia · 628122222222' }).click();
      await page.locator('[role="listbox"]').waitFor({ state: 'hidden' });
      await dialog.getByText('Halo Nadia, paket Nyaman, tagihan Rp7000000, berangkat 20 November 2026. Nomor 628122222222.', { exact: true }).waitFor();
      assert(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'dialog overflow');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'page overflow');
      await dialog.screenshot({ path: `${artifacts}/${mode}-review-${width}.png` });
      await dialog.getByRole('button', { name: mode === 'send' ? 'Mulai Blast (2)' : 'Simpan jadwal (2)', exact: true }).click();
      if (mode === 'send') await page.getByRole('button', { name: 'Ya', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(writes.length, 1);
      assert(writes[0].path.endsWith(mode === 'send' ? '/broadcast' : '/schedule'));
      const boundary = writes[0].type.match(/boundary=([^;]+)/)[1];
      const part = writes[0].body.split(`--${boundary}`).find(item => item.includes('name="recipients"'));
      const payload = JSON.parse(part.split('\r\n\r\n')[1].trim());
      assert.deepEqual(payload, [
        { number: '628111111111', name: 'Aisyah', variables: { paket: 'Reguler', tagihan: 'Rp5000000', tanggal_berangkat: '10 November 2026' } },
        { number: '628122222222', name: 'Nadia', variables: { paket: 'Nyaman', tagihan: 'Rp7000000', tanggal_berangkat: '20 November 2026' } },
      ]);
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ width, mode, pass: true, actual_whatsapp_sent: false, checks: ['two-column layout', 'column-based variable insertion', 'CSV/XLSX import', 'missing-value block', 'format preserves variables', 'per-recipient preview', 'multipart payload'] }));
    } catch (error) {
      await page.screenshot({ path: `${artifacts}/failure-${mode}-${width}.png`, fullPage: true });
      console.error({ width, mode, errors, visibleText: await page.locator('body').innerText() }); throw error;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
