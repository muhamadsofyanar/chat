// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
// Every API request is intercepted: no provider settings or WhatsApp traffic are changed.
try {
  for (const width of [1440, 1024, 768, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1050 } });
    const errors = [], writes = [], catalogCalls = [];
    const config = { ai_provider: 'openrouter', api_key: 'sk-o****demo', api_model: 'vendor/demo', deepseek_api_key: '', deepseek_model: '', vision_model: 'vendor/vision', embedding_model: 'google/embeddinggemma-2' };
    let rejectSave = false, rejectCatalog = false, catalogDelay = 0, rejectLoad = false, configReads = 0;
    let dsModels = ['deepseek-flash', 'deepseek-v4-pro'];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      if (!path.startsWith('/api/')) return route.continue();
      let data = { data: [] }, status = 200;
      if (path === '/api/agents') data = { data: [{ id: 1, name: 'CS Nusa', agentic_enabled: true, response_length: 'short', ai_enabled: false }] };
      else if (path.endsWith('/settings/api-config')) {
        if (req.method() === 'PUT') {
          writes.push(req.postDataJSON());
          if (rejectSave) { status = 500; data = { error: 'Konfigurasi belum tersimpan. Coba lagi.' }; }
          else { Object.assign(config, req.postDataJSON()); if (config.deepseek_api_key) config.deepseek_api_key = 'fixt****-key'; data = { message: 'saved' }; }
        } else { configReads++; if (rejectLoad) { status = 503; data = { error: 'Pengaturan belum dapat dimuat' }; } else data = config; }
      } else if (path.endsWith('/settings/chat-models')) {
        const request = req.postDataJSON(); catalogCalls.push(request);
        if (request.provider === 'deepseek') {
          if (catalogDelay) await new Promise(resolve => setTimeout(resolve, catalogDelay));
          if (rejectCatalog) { status = 502; data = { error: 'Katalog DeepSeek belum dapat dihubungi' }; }
          else data = { data: dsModels.map(id => ({ id, name: id })) };
        } else data = { data: [{ id: 'vendor/demo', name: 'Demo' }] };
      } else if (path.endsWith('/settings/vision-models')) data = { data: [{ id: 'vendor/vision', name: 'Model gambar' }] };
      else if (path.endsWith('/settings/embedding-models')) data = { data: [{ id: 'openai/text-embedding-3-small', name: 'Embedding Small' }] };
      else if (path.endsWith('/settings/embedding-status')) data = { model: 'google/embeddinggemma-2', state: 'ready', message: 'EmbeddingGemma 2 aktif di mesin ini, tanpa API key embedding.' };
      else if (path.includes('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      else if (path.endsWith('/knowledge-usage')) data = { used_chars: 0, max_chars: 0, max_pages: 0 };
      else if (path.endsWith('/crawl')) data = { job: null, pages: [] };
      else if (path.endsWith('/status')) data = { status: 'connected' };
      else if (path.includes('unread')) data = { total_unread: 0, total_needs_human: 0, data: [] };
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) }).catch(() => {});
    });
    await page.addInitScript(() => { localStorage.setItem('token', 'fixture'); localStorage.setItem('user', JSON.stringify({ name: 'Admin', role: 'admin', is_super_admin: true })); localStorage.setItem('wai_tab', 'ai-model'); localStorage.setItem('wai_agent', '1'); });
    await page.goto(process.env.APP_URL || 'http://127.0.0.1:8181/app');
    const chooseProvider = async name => { await page.getByRole('combobox', { name: 'Penyedia AI', exact: true }).click(); await page.getByRole('option', { name, exact: true }).click(); };
    const dsSelect = page.getByRole('combobox', { name: 'Model DeepSeek', exact: true });
    assert.equal(await page.getByRole('region', { name: 'Nomor Customer Service' }).count(), 0, 'Global AI settings must not imply per-number configuration');
    await chooseProvider('DeepSeek');
    await page.getByLabel('API key DeepSeek', { exact: true }).fill('fixture-deepseek-key');
    await page.getByRole('button', { name: 'Muat model', exact: true }).first().click();
    await page.getByText('2 model tersedia dari DeepSeek.', { exact: true }).waitFor();
    await dsSelect.click();
    assert.equal(await page.getByRole('option').count(), 3); // placeholder plus two models
    await page.getByRole('option', { name: /^DeepSeek Flash/ }).click();
    await page.getByText(/membaca gambar secara native/).waitFor();
    assert.equal(config.ai_provider, 'openrouter', 'Catalog/selection must not activate provider');
    assert.equal(writes.length, 0);
    await dsSelect.click(); await page.getByRole('option', { name: /^DeepSeek V4 Pro/ }).click();
    const save = page.getByRole('button', { name: 'Simpan pengaturan', exact: true });
    assert.ok(await save.isEnabled());
    rejectSave = true; await save.click();
    await page.getByText('Konfigurasi belum tersimpan. Coba lagi.', { exact: true }).waitFor();
    assert.equal(config.ai_provider, 'openrouter');
    rejectSave = false; await save.click();
    await page.getByText('Konfigurasi AI disimpan. Model langsung aktif.', { exact: true }).waitFor();
    assert.equal(config.ai_provider, 'deepseek'); assert.equal(config.deepseek_model, 'deepseek-v4-pro');
    assert.equal(config.api_key, 'sk-o****demo', 'OpenRouter key remains unchanged');
    assert(!('api_key' in writes.at(-1)), 'Masked key must not be written as a replacement');
    // Reopening with a saved key must show the whole catalog automatically.
    const before = catalogCalls.length; await page.reload();
    await page.getByText('2 model tersedia dari DeepSeek.', { exact: true }).waitFor();
    assert.match(await dsSelect.textContent(), /DeepSeek V4 Pro/);
    assert(catalogCalls.slice(before).some(call => call.provider === 'deepseek' && call.api_key === ''));
    assert(await save.isDisabled());
    if (process.env.SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/ai-settings-${width}.png`, fullPage: true });
      await dsSelect.click(); await page.waitForTimeout(250);
      await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/ai-models-${width}.png`, fullPage: true });
      await page.keyboard.press('Escape');
    }
    // Failure and missing models must never silently replace a saved selection.
    rejectCatalog = true; await page.getByRole('button', { name: 'Muat model', exact: true }).first().click();
    await page.getByText(/Katalog DeepSeek belum dapat dihubungi/).waitFor();
    assert.match(await dsSelect.textContent(), /DeepSeek V4 Pro/); assert(await save.isDisabled());
    rejectCatalog = false; dsModels = ['deepseek-flash'];
    await page.getByRole('button', { name: 'Muat model', exact: true }).first().click();
    await page.getByText('1 model tersedia dari DeepSeek.', { exact: true }).waitFor();
    assert.match(await dsSelect.textContent(), /DeepSeek V4 Pro/); assert(await save.isDisabled());
    // Discard an in-flight response when its key is edited.
    catalogDelay = 500; dsModels = ['deepseek-flash', 'deepseek-v4-pro'];
    await page.getByRole('button', { name: 'Muat model', exact: true }).first().click();
    await page.getByLabel('API key DeepSeek', { exact: true }).fill('replacement-fixture');
    await page.waitForTimeout(650);
    assert.equal(await page.getByText('2 model tersedia dari DeepSeek.', { exact: true }).count(), 0);
    assert.match(await dsSelect.textContent(), /DeepSeek V4 Pro/);
    // Embedding runs locally; vision remains configurable for text-only chat models.
    assert.equal(await page.getByRole('button', { name: /Pengaturan tambahan/ }).count(), 0);
    await page.getByRole('combobox', { name: 'Model gambar OpenRouter' }).waitFor();
    assert.equal(await page.getByRole('combobox', { name: 'Model pencarian OpenRouter' }).count(), 0);
    await page.getByText('Google EmbeddingGemma 2', { exact: true }).waitFor();
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/ai-additional-${width}.png`, fullPage: true });
    await chooseProvider('OpenRouter');
    await page.getByText('1 model tersedia dari OpenRouter.', { exact: true }).first().waitFor();
    assert.match(await page.getByRole('combobox', { name: 'Model chat OpenRouter' }).textContent(), /Demo/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `Overflow ${width}`);
    catalogDelay = 0;
    await chooseProvider('DeepSeek');
    await page.getByLabel('API key DeepSeek', { exact: true }).fill('fixt****-key');
    await page.getByText('2 model tersedia dari DeepSeek.', { exact: true }).waitFor();
    await dsSelect.click(); await page.getByRole('option', { name: /^DeepSeek Flash/ }).click();
    await save.click();
    await page.getByText('DeepSeek Vision, mengikuti model utama', { exact: true }).waitFor();
    assert.equal(config.deepseek_model, 'deepseek-flash');
    // DeepSeek Vision works without requiring an unrelated OpenRouter key.
    config.api_key = ''; config.vision_model = ''; await page.reload();
    await page.getByText('2 model tersedia dari DeepSeek.', { exact: true }).waitFor();
    await page.getByText('DeepSeek Vision, mengikuti model utama', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: /Pengaturan tambahan/ }).count(), 0);
    assert.equal(await page.getByRole('combobox', { name: 'Model gambar OpenRouter' }).count(), 0);
    await page.getByText('Google EmbeddingGemma 2', { exact: true }).waitFor();
    await page.waitForTimeout(350);
    await page.evaluate(() => window.scrollTo(0, 0));
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/ai-vision-${width}.png`, fullPage: true });
    // Initial config errors cannot enable saving guessed/empty settings.
    rejectLoad = true; await page.reload();
    await page.getByText('Pengaturan belum dapat dimuat', { exact: true }).waitFor();
    assert.equal(await save.count(), 0);
    rejectLoad = false; const priorReads = configReads;
    await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
    await page.getByText('2 model tersedia dari DeepSeek.', { exact: true }).waitFor();
    assert.equal(configReads, priorReads + 1, 'Retry must not duplicate config requests');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ width, passed: true, flow: 'provider preview, two models, save failure/success, automatic catalog, preservation, cancellation, additional settings' }));
    await page.close();
  }
} finally { await browser.close(); }
