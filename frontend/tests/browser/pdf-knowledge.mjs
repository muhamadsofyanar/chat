// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const fixture = JSON.parse(fs.readFileSync(process.env.CHATLOOP_PDF_BROWSER_FILE, 'utf8'));
const dir = path.resolve('backend/knowledgepdf/testdata');
const output = process.env.SCREENSHOT_DIR;
if (output) fs.mkdirSync(output, { recursive: true });
try {
  for (const [width, mode] of [[1280, 'light'], [390, 'dark']]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 }, colorScheme: mode });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(mode => { localStorage.setItem('token', 'fixture'); localStorage.setItem('user', JSON.stringify({ name: 'Admin', role: 'admin' })); if (!localStorage.getItem('wai_tab')) localStorage.setItem('wai_tab', 'knowledge'); localStorage.setItem('wai_agent', '1'); localStorage.setItem('chatloop_theme', mode); }, mode);
    await page.goto(`${fixture.url}/app`);
    await page.getByRole('button', { name: 'Tambah bahan', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Unggah PDF', exact: true }).click();
    const file = dialog.getByLabel('File bahan PDF');
    await file.setInputFiles(path.join(dir, 'scan.pdf'));
    await dialog.getByRole('button', { name: 'Baca PDF', exact: true }).click();
    await dialog.getByText(/kemungkinan hasil scan/).waitFor();
    await file.setInputFiles(path.join(dir, 'business.pdf'));
    await dialog.getByRole('button', { name: 'Baca PDF', exact: true }).click();
    await dialog.getByText(/3 dari 3 halaman memiliki teks/).waitFor();
    await dialog.getByText(/Paket Kebun: harga Rp149.000/).waitFor();
    assert.equal(await dialog.evaluate(n => n.scrollWidth > n.clientWidth + 1), false, 'PDF preview overflows');
    if (output) await page.screenshot({ path: path.join(output, `pdf-preview-${mode}-${width}.png`), fullPage: true });
    await dialog.getByRole('button', { name: 'Simpan sebagai draf', exact: true }).click();
    await dialog.getByText(/3 bahan tersedia untuk ditinjau/).waitFor();
    await dialog.getByRole('button', { name: 'Tinjau draf PDF', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    const needsReview = page.getByRole('tab', { name: /Perlu ditinjau/ });
    assert.equal(await needsReview.getAttribute('aria-selected'), 'true');
    if (width === 1280) {
      await page.getByRole('button', { name: 'Tinjau', exact: true }).first().click();
      await dialog.getByText(/Sumber: business.pdf/).waitFor();
      await dialog.getByRole('button', { name: 'Terbitkan', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      await page.getByRole('tab', { name: 'Aktif (1)', exact: true }).click();
      await page.getByText(/business\.pdf —/).first().waitFor();
      const stored = await page.evaluate(async () => (await (await fetch('/api/agents/1/knowledge')).json()).data);
      assert.equal(stored.filter(k => k.active && k.review_status === 'published').length, 1);
    }
    // Activation is rejected by the real server despite a complete persona.
    const rejected = await page.evaluate(async () => { const r = await fetch('/api/agents/1', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ai_enabled: true }) }); return { status: r.status, body: await r.json() }; });
    assert.equal(rejected.status, 409); assert.equal(rejected.body.readiness.ready, false);
    assert.ok(rejected.body.readiness.checks.some(c => c.code === 'provider' && !c.ready));
    await page.evaluate(() => localStorage.setItem('wai_tab', 'agent-ai'));
    await page.reload();
    await page.getByText('Kesiapan balasan otomatis', { exact: true }).waitFor();
    await page.getByText(/Uji pengalihan ke CS/).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Readiness page overflows');
    assert.deepEqual(errors, []);
    if (output) await page.screenshot({ path: path.join(output, `ai-readiness-${mode}-${width}.png`), fullPage: true });
    console.log(JSON.stringify({ width, mode, passed: true, flow: 'scan error → actual PDF extraction → draft → review → publish → activation guard' }));
    await page.close();
  }
} finally { await browser.close(); fs.writeFileSync(process.env.CHATLOOP_PDF_BROWSER_FILE + '.done', 'done'); }
