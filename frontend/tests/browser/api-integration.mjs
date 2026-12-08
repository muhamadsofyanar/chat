// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });
const base = process.env.APP_URL || 'http://127.0.0.1:3030/app';

try {
  for (const [width, theme] of [[1440, 'light'], [1440, 'dark'], [390, 'light'], [390, 'dark']]) {
    const page = await browser.newPage({ viewport: { width, height: 1050 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(20000);
    const screenshot = async name => {
      if (!screenshots) return;
      await page.locator('#chatloop-toast-host').waitFor({ state: 'detached' });
      await page.getByRole('listbox').waitFor({ state: 'detached' });
      await page.getByRole('heading', { name: 'Integrasi API', exact: true }).click();
      await page.screenshot({ path: `${screenshots}/${name}.png`, fullPage: true });
    };
    const errors = [], writes = [], assets = [];
    let failure = '';
    const settings = { allowed: true, connected: true, has_key: false, key_hint: '', webhook_url: '', has_webhook_secret: false };
    page.on('pageerror', error => { if (!failure) errors.push(error.message); });
    page.on('response', response => { if (new URL(response.url()).pathname === '/vendor/scalar-1.59.3.js') assets.push({ status: response.status(), type: response.headers()['content-type'] }); });
    await page.route('**/vendor/scalar-1.59.3.js*', async route => {
      if (failure === 'html') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Wrong SPA fallback</title>' });
      if (failure === 'missing') return route.fulfill({ status: 404, body: 'not found' });
      if (failure === 'no-render') return route.fulfill({ contentType: 'text/javascript', body: 'window.Scalar = { createApiReference() {} };' });
      return route.continue();
    });
    // All API operations use fixtures. No message, key, or webhook changes reach a real installation.
    await page.route('**/api/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      let data = { data: [] }, status = 200;
      if (path === '/api/agents') data = { data: [{ id: 1, name: 'CS Utama', number: '628000000001' }, { id: 2, name: 'CS Toko', number: '628000000002' }] };
      else if (path === '/api/agents-status') data = { data: { 1: 'connected', 2: 'connected' } };
      else if (path.endsWith('/api/key') && req.method() === 'POST') {
        writes.push({ path }); settings.has_key = true; settings.key_hint = '•••• browser'; data = { api_key: 'fixture-key-for-browser' };
      } else if (path.endsWith('/api/test-message')) {
        writes.push({ path, body: req.postDataJSON() }); data = { status: 'sent', to: req.postDataJSON().to, type: 'text' };
      } else if (path.endsWith('/api/webhook') && req.method() === 'PUT') {
        settings.webhook_url = req.postDataJSON().webhook_url; writes.push({ path }); data = { webhook_secret: 'fixture-webhook-secret' };
      } else if (path.endsWith('/api/webhook/test')) { writes.push({ path }); data = { status: 'ok', http_status: 200 }; }
      else if (/\/agents\/\d+\/api$/.test(path)) data = { data: path.includes('/2/') ? { ...settings, has_key: false, key_hint: '', webhook_url: '' } : settings };
      else if (path.endsWith('/status')) data = { status: 'connected' };
      else if (path.includes('unread')) data = { total_unread: 0, total_needs_human: 0, data: [] };
      else if (path.includes('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      else if (req.method() !== 'GET' && !path.endsWith('/inbox/client-debug')) { errors.push(`Unexpected write: ${req.method()} ${path}`); status = 400; }
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    });
    await page.addInitScript(theme => {
      localStorage.setItem('token', 'fixture-dashboard-token');
      localStorage.setItem('user', JSON.stringify({ name: 'Admin', role: 'admin' }));
      localStorage.setItem('wai_tab', 'api'); localStorage.setItem('wai_agent', '1');
      localStorage.setItem('chatloop_theme', theme);
    }, theme);
    await page.goto(base);
    await page.getByRole('heading', { name: 'Integrasi API', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Buat API key', exact: true }).click();
    await page.getByText('fixture-key-for-browser', { exact: true }).waitFor();
    await page.getByLabel('Nomor tujuan', { exact: true }).fill('628111111111');
    await page.getByRole('button', { name: 'Kirim pesan uji', exact: true }).click();
    await page.getByText('Pesan uji berhasil dikirim.', { exact: true }).waitFor();
    const fits = async () => assert(await page.locator('html').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'No page-wide horizontal overflow');
    await fits();
    await screenshot(`api-setup-${width}-${theme}`);
    await page.getByRole('tab', { name: 'Dokumentasi API', exact: true }).click();
    const frame = () => page.frameLocator('iframe[title="Dokumentasi interaktif REST API ChatLoop"]');
    const loaded = async () => {
      await frame().getByRole('heading', { name: 'ChatLoop REST API', exact: true }).waitFor();
      await page.getByRole('progressbar', { name: 'Memuat dokumentasi API', exact: true }).waitFor({ state: 'detached' });
      assert.equal(await page.getByRole('combobox', { name: 'Pilih endpoint', exact: true }).count(), 0, 'Interactive documentation must stay mounted after its ready signal');
      assert(assets.some(asset => asset.status === 200 && /javascript/.test(asset.type)));
    };
    await loaded();
    const contents = await frame().locator('body').innerText();
    assert(!contents.includes('fixture-key-for-browser') && !contents.includes('fixture-dashboard-token'));
    await fits();
    assert.equal(await page.getByRole('tabpanel').evaluate(el => getComputedStyle(el).animationName), 'none');
    await screenshot(`api-docs-${width}-${theme}`);
    const downloaded = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Unduh OpenAPI', exact: true }).click();
    const file = await downloaded;
    const spec = JSON.parse(await readFile(await file.path(), 'utf8'));
    assert.equal(spec.servers[0].url, new URL('/api/v1', base).href);
    assert(Object.keys(spec.paths).length > 10);
    assert.deepEqual(errors, []);
    if (width === 1440 && theme === 'light') {
      for (const mode of ['html', 'missing', 'no-render']) {
        await page.getByRole('tab', { name: 'Mulai integrasi', exact: true }).click();
        await page.locator('#rest-api-panel-0').waitFor();
        failure = mode;
        await page.getByRole('tab', { name: 'Dokumentasi API', exact: true }).click();
        await page.getByRole('combobox', { name: 'Pilih endpoint', exact: true }).waitFor();
        assert.equal(await page.getByRole('progressbar', { name: 'Memuat dokumentasi API' }).count(), 0);
        await page.getByRole('combobox', { name: 'Pilih endpoint', exact: true }).click();
        await page.getByRole('option', { name: /GET \/contacts ·/ }).click();
        if (mode === 'html') await screenshot('api-docs-recovery');
        failure = '';
        await page.getByRole('button', { name: 'Muat ulang', exact: true }).click();
        await loaded();
      }
    }
    await page.getByRole('tab', { name: 'Webhook', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Kirim uji', exact: true }).isDisabled(), true);
    await page.getByRole('textbox', { name: 'URL webhook', exact: true }).fill('https://example.invalid/webhooks/whatsapp');
    await page.getByRole('button', { name: 'Simpan URL', exact: true }).click();
    await page.getByText('fixture-webhook-secret', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Kirim uji', exact: true }).click();
    await page.getByText('Event uji diterima endpoint (HTTP 200).', { exact: true }).waitFor();
    assert(writes.some(item => item.path.endsWith('/api/webhook/test')));
    await fits();
    await screenshot(`api-webhook-${width}-${theme}`);
    await page.getByRole('combobox', { name: 'Nomor CS', exact: true }).click();
    await page.getByRole('option', { name: /CS Toko/ }).click();
    await page.getByRole('button', { name: 'Buat API key', exact: true }).waitFor();
    assert(!(await page.locator('body').innerText()).includes('fixture-key-for-browser'));
    assert(!(await page.locator('body').innerText()).includes('fixture-webhook-secret'));
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ width, theme, passed: true, actualWhatsAppSends: 0, checks: 'setup, real documentation asset, OpenAPI download, themes, responsive layout, key isolation, webhook fixtures, failure recovery' }));
    await page.close();
  }
} finally { await browser.close(); }
