// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const reply = '*Pilihan paket*\n\n- Paket Basic: Rp190.000\n- Paket Pro: Rp200.000\n\n*Cara memesan*\n\n1. Pilih paket\n2. Kirim nama dan email\n\nHarga _belum termasuk pajak_. Lihat https://example.com/paket';
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1050 } });
    const errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', async route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      let data = { data: [] };
      if (request.method() !== 'GET' && !path.endsWith('/inbox/client-debug')) writes.push(path);
      if (path === '/api/agents') data = { data: [{ id: 1, name: 'CS Toko Uji', agentic_enabled: true, response_length: 'balanced', ai_enabled: false }] };
      else if (path.endsWith('/test-chat')) {
        const body = request.postDataJSON();
        data = { reply, escalate: false, turn_id: body.turn_id, session_id: body.session_id, log_saved: false, response_mode: 'balanced', response_chars: reply.length, response_validated: true, response_kind: 'answer', response_max_chars: 1200 };
      } else if (path.includes('/test-chat/logs/')) data = { status: 'completed', events: [] };
      else if (path.includes('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      else if (path.endsWith('/knowledge-usage')) data = { used_chars: 0, max_chars: 0, max_pages: 0 };
      else if (path.endsWith('/crawl')) data = { job: null, pages: [] };
      else if (path.endsWith('/status')) data = { status: 'connected' };
      else if (path.includes('unread')) data = { total_unread: 0, total_needs_human: 0, data: [] };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    });
    await page.addInitScript(() => {
      localStorage.setItem('token', 'fixture');
      localStorage.setItem('user', JSON.stringify({ name: 'Admin', role: 'admin' }));
      localStorage.setItem('wai_tab', 'coba-chat');
      localStorage.setItem('wai_agent', '1');
    });
    await page.goto(process.env.APP_URL || 'http://127.0.0.1:8181/app');
    await page.getByRole('textbox', { name: 'Pesan simulasi', exact: true }).fill('Harga paket dan cara memesan?');
    await page.getByRole('button', { name: 'Kirim pesan simulasi', exact: true }).click();
    const title = page.locator('strong').filter({ hasText: /^Pilihan paket$/ });
    await title.waitFor();
    const bubble = title.locator('..');
    assert.equal(await bubble.locator('em').innerText(), 'belum termasuk pajak');
    assert.equal(await bubble.locator('a').getAttribute('href'), 'https://example.com/paket');
    const layout = await bubble.evaluate(element => {
      function position(text) {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node; (node = walker.nextNode());) {
          const start = node.textContent.indexOf(text);
          if (start < 0) continue;
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, start + text.length);
          return range.getBoundingClientRect().toJSON();
        }
        throw new Error(`Missing text: ${text}`);
      }
      return {
        whiteSpace: getComputedStyle(element).whiteSpace,
        basic: position('- Paket Basic'), pro: position('- Paket Pro'),
        step1: position('1. Pilih paket'), step2: position('2. Kirim nama'),
        text: element.textContent,
      };
    });
    assert.equal(layout.whiteSpace, 'pre-wrap');
    assert.ok(layout.pro.y >= layout.basic.y + layout.basic.height, 'Prices occupy separate lines');
    assert.ok(layout.step2.y >= layout.step1.y + layout.step1.height, 'Steps occupy separate lines');
    assert.match(layout.text, /Pilihan paket\n\n- Paket Basic/);
    assert.match(layout.text, /Rp200\.000\n\nCara memesan/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `Overflow ${width}`);
    assert.deepEqual(errors, []);
    assert.equal(writes.length, 1, 'Only the mocked simulation is written');
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/reply-layout-${width}.png` });
    console.log(JSON.stringify({ width, passed: true, flow: 'WhatsApp bold, italic, links, price list, numbered steps and paragraph spacing' }));
    await page.close();
  }
} finally {
  await browser.close();
}
