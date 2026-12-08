// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const executablePath = process.env.CHROME_PATH;
const base = (process.env.APP_URL || 'http://127.0.0.1:8181/app').replace(/\/app.*$/, '');
const screenshots = process.env.SCREENSHOT_DIR;

async function mockAPI(page, login = { mode: 'success', calls: [] }) {
  await page.route('**/api/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (!path.startsWith('/api/')) return route.continue();
    let status = 200, data = { data: [] }, headers = {};
    if (path === '/api/login') {
      login.calls.push(req.postDataJSON());
      if (login.mode === 'loading') await new Promise(resolve => { login.release = resolve; });
      status = ({ invalid: 401, verify: 403, server: 503, limited: 429 })[login.mode] || 200;
      if (status === 429) headers = { 'retry-after': '30' };
      data = status === 200 ? { token: 'fixture', user: { id: 7, name: 'Admin Fixture', role: 'admin' } } : { error: 'Fixture response' };
    } else if (path === '/api/agents') data = { data: [{ id: 1, name: 'CS Utama', ai_enabled: true, agentic_enabled: true, system_prompt: 'Asisten toko.', tone: 'ramah', response_length: 'balanced' }] };
    else if (path === '/api/agents-status') data = { data: { 1: 'connected' } };
    else if (path.endsWith('/status')) data = { status: 'connected' };
    else if (path.includes('unread')) data = { total_unread: 3, total_needs_human: 0, data: [] };
    else if (path.endsWith('/knowledge-usage')) data = { used_chars: 0, max_chars: 0, max_pages: 0 };
    else if (path.endsWith('/crawl')) data = { job: null, pages: [] };
    else if (path.includes('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
    await route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(data) });
  });
}
async function authenticate(page, role = 'admin') {
  await page.addInitScript(role => {
    if (!localStorage.getItem('fixture_initialized')) {
      localStorage.setItem('fixture_initialized', '1');
      localStorage.setItem('token', 'fixture');
      localStorage.setItem('user', JSON.stringify({ name: 'Admin Fixture', role }));
      localStorage.setItem('wai_tab', 'dashboard');
      localStorage.setItem('wai_agent', '1');
    }
  }, role);
}
async function layoutFits(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Page horizontal overflow');
  const main = page.locator('main').last();
  assert.equal(await main.evaluate(n => n.scrollWidth > n.clientWidth + 1), false, 'Main content horizontal overflow');
}
async function captureBrowserZoom(page, path, fullPage = false) {
  const session = await page.context().newCDPSession(page);
  try {
    // Chrome native zoom renders in device pixels. Playwright's implicit CSS
    // clip can crop the right side at 200%; use the actual rendered dimensions.
    const { contentSize, layoutViewport } = await session.send('Page.getLayoutMetrics');
    const clip = fullPage
      ? { x: 0, y: 0, width: contentSize.width, height: contentSize.height, scale: 1 }
      : { x: layoutViewport.pageX, y: layoutViewport.pageY, width: layoutViewport.clientWidth, height: layoutViewport.clientHeight, scale: 1 };
    const { data } = await session.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
    await writeFile(path, Buffer.from(data, 'base64'));
  } finally { await session.detach(); }
}
const browser = await chromium.launch({ headless: true, executablePath });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const errors = [], login = { mode: 'invalid', calls: [] };
    page.on('pageerror', error => errors.push(error.message));
    await mockAPI(page, login);
    await page.goto(`${base}/login`);
    const form = page.getByRole('form', { name: 'Form masuk' });
    await page.getByRole('heading', { name: 'Masuk ke ChatLoop' }).waitFor();
    if (screenshots) await page.screenshot({ path: `${screenshots}/login-${width}.png`, fullPage: true });
    await form.getByRole('button', { name: 'Masuk', exact: true }).click();
    await page.getByText('Masukkan username Anda.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'login-username');
    assert.equal(login.calls.length, 0);
    await form.getByLabel('Username', { exact: true }).fill('  fixture_user  ');
    await form.getByLabel('Password', { exact: true }).fill(' fixture_password ');
    await form.getByRole('button', { name: 'Tampilkan password' }).click();
    assert.equal(await form.getByLabel('Password', { exact: true }).getAttribute('type'), 'text');
    await form.getByRole('button', { name: 'Sembunyikan password' }).click();
    assert.equal(await form.getByLabel('Password', { exact: true }).getAttribute('type'), 'password');
    await form.getByLabel('Password', { exact: true }).evaluate(input => input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'a', modifierCapsLock: true })));
    await page.getByText('Caps Lock sedang aktif.', { exact: true }).waitFor();
    await form.getByLabel('Password', { exact: true }).press('Enter');
    await page.getByText('Login belum berhasil. Periksa kembali username dan password Anda.', { exact: true }).waitFor();
    assert.deepEqual(login.calls[0], { username: 'fixture_user', password: ' fixture_password ', turnstile: '' });
    assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
    login.mode = 'verify';
    await form.getByRole('button', { name: 'Masuk', exact: true }).click();
    await page.getByRole('button', { name: 'Kirim ulang link verifikasi' }).waitFor();
    login.mode = 'loading';
    await form.getByRole('button', { name: 'Masuk', exact: true }).click();
    await page.getByRole('progressbar', { name: 'Sedang masuk' }).waitFor();
    assert.ok(await form.getByLabel('Username', { exact: true }).isDisabled());
    assert.ok(await form.locator('button[type=submit]').isDisabled());
    await form.evaluate(node => { node.requestSubmit(); node.requestSubmit(); });
    assert.equal(login.calls.length, 3, 'Pending submit must not create duplicate requests');
    login.mode = 'server';
    login.release();
    await page.getByText('Server belum siap. Coba lagi sebentar lagi.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('tablist').count(), 0, 'Login stays focused on the form');
    await page.clock.install();
    login.mode = 'limited';
    await form.getByRole('button', { name: 'Masuk', exact: true }).click();
    await page.getByText('Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.', { exact: true }).waitFor();
    assert.ok(await form.getByRole('button', { name: /Coba lagi dalam/ }).isDisabled());
    await page.clock.runFor(31000);
    await form.getByRole('button', { name: 'Masuk', exact: true }).waitFor();
    await layoutFits(page);
    assert.equal(await form.locator('button[type=submit]').evaluate(n => getComputedStyle(n).borderRadius), '8px');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ width, auth: 'passed', checks: 'validation, password toggle, Caps Lock, Enter, 401, 403, 503, cooldown, duplicate submit, simple sign-in form' }));
    await page.close();
  }
  for (const width of [1440, 1240, 1024, 1023, 768, 390, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await mockAPI(page);
    await authenticate(page);
    await page.goto(`${base}/app`);
    if (width >= 1024) {
      const aside = page.getByRole('complementary', { name: 'Navigasi dashboard' });
      await aside.waitFor();
      assert.equal(Math.round((await aside.boundingBox()).width), 248);
      await page.getByRole('button', { name: 'Ciutkan sidebar' }).click();
      assert.equal(Math.round((await aside.boundingBox()).width), 72);
      const inboxBadge = aside.getByRole('button', { name: 'Inbox', exact: true }).locator('.MuiBadge-badge').filter({ hasText: /^3$/ });
      await inboxBadge.waitFor({ state: 'visible' });
      const badgeBounds = await inboxBadge.boundingBox();
      const navBounds = await aside.getByRole('navigation', { name: 'Menu utama' }).boundingBox();
      assert.ok(badgeBounds.x >= navBounds.x && badgeBounds.x + badgeBounds.width <= navBounds.x + navBounds.width + 1, 'Collapsed unread count must fit inside the sidebar');
      await page.reload();
      await aside.getByRole('button', { name: 'Perluas sidebar' }).waitFor();
      assert.equal(Math.round((await aside.boundingBox()).width), 72);
      await inboxBadge.waitFor({ state: 'visible' });
      await aside.getByRole('button', { name: 'Perluas sidebar' }).click();
      assert.equal(await aside.getByRole('button', { name: 'Produk', exact: true }).count(), 0);
      await aside.getByRole('button', { name: 'Asisten AI', exact: true }).click();
    } else {
      const open = page.getByRole('button', { name: 'Buka menu', exact: true });
      await open.click();
      const drawer = page.getByRole('dialog', { name: 'Navigasi dashboard' });
      await drawer.waitFor();
      assert.ok((await drawer.boundingBox()).width <= width - 24);
      await page.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden' });
      assert.equal(await open.evaluate(n => n === document.activeElement), true);
      await open.click();
      await drawer.getByRole('button', { name: 'Asisten AI', exact: true }).click();
      await drawer.waitFor({ state: 'hidden' });
    }
    await page.getByRole('tab', { name: 'Profil asisten', exact: true }).waitFor();
    await layoutFits(page);
    assert.deepEqual(errors, []);
    if (screenshots) await page.screenshot({ path: `${screenshots}/sidebar-${width}.png` });
    console.log(JSON.stringify({ width, navigation: 'passed' }));
    await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 768, height: 900 }, reducedMotion: 'reduce' });
  await mockAPI(page); await authenticate(page, 'cs'); await page.goto(`${base}/app`);
  await page.getByRole('button', { name: 'Buka menu', exact: true }).click();
  assert.equal(await page.getByRole('navigation', { name: 'Menu utama' }).getByRole('button').count(), 5, 'CS menu must contain WhatsApp Saya, Inbox, Kontak, Follow-up and Butuh CS');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Ciutkan sidebar' }).waitFor();
  await page.setViewportSize({ width: 768, height: 900 });
  await page.getByRole('button', { name: 'Buka menu' }).waitFor();
  assert.equal(await page.getByRole('dialog', { name: 'Navigasi dashboard' }).count(), 0, 'Drawer reopened after resize');
  await page.close();
} finally { await browser.close(); }

// Browser zoom, not CSS zoom or pinch simulation. Each run uses a disposable
// Chrome profile. Verify actual CSS viewport and devicePixelRatio before checks.
for (const ratio of [.8, 1, 1.25, 1.5, 2]) {
  const profile = await mkdtemp(join(tmpdir(), 'chatloop-layout-zoom-'));
  let context;
  try {
    await mkdir(join(profile, 'Default'));
    await writeFile(join(profile, 'Default', 'Preferences'), JSON.stringify({ partition: { default_zoom_level: { x: Math.log(ratio) / Math.log(1.2) } } }));
    context = await chromium.launchPersistentContext(profile, { headless: true, executablePath, viewport: null, reducedMotion: 'reduce', args: ['--window-size=1440,1000', '--force-device-scale-factor=1'] });
    const page = context.pages()[0], errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await mockAPI(page);
    await page.goto(`${base}/login`);
    await page.getByRole('heading', { name: 'Masuk ke ChatLoop', exact: true }).waitFor();
    const metrics = await page.evaluate(() => ({ width: innerWidth, outer: outerWidth, dpr: devicePixelRatio }));
    assert.ok(Math.abs(metrics.dpr - ratio) < .01, 'Browser zoom was not applied');
    assert.ok(Math.abs(metrics.width - 1440 / ratio) < 2, 'Unexpected CSS viewport');
    await layoutFits(page);
    const submit = page.getByRole('button', { name: 'Masuk', exact: true });
    await submit.scrollIntoViewIfNeeded();
    assert.ok(await submit.isVisible());
    if (screenshots) await captureBrowserZoom(page, `${screenshots}/login-zoom-${ratio * 100}.png`, true);
    await page.evaluate(() => {
      localStorage.setItem('token', 'fixture'); localStorage.setItem('user', JSON.stringify({ name: 'Admin Fixture', role: 'admin' }));
      localStorage.setItem('wai_tab', 'dashboard'); localStorage.setItem('wai_agent', '1');
    });
    await page.goto(`${base}/app`);
    if (metrics.width >= 1024) {
      const aside = page.getByRole('complementary', { name: 'Navigasi dashboard' });
      await aside.waitFor();
      assert.equal(Math.round((await aside.boundingBox()).width), 248);
      await aside.getByRole('button', { name: 'Asisten AI', exact: true }).click();
    } else {
      await page.getByRole('button', { name: 'Buka menu', exact: true }).click();
      await page.getByRole('dialog', { name: 'Navigasi dashboard' }).getByRole('button', { name: 'Asisten AI', exact: true }).click();
    }
    await page.getByRole('tab', { name: 'Profil asisten', exact: true }).waitFor();
    await layoutFits(page);
    if (screenshots) await captureBrowserZoom(page, `${screenshots}/sidebar-zoom-${ratio * 100}.png`);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ zoom: ratio * 100, ...metrics, passed: true }));
  } finally { if (context) await context.close(); await rm(profile, { recursive: true, force: true }); }
}
