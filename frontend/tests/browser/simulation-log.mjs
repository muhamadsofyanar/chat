// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1050 } });
    const errors = [], writes = [], records = new Map(), sessions = [];
    let correctionPublished = false;
    let finish;
    page.on('pageerror', error => errors.push(error.message));
    await page.route(url => url.pathname.startsWith('/api/'), async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      let data = { data: [] }, status = 200;
      if (req.method() !== 'GET' && !path.endsWith('/inbox/client-debug')) writes.push(path);
      if (path === '/api/agents') data = { data: [{ id: 1, name: 'CS Nusa', agentic_enabled: true, response_length: 'short', ai_enabled: false }] };
      else if (path.endsWith('/test-chat')) {
        const body = req.postDataJSON();
        if (correctionPublished) { assert.deepEqual(body.history, []); assert.equal(body.service_session, null); assert.equal(body.message, 'Aturan pengembalian Paket Nusa'); }
        assert.match(body.turn_id, /^[a-f0-9-]{36}$/);
        sessions.push(body.session_id);
        const record = { agent_id: 1, turn_id: body.turn_id, session_id: body.session_id, status: 'running', content_mode: width === 1440 ? 'metadata' : 'debug', events: [{ seq: 1, stage: 'started', status: 'running', elapsed_ms: 0 }] };
        records.set(body.turn_id, record);
        await new Promise(resolve => { finish = resolve; setTimeout(resolve, 20000); });
        record.status = 'completed';
        record.events.push({ seq: record.events.length + 1, stage: 'answer_ready', status: 'completed', elapsed_ms: 1500 });
        record.events.push({ seq: record.events.length + 1, stage: 'finished', status: 'completed', elapsed_ms: 1600 });
        data = { reply: correctionPublished ? 'Retur maksimal 7 hari dan barang belum dipakai.' : 'Retur maksimal 7 hari.', escalate: false, turn_id: body.turn_id, session_id: body.session_id, log_saved: true, response_mode: 'short', response_chars: 22, response_validated: true, response_kind: 'answer', response_max_chars: 500 };
      } else if (path.includes('/test-chat/logs/')) {
        const id = path.split('/logs/')[1].split('/')[0], record = records.get(id);
        if (!record) { status = 404; data = { error: 'Log belum tersedia' }; }
        else if (path.endsWith('/feedback')) {
          record.events.push({ seq: record.events.length + 1, stage: 'feedback', status: 'saved', elapsed_ms: 2000, data: req.postDataJSON() });
          data = { saved: true };
        } else if (path.endsWith('/correction')) {
          data = { data: { id: 77, ...req.postDataJSON(), source: 'correction', review_status: 'draft', active: false, scope: 'general', updated_at: '2026-09-09T03:00:00Z' } };
        } else {
          if (record.status === 'running' && record.events.length === 1) record.events.push({ seq: 2, stage: 'answer_recovery', status: 'running', elapsed_ms: 200, data: { issue: 'answer_check_missing' } }, { seq: 3, stage: 'tool_started', name: 'search_knowledge', status: 'running', elapsed_ms: 400 });
          data = record;
        }
      } else if (path.endsWith('/knowledge/77/review')) {
        if (!req.postDataJSON().replace_ids?.includes(12)) {
          status = 409; data = { error: 'Periksa versi aktif terlebih dahulu.', conflicts: [{ id: 12, question: 'Syarat retur', answer: 'Retur maksimal 7 hari.', scope: 'general' }] };
        } else { correctionPublished = true; data = { data: { id: 77, review_status: 'published', active: true } }; }
      } else if (path.includes('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      else if (path.endsWith('/knowledge-usage')) data = { used_chars: 0, max_chars: 0, max_pages: 0 };
      else if (path.endsWith('/crawl')) data = { job: null, pages: [] };
      else if (path.endsWith('/status')) data = { status: 'connected' };
      else if (path.includes('unread')) data = { total_unread: 0, total_needs_human: 0, data: [] };
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    });
    await page.addInitScript(() => { localStorage.setItem('token', 'fixture'); localStorage.setItem('user', JSON.stringify({ name: 'Admin', role: 'admin' })); localStorage.setItem('wai_tab', 'coba-chat'); localStorage.setItem('wai_agent', '1'); });
    await page.goto(process.env.APP_URL || 'http://127.0.0.1:8181/app');
    const input = page.getByRole('textbox', { name: 'Pesan simulasi', exact: true });
    await input.fill('Apa syarat retur?');
    await page.getByRole('button', { name: 'Kirim pesan simulasi', exact: true }).click();
    await page.getByText('Mencari pengetahuan', { exact: true }).first().waitFor();
    assert.equal(await page.getByText('Retur maksimal 7 hari.', { exact: true }).count(), 0, 'Progress appears before final reply');
    await page.locator('summary').filter({ hasText: 'Lihat proses langsung' }).click();
    await page.getByText('Melanjutkan pemeriksaan yang terlewat', { exact: true }).waitFor();
    await page.getByText('Model belum menjalankan pemeriksaan jawaban', { exact: true }).waitFor();
    const current = [...records.values()].at(-1);
    current.events.push(
      { seq: 4, stage: 'tool_completed', name: 'search_knowledge', status: 'rejected', elapsed_ms: 800, data: { issue: 'tool_budget_exhausted' } },
      { seq: 5, stage: 'answer_synthesis', status: 'running', elapsed_ms: 900 },
    );
    await page.getByText('Mencari pengetahuan · jatah habis', { exact: true }).waitFor();
    await page.getByText('Menyelesaikan jawaban dari hasil pemeriksaan yang tersedia', { exact: true }).first().waitFor();
    assert.equal(await page.getByText('Pengujian gagal', { exact: true }).count(), 0, 'A recoverable tool limit is not a failed simulation');
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/simulation-live-${width}.png` });
    finish();
    await page.getByText('Retur maksimal 7 hari.', { exact: true }).waitFor();
    assert.equal(await page.locator('[data-testid="simulation-diagnostics"] details[open]').count(), 0, 'Progress auto-closes when the response arrives');
    await page.locator('summary').filter({ hasText: 'Lihat proses & durasi' }).click();
    await page.getByText('Jawaban yang lolos siap dikirim', { exact: true }).waitFor();
    await page.getByText(width === 1440 ? /Isi percakapan dan hasil tool tidak disimpan dalam mode standar/ : /Mode diagnostik isi aktif/).waitFor();
    const downloaded = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Unduh log uji' }).click();
    assert.match((await downloaded).suggestedFilename(), /^simulasi-ai-.*\.json$/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `Overflow ${width}`);
    assert.deepEqual(errors, []);
    await page.getByRole('button', { name: 'Koreksi & ajarkan', exact: true }).click();
    await page.getByRole('textbox', { name: 'Pertanyaan / topik yang dijawab', exact: true }).fill('Aturan pengembalian Paket Nusa');
    await page.getByRole('textbox', { name: 'Jawaban yang benar', exact: true }).fill('Retur maksimal 7 hari dan barang belum dipakai.');
    await page.getByRole('button', { name: 'Terbitkan koreksi', exact: true }).click();
    await page.getByText('Periksa versi aktif yang akan diganti', { exact: true }).waitFor();
    assert.equal(correctionPublished, false, 'Conflicting facts cannot be replaced silently');
    await page.getByRole('checkbox', { name: 'Ganti: Syarat retur' }).check();
    await page.getByRole('button', { name: 'Terbitkan koreksi', exact: true }).click();
    await page.getByText(/Koreksi terbit. Uji ulang/).waitFor();
    assert.equal(correctionPublished, true);
    assert.equal(writes.length, 4, 'Simulator, one draft and two publication attempts only');
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/simulation-feedback-${width}.png` });
    await page.getByRole('button', { name: 'Uji ulang koreksi', exact: true }).click();
    await page.getByText('Mencari pengetahuan', { exact: true }).first().waitFor();
    assert.notEqual(sessions[0], sessions[1], 'Reset starts a new trace session');
    finish();
    await page.getByText('Retur maksimal 7 hari dan barang belum dipakai.', { exact: true }).waitFor();
    console.log(JSON.stringify({ width, passed: true, flow: 'live tool -> export -> edited correction -> reviewed replacement -> fresh retest' }));
    await page.close();
  }
} finally { await browser.close(); }
