// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
try {
  for (const width of [1440, 768, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1100 } });
    const errors = [], writes = [];
    let refreshed = false;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      let data = { data: [] };
      if (req.method() !== 'GET' && !path.endsWith('/inbox/client-debug')) writes.push(path);
      if (path === '/api/agents') data = { data: [{ id: 1, name: 'CS Utama', ai_enabled: true, agentic_enabled: true, system_prompt: 'Asisten toko.', tone: 'ramah', response_length: 'balanced' }] };
      else if (path.endsWith('/crawl')) {
        if (req.method() === 'POST') {
          assert.equal(req.postDataJSON().url, 'https://sikapaiyabb.id');
          refreshed = true;
          data = { data: { id: 4, status: 'pending' } };
        } else {
          data = { job: { id: refreshed ? 4 : 3, root_url: 'https://sikapaiyabb.id', domain: 'sikapaiyabb.id', status: 'done', pages_found: refreshed ? 3 : 1, draft_count: 0 }, pages: refreshed ? [
            { id: 11, url: 'https://sikapaiyabb.id/product?id=1', title: 'Rak sepatu', status: 'crawled', char_count: 500, can_train: true, recommended: true, content_preview: 'Rak sepatu Capella. Harga Rp694.000. Informasi produk dari katalog toko.' },
            { id: 12, url: 'https://sikapaiyabb.id/product?id=2', title: 'Galon Club', status: 'failed', char_count: 300, can_train: true, recommended: false, error: 'Penyusunan draf belum berhasil.' },
            { id: 13, url: 'https://sikapaiyabb.id/missing', title: 'Belum dimuat', status: 'failed', char_count: 0, can_train: false, recommended: false, error: 'Halaman belum selesai dimuat.' },
          ] : [
            { id: 3, url: 'https://sikapaiyabb.id', title: 'Olshop', status: 'crawled', char_count: 12, can_train: false, recommended: false, content_issue: 'Isi halaman masih menampilkan loading. Ambil ulang website sebelum menyusun draf.' },
          ] };
        }
      } else if (path.endsWith('/knowledge-usage')) data = { used_chars: 0, max_chars: 0, max_pages: 0 };
      else if (path.includes('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      else if (path.endsWith('/status')) data = { status: 'connected' };
      else if (path.includes('unread')) data = { total_unread: 0, total_needs_human: 0, data: [] };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    });
    await page.addInitScript(() => {
      localStorage.setItem('token', 'fixture');
      localStorage.setItem('user', JSON.stringify({ name: 'Admin', role: 'admin' }));
      localStorage.setItem('wai_tab', 'knowledge');
      localStorage.setItem('wai_agent', '1');
    });
    await page.goto(process.env.APP_URL || 'http://127.0.0.1:8181/app');
    await page.getByRole('button', { name: 'Tambah bahan', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Ambil dari website', exact: true }).click();
    await dialog.getByText('Isi website belum berhasil terbaca', { exact: true }).waitFor();
    assert.ok(await dialog.getByRole('checkbox', { name: 'Pilih Olshop', exact: true }).isDisabled());
    assert.match(await dialog.locator('[aria-current="step"]').innerText(), /Ambil halaman/);
    assert.equal(await dialog.getByRole('button', { name: /^Susun draf dari/ }).count(), 0);
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/crawl-empty-${width}.png` });
    await dialog.getByRole('button', { name: 'Ambil ulang website', exact: true }).click();
    await dialog.getByText('Rak sepatu Capella. Harga Rp694.000. Informasi produk dari katalog toko.', { exact: true }).waitFor();
    assert.match(await dialog.locator('[aria-current="step"]').innerText(), /Susun draf/);
    assert.ok(await dialog.getByRole('checkbox', { name: 'Pilih Belum dimuat', exact: true }).isDisabled());
    await dialog.getByRole('button', { name: 'Pilih semua', exact: true }).click();
    await dialog.getByRole('button', { name: 'Susun draf dari 2 halaman', exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Pilih yang gagal disusun', exact: true }).click();
    assert.ok(await dialog.getByRole('checkbox', { name: 'Pilih Galon Club', exact: true }).isChecked());
    assert.equal(await dialog.getByRole('checkbox', { name: 'Pilih Rak sepatu', exact: true }).isChecked(), false);
    assert.equal(await dialog.evaluate(node => node.scrollWidth > node.clientWidth + 1), false, `Dialog overflow ${width}`);
    assert.deepEqual(errors, []);
    assert.deepEqual(writes, ['/api/agents/1/crawl']);
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/crawl-ready-${width}.png` });
    console.log(JSON.stringify({ width, passed: true, flow: 'reject loading -> refetch -> inspect source -> select only eligible pages' }));
    await page.close();
  }
} finally { await browser.close(); }
