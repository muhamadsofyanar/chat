// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const artifacts = process.env.SCREENSHOT_DIR;
if (artifacts) await mkdir(artifacts, { recursive: true });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const calls = [], errors = []; let failed = false;
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      if (!path.startsWith('/api/')) return route.continue();
      calls.push({ path, method: req.method() });
      let data = { data: [] };
      if (path === '/api/agents') data = { data: [{ id: 1, name: 'CS Uji', number: '628111111111' }] };
      else if (path === '/api/agents-status') data = { data: { 1: 'connected' } };
      else if (path.endsWith('/groups')) data = { data: [{ jid: '120363123456789@g.us', name: 'Komunitas Uji', participants: 3 }] };
      else if (path.endsWith('/labels') || path.endsWith('/labels/sync')) data = { data: [{ label_id: 'vip', name: 'VIP', count: 3 }] };
      else if (/\/(chat-contacts|wa-contacts|label-contacts|group-members)$/.test(path)) {
        if (failed) return route.fulfill({ status: 502, json: { error: 'Nama kontak WhatsApp belum bisa dimuat. Coba kembali.' } });
        data = { data: [{ number: '628222222222', name: 'Budi Pelanggan WA' }, { number: '628333333333', name: '' }, { number: '6581234567', name: 'Alex SG' }] };
      }
      else if (path.endsWith('/status')) data = { status: 'connected' };
      else if (path.endsWith('/events')) return route.fulfill({ contentType: 'text/event-stream', body: '' });
      else if (path.endsWith('/incoming-cursor')) data = { data: { cursor: 0, events: [], has_more: false } };
      return route.fulfill({ json: data });
    });
    await page.addInitScript(() => {
      localStorage.setItem('token', 'fixture'); localStorage.setItem('user', JSON.stringify({ id: 1, name: 'Admin Uji', role: 'admin' }));
      localStorage.setItem('wai_agent', '1'); localStorage.setItem('wai_tab', 'broadcast');
      localStorage.setItem('chatloop_inbox_sound', 'off');
    });
    await page.goto(process.env.APP_URL || 'http://127.0.0.1:5173/app');
    for (const [nav, cta] of [['Blast', 'Buat Blast'], ['Jadwal Blast', 'Buat Jadwal']]) {
      if (width < 1024) await page.getByRole('button', { name: 'Buka menu', exact: true }).click();
      await page.getByRole('navigation', { name: 'Menu utama' }).getByRole('button', { name: nav, exact: true }).click();
      await page.getByRole('button', { name: cta, exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'Pesan', exact: true }).fill('Halo {nama}');
      const input = dialog.getByRole('textbox', { name: 'Tempel data penerima', exact: true });
      for (const source of ['Pernah chat', 'Kontak WA', 'Label WA', 'Anggota grup']) {
        await input.fill('628222222222,Nama profil lama\n628333333333,Nama profil asing\n819012345678,Yuki manual');
        await dialog.getByRole('button', { name: 'Ambil dari WhatsApp', exact: true }).click();
        await page.getByRole('menuitem', { name: source, exact: true }).click();
        if (source === 'Label WA') await page.getByRole('menuitem', { name: /VIP/ }).click();
        if (source === 'Anggota grup') await page.getByRole('menuitem', { name: /Komunitas Uji/ }).click();
        await page.waitForFunction(() => [...document.querySelectorAll('textarea')].some(n => n.value.includes('Budi Pelanggan WA')));
        const value = await input.inputValue();
        assert.match(value, /628222222222,Budi Pelanggan WA/);
        assert.match(value, /628333333333\n/);
        assert.match(value, /6581234567,Alex SG/);
        assert.match(value, /819012345678,Yuki manual/);
        assert(!value.includes('profil'));
      }
      const before = await input.inputValue(); failed = true;
      await dialog.getByRole('button', { name: 'Ambil dari WhatsApp', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Pernah chat', exact: true }).click();
      await dialog.getByText('Nama kontak WhatsApp belum bisa dimuat. Coba kembali.', { exact: true }).waitFor();
      assert.equal(await input.inputValue(), before); failed = false;
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      if (artifacts) await page.screenshot({ path: `${artifacts}/recipients-${nav.replaceAll(' ', '-')}-${width}.png`, fullPage: true });
      await dialog.getByRole('button', { name: 'Tutup editor Blast', exact: true }).click();
    }
    assert.deepEqual(errors, []);
    assert(!calls.some(c => c.method !== 'GET' && /\/(broadcasts?|schedule|send|send-media)(\/|$)/.test(c.path)), 'Recipient tests must never send a campaign');
    console.log(JSON.stringify({ width, passed: true, sources: 4, composers: 2 }));
    await page.close();
  }
} finally { await browser.close(); }
