// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const base = (process.env.APP_URL || 'http://127.0.0.1:5173/app').replace(/\/app.*$/, '');
const artifacts = process.env.SCREENSHOT_DIR || '../.tmp/template-import';
await mkdir(artifacts, { recursive: true });
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#1976d2"/><text x="20" y="100" fill="white" font-size="24">Katalog uji</text></svg>';
const templates = [
  { id: 1, title: 'Katalog uji', body: 'Halo {nama}, berikut katalog lengkap.\nBaris kedua pesan tidak terpotong.', file_name: 'katalog.svg', mimetype: 'image/svg+xml', media_type: 'image' },
  { id: 2, title: 'Salam', body: 'Halo, ada yang bisa kami bantu?' },
  { id: 3, title: 'Dokumen', body: 'Panduan layanan', file_name: 'panduan.txt', mimetype: 'text/plain', media_type: 'document' },
];
async function setup(page) {
  const errors = [], writes = [], reads = []; let mediaFailure = false, holdMedia = false, releaseMedia, failBroadcast = false;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', async route => {
    const req = route.request(), p = new URL(req.url()).pathname;
    if (!p.startsWith('/api/')) return route.continue();
    reads.push(p);
    if (req.method() !== 'GET') writes.push({ path: p, body: req.postData(), type: req.headers()['content-type'] });
    let data = { data: [] };
    if (p === '/api/agents') data = { data: [{ id: 1, name: 'Rina', number: '628111111111', ai_enabled: true, agentic_enabled: false, system_prompt: 'Layani sebagai Rina.', tone: 'ramah', response_length: 'balanced' }] };
    else if (p === '/api/agents-status') data = { data: { 1: 'connected' } };
    else if (p.endsWith('/wa/status')) data = { status: 'connected', number: '628111111111' };
    else if (p.endsWith('/templates')) data = { data: templates };
    else if (p.endsWith('/templates/1/media')) {
      if (holdMedia) await new Promise(resolve => { releaseMedia = resolve; });
      return route.fulfill({ status: mediaFailure ? 500 : 200, contentType: 'image/svg+xml', body: svg });
    }
    else if (p.endsWith('/templates/3/media')) return route.fulfill({ contentType: 'text/plain', body: 'Dokumen fixture lengkap' });
    else if (p.endsWith('/broadcast')) {
      if (failBroadcast) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Pengiriman fixture gagal. Draf tetap tersedia.' }) });
      data = { data: { id: 99 } };
    }
    else if (p.endsWith('/broadcasts/99')) data = { data: { broadcast: { id: 99, status: 'completed', total: 3, sent: 3, failed: 0, skipped: 0 }, recipients: [] } };
    else if (p.endsWith('/reminders')) data = { data: [], due_count: 0 };
    else if (p.endsWith('/knowledge-usage')) data = { used_chars: 0, max_chars: 0, max_pages: 0 };
    else if (p === '/api/agents/1/persona/regenerate') data = { system_prompt: 'Layani pelanggan dengan ramah.', source: 'defaults', preview: true };
    else if (p.endsWith('/crawl')) data = { job: null, pages: [] };
    else if (p.endsWith('/events')) return route.fulfill({ contentType: 'text/event-stream', body: '' });
    else if (p.endsWith('/incoming-cursor')) data = { data: { cursor: 0, events: [], has_more: false } };
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
  });
  await page.addInitScript(() => {
    if (location.pathname === '/login') return;
    if (localStorage.getItem('import-fixture')) return;
    localStorage.setItem('import-fixture', '1');
    localStorage.setItem('token', 'fixture-only'); localStorage.setItem('user', JSON.stringify({ id: 7, name: 'Admin Uji', role: 'admin' }));
    localStorage.setItem('wai_tab', 'template'); localStorage.setItem('wai_agent', '1'); localStorage.setItem('chatloop_theme', 'light');
  });
  return { errors, writes, reads, setFailure: value => { mediaFailure = value; }, setBroadcastFailure: value => { failBroadcast = value; },
    holdMedia: () => { holdMedia = true; }, releaseMedia: async () => {
      while (!releaseMedia) await new Promise(resolve => setTimeout(resolve, 10));
      holdMedia = false; releaseMedia();
    },
  };
}
async function navigate(page, label) {
  if (page.viewportSize().width < 1024) await page.getByRole('button', { name: 'Buka menu', exact: true }).click();
  await page.getByRole('navigation', { name: 'Menu utama' }).getByRole('button', { name: label, exact: true }).click();
}
async function fits(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'page overflows');
  assert(await page.locator('.MuiDialog-paper').evaluateAll(items => items.every(n => n.scrollWidth <= n.clientWidth + 1)), 'dialog overflows');
}
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 }, hasTouch: width < 1024, reducedMotion: 'reduce', acceptDownloads: true });
    page.setDefaultTimeout(12000);
    const state = await setup(page);
    try {
      await page.goto(`${base}/login`);
      await page.getByRole('heading', { name: 'Masuk ke ChatLoop' }).waitFor();
      assert.equal(await page.getByText(/lupa password/i).count(), 0);
      await page.locator('footer').getByRole('link', { name: 'NgertiKode.id', exact: true }).waitFor();
      await page.goto(`${base}/app`);
      await page.getByRole('heading', { name: 'Template Pesan', exact: true }).waitFor();
      await page.locator('footer').getByRole('link', { name: 'NgertiKode.id', exact: true }).waitFor();
      assert.equal(state.reads.filter(p => p.endsWith('/media')).length, 0, 'attachments load only when preview is opened');
      await page.getByRole('button', { name: 'Preview Katalog uji', exact: true }).click();
      const preview = page.getByRole('dialog', { name: 'Detail template' });
      await preview.getByRole('img', { name: 'katalog.svg' }).waitFor();
      assert.equal(await preview.getByRole('img').evaluate(img => img.complete && img.naturalWidth === 320), true);
      assert((await preview.innerText()).includes('Baris kedua pesan tidak terpotong.'));
      assert((await preview.innerText()).includes('image/svg+xml'));
      const downloadEvent = page.waitForEvent('download');
      await preview.getByRole('link', { name: 'Unduh lampiran' }).click();
      const download = await downloadEvent;
      assert.equal(download.suggestedFilename(), 'katalog.svg');
      assert.equal(await readFile(await download.path(), 'utf8'), svg);
      await fits(page); await page.screenshot({ path: `${artifacts}/template-preview-${width}.png` });
      await preview.getByRole('button', { name: 'Tutup' }).click();
      state.setFailure(true);
      await page.getByRole('button', { name: 'Preview Katalog uji', exact: true }).click();
      await preview.getByRole('alert').waitFor(); state.setFailure(false);
      await preview.getByRole('button', { name: 'Coba lagi' }).click();
      await preview.getByRole('img', { name: 'katalog.svg' }).waitFor();
      await preview.getByRole('button', { name: 'Tutup' }).click();
      await page.getByRole('button', { name: 'Preview Salam', exact: true }).click();
      assert.equal(await preview.getByText('Lampiran', { exact: true }).count(), 0);
      await preview.getByRole('button', { name: 'Tutup' }).click();
      await page.getByRole('button', { name: 'Preview Dokumen', exact: true }).click();
      await preview.getByRole('link', { name: 'Unduh lampiran' }).waitFor();
      await preview.getByText('Unduh lampiran untuk membuka isi dokumen.').waitFor();
      await preview.getByRole('button', { name: 'Tutup' }).click();
      await navigate(page, 'Asisten AI');
      await page.getByRole('tab', { name: 'Profil asisten', exact: true }).click();
      await page.getByRole('textbox', { name: 'Nama asisten', exact: true }).waitFor();
      assert.equal(await page.getByRole('textbox', { name: 'Nama asisten', exact: true }).inputValue(), 'Rina');
      assert.equal(await page.getByRole('switch', { name: /agentic/i }).count(), 0);
      await page.getByRole('button', { name: 'Lihat / edit instruksi', exact: true }).waitFor();
      await navigate(page, 'Blast');
      await page.getByRole('button', { name: 'Buat Blast', exact: true }).click();
      await page.getByRole('button', { name: 'Mulai Blast (0)', exact: true }).click();
      await page.getByText('Isi pesan terlebih dahulu.', { exact: true }).waitFor();
      state.holdMedia();
      await page.getByRole('button', { name: 'Pilih template', exact: true }).click();
      await page.getByRole('menuitem').filter({ hasText: 'Katalog uji' }).click();
      await page.getByRole('button', { name: 'Memuat template…', exact: true }).waitFor();
      assert(await page.getByRole('button', { name: 'Tutup editor Blast', exact: true }).isDisabled());
      await state.releaseMedia();
      await page.getByRole('button', { name: 'Mulai Blast (0)', exact: true }).waitFor();
      await page.getByText('katalog.svg', { exact: true }).waitFor();
      assert.equal(await page.getByRole('textbox', { name: 'Pesan', exact: true }).inputValue(), templates[0].body);
      await page.getByRole('textbox', { name: 'Pesan', exact: true }).fill('Halo {nama}, ini pesan fixture.');
      const recipients = page.getByRole('textbox', { name: 'Tempel data penerima', exact: true });
      await recipients.fill('081234567890,Lama\nsalah');
      await page.getByRole('button', { name: 'Mulai Blast (1)', exact: true }).click();
      await page.getByText('1 baris tidak valid. Perbaiki atau gunakan Format otomatis.', { exact: true }).waitFor();
      await recipients.fill('081234567890,Lama');
      await page.getByRole('button', { name: 'Impor CSV/XLSX' }).click();
      const dialog = page.getByRole('dialog', { name: 'Impor penerima CSV / XLSX' });
      const input = dialog.getByLabel('File penerima CSV atau XLSX');
      await input.setInputFiles({ name: 'penerima.csv', mimeType: 'text/csv', buffer: Buffer.from('\uFEFFnama;nomor\n"Rina, Sales";081388877766\nSama;6281234567890\nSalah;12\n"Alex, ""Sales""";+65 8234 5678\n') });
      await dialog.getByText('2 valid', { exact: true }).waitFor();
      await dialog.getByText('1 bermasalah', { exact: true }).waitFor();
      await dialog.getByText('1 duplikat', { exact: true }).waitFor();
      await fits(page); await page.screenshot({ path: `${artifacts}/csv-preview-${width}.png` });
      await dialog.getByRole('button', { name: 'Tambahkan 2 penerima valid', exact: true }).click();
      assert.equal(await recipients.inputValue(), '081234567890,Lama\n6281388877766,"Rina, Sales"\n6582345678,"Alex, ""Sales"""');
      assert.equal(state.writes.filter(item => item.path.endsWith('/broadcast')).length, 0, 'import never starts a blast');
      // A malformed replacement cannot apply the previous successful preview.
      await page.getByRole('button', { name: 'Impor CSV/XLSX' }).click();
      await input.setInputFiles({ name: 'broken.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('broken workbook') });
      await dialog.getByRole('alert').waitFor();
      assert(await dialog.getByRole('button', { name: 'Tambahkan 0 penerima valid' }).isDisabled());
      await input.setInputFiles(fileURLToPath(new URL('../fixtures/recipients.xlsx', import.meta.url)));
      await dialog.getByRole('combobox', { name: 'Sheet Excel' }).waitFor();
      await dialog.getByText('0 valid', { exact: true }).waitFor();
      await dialog.getByText('3 duplikat', { exact: true }).waitFor();
      await dialog.getByRole('checkbox', { name: 'Nomor berawalan 8 adalah nomor Indonesia (08…)' }).check();
      await dialog.getByText('1 valid', { exact: true }).waitFor();
      await fits(page); await page.screenshot({ path: `${artifacts}/xlsx-preview-${width}.png` });
      await dialog.getByRole('combobox', { name: 'Sheet Excel' }).click();
      await page.getByRole('option', { name: 'Cabang', exact: true }).click();
      await dialog.getByText('Yuki', { exact: true }).waitFor();
      await dialog.getByRole('button', { name: 'Tambahkan 1 penerima valid' }).click();
      assert((await recipients.inputValue()).endsWith('819012345678,"Yuki"'));
      await recipients.fill(`${await recipients.inputValue()}\n6281234567890,Duplikat`);
      // Verify the actual multipart request, fully intercepted before it reaches a server.
      await page.getByRole('combobox', { name: 'Pratinjau penerima', exact: true }).waitFor();
      await page.getByRole('img', { name: 'katalog.svg', exact: true }).waitFor();
      await page.getByText('1 nomor duplikat digabung; data pertama dipakai.', { exact: true }).waitFor();
      await fits(page); await page.screenshot({ path: `${artifacts}/blast-review-${width}.png` });
      state.setBroadcastFailure(true);
      await page.getByRole('button', { name: 'Mulai Blast (4)', exact: true }).click();
      await page.getByRole('button', { name: 'Ya', exact: true }).click();
      await page.getByText('Pengiriman fixture gagal. Draf tetap tersedia.', { exact: true }).waitFor();
      assert.equal(state.writes.filter(item => item.path.endsWith('/broadcast')).length, 1);
      state.setBroadcastFailure(false);
      await page.getByRole('button', { name: 'Mulai Blast (4)', exact: true }).click();
      await Promise.all([page.waitForResponse(response => response.url().endsWith('/broadcast')), page.getByRole('button', { name: 'Ya', exact: true }).click()]);
      const write = state.writes.filter(item => item.path.endsWith('/broadcast')).at(-1);
      assert.equal(state.writes.filter(item => item.path.endsWith('/broadcast')).length, 2, 'one rejected request and one explicit retry');
      const boundary = write.type.match(/boundary=([^;]+)/)[1];
      const recipientPart = write.body.split(`--${boundary}`).find(part => part.includes('name="recipients"'));
      assert.deepEqual(JSON.parse(recipientPart.split('\r\n\r\n')[1].trim()), [
        { number: '6281234567890', name: 'Lama' }, { number: '6281388877766', name: 'Rina, Sales' }, { number: '6582345678', name: 'Alex, "Sales"' }, { number: '819012345678', name: 'Yuki' },
      ]);
      assert(write.body.includes('filename="katalog.svg"'));
      assert(write.body.includes(svg), 'the chosen template image reaches the submission unchanged');
      assert.deepEqual(state.errors, []);
      const unexpectedWrites = state.writes.filter(item => !item.path.endsWith('/broadcast') && !item.path.endsWith('/client-debug') && !(item.path === '/api/agents/1/persona/regenerate' && !item.body));
      assert.deepEqual(unexpectedWrites.map(item => item.path), [], 'unexpected API mutation');
      console.log(JSON.stringify({ width, passed: true, checks: 'login/footer, automatic Agentic UI, template text/image/document/retry/download bytes, CSV/XLSX/multisheet/duplicates/invalid/quoted names, multipart submission, no real WA traffic' }));
    } catch (error) {
      await page.screenshot({ path: `${artifacts}/failure-${width}.png`, fullPage: true });
      console.error({ width, errors: state.errors, text: await page.locator('body').innerText() });
      throw error;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
