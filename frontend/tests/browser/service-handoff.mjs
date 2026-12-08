// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const base = process.env.APP_URL || 'http://127.0.0.1:8181/app';
try {
  for (const width of [1440, 768, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1100 } });
    const errors = [], writes = [], conversationReads = [];
    let failSettings = false;
    const agent = { id: 1, name: 'CS Nusa', number: '6281987654321', ai_enabled: true, agentic_enabled: true, system_prompt: 'Asisten toko.', tone: 'ramah', response_length: 'short' };
    const form = { id: 1, name: 'Pembelian', agent_id: 1, goal: 'Mencatat permintaan pelanggan', enabled: true, handoff: true, intent_hints_json: '[]', success_message: '', steps_json: JSON.stringify([{ key: 'field_123', label: 'Boleh dibantu nama lengkapnya?', summary_label: 'Nama lengkap', type: 'text', required: true }]) };
    const handoff = { id: 1, sender: '6281111111111', status: 'waiting', last_msg: 'Mau dibantu cek permintaan saya', summary: 'Nama lengkap: edi', reason: 'needs_review', assigned_user_id: 0 };
    const user = { id: 7, name: 'Operator', role: 'admin' };
    let settings = { enabled: false, number: '', dashboard_url: '' };
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', async route => {
      const req = route.request(), u = new URL(req.url()), p = u.pathname;
      let data = { data: [] }, status = 200;
      if (req.method() !== 'GET' && !p.endsWith('/inbox/client-debug')) writes.push(p);
      if (p === '/api/login') data = { token: 'fixture', user };
      else if (p === '/api/agents') data = { data: [agent] };
      else if (p === '/api/agents-status') data = { data: { 1: 'connected' } };
      else if (p.endsWith('/handoff-notifications')) {
        if (req.method() === 'PUT') {
          if (failSettings) { status = 500; data = { error: 'Pengaturan belum tersimpan. Coba lagi.' }; }
          else { settings = req.postDataJSON(); data = { settings }; }
        } else data = { settings, latest: null };
      } else if (p.endsWith('/ai-forms')) data = { data: [form] };
      else if (p.endsWith('/ai-forms/1') && req.method() === 'PUT') { Object.assign(form, req.postDataJSON()); data = { data: form }; }
      else if (p.endsWith('/knowledge-usage')) data = { used_chars: 0, max_chars: 0, max_pages: 0 };
      else if (p.endsWith('/crawl')) data = { job: null, pages: [] };
      else if (p.endsWith('/status')) data = { status: 'connected', number: agent.number };
      else if (p.includes('unread')) data = { total_unread: 0, total_needs_human: 1, data: [] };
      else if (p.endsWith('/handoffs')) data = { data: [handoff] };
      else if (p.endsWith('/claim')) { handoff.status = 'handling'; handoff.assigned_user_id = 7; data = { message: 'claimed' }; }
      else if (p.endsWith('/contacts')) data = { data: [{ sender: '6281222222222', name: 'Kontak lain', last_msg: 'Halo', unread_count: 0 }, { sender: handoff.sender, name: 'Edi', last_msg: handoff.last_msg, unread_count: 0, needs_human: true }] };
      else if (p.endsWith('/conversation')) { conversationReads.push(u.searchParams.get('sender')); data = { data: [], sender: handoff.sender, has_more: false, handoff, needs_human: true }; }
      else if (p.includes('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      else if (p.endsWith('/history-sync')) data = { data: { state: 'idle', progress: 0, imported: 0, skipped: 0 } };
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    });
    await page.addInitScript(() => {
      if (!localStorage.getItem('fixture_initialized')) {
        localStorage.setItem('fixture_initialized', 'true');
        localStorage.setItem('token', 'fixture');
        localStorage.setItem('user', JSON.stringify({ name: 'Admin', role: 'admin' }));
        localStorage.setItem('wai_tab', 'knowledge');
        localStorage.setItem('wai_agent', '1');
      }
    });
    await page.goto(base);
    await page.getByRole('button', { name: /Layanan yang bisa dibantu AI/ }).click();
    const services = page.getByRole('region', { name: /Layanan yang bisa dibantu AI/ });
    await services.getByRole('button', { name: 'Edit', exact: true }).click();
    const name = services.getByRole('textbox', { name: 'Nama data 1', exact: true });
    const question = services.getByRole('textbox', { name: 'Pertanyaan ke pelanggan 1', exact: true });
    assert.equal(await name.inputValue(), 'Nama lengkap');
    assert.equal(await question.inputValue(), 'Boleh dibantu nama lengkapnya?');
    await name.fill('Nama pemesan');
    await services.getByText('Nama pemesan: Jawaban pelanggan', { exact: true }).waitFor();
    if (process.env.SCREENSHOT_DIR) await services.screenshot({ path: `${process.env.SCREENSHOT_DIR}/service-labels-${width}.png` });
    await services.getByRole('button', { name: 'Simpan perubahan', exact: true }).click();
    await page.waitForFunction(() => document.body.innerText.includes('Form AI diperbarui.'));
    const savedSteps = JSON.parse(form.steps_json);
    assert.equal(savedSteps[0].summary_label, 'Nama pemesan');
    assert.equal(savedSteps[0].label, 'Boleh dibantu nama lengkapnya?');
    assert.equal(form.handoff, true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `Form overflow ${width}`);

    await page.evaluate(() => localStorage.setItem('wai_tab', 'handoff'));
    await page.reload();
    await page.getByText('Notifikasi WhatsApp CS', { exact: true }).waitFor();
    await page.getByRole('switch', { name: 'Kirim WhatsApp saat ada pengalihan baru ke CS' }).check();
    await page.getByRole('textbox', { name: 'Nomor WhatsApp khusus CS' }).fill('6281234567890');
    await page.getByRole('textbox', { name: 'Alamat dashboard untuk tautan Inbox (opsional)' }).fill('https://chat.example.com/app');
    const save = page.getByRole('button', { name: 'Simpan notifikasi', exact: true });
    assert.ok(await save.evaluate(button => button.getBoundingClientRect().height >= 44));
    failSettings = true;
    await save.click();
    await page.getByText('Pengaturan belum tersimpan. Coba lagi.', { exact: true }).waitFor();
    assert.equal(settings.enabled, false, 'Failed save must not claim active delivery');
    failSettings = false;
    await save.click();
    await page.getByText('Aktif · +6281234567890', { exact: true }).waitFor();
    assert.deepEqual(settings, { enabled: true, number: '6281234567890', dashboard_url: 'https://chat.example.com/app' });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `Notification overflow ${width}`);
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/handoff-settings-${width}.png`, fullPage: true });

    // A notification link must survive login and open the requested conversation,
    // even when a different contact is first in the Inbox list.
    await page.evaluate(() => { localStorage.removeItem('token'); localStorage.removeItem('user'); });
    user.role = 'cs';
    await page.goto(`${base}?tab=inbox&agent=1&sender=${handoff.sender}`);
    await page.getByRole('textbox', { name: 'Username', exact: true }).fill('fixture_cs');
    await page.getByLabel('Password', { exact: true }).fill('fixture_password');
    await page.getByRole('button', { name: 'Masuk', exact: true }).click();
    await page.getByRole('button', { name: 'Ambil percakapan', exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('sender'), handoff.sender);
    assert.equal(conversationReads.at(-1), handoff.sender);
    await page.getByRole('button', { name: 'Ambil percakapan', exact: true }).click();
    await page.getByRole('button', { name: 'Ambil percakapan', exact: true }).waitFor({ state: 'hidden' });
    assert.equal(handoff.assigned_user_id, 7);

    await page.goto(`${base}?tab=inbox&agent=999&sender=${handoff.sender}`);
    await page.getByText('Percakapan dari notifikasi ini tidak tersedia untuk akun Anda. Minta admin memeriksa penugasan nomor CS.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Ambil percakapan', exact: true }).count(), 0);
    assert.deepEqual(errors, []);
    assert.equal(writes.some(p => /\/send(?:-|$)|test-chat/.test(p)), false, 'Browser test must never send customer messages or invoke a provider');
    console.log(JSON.stringify({ width, passed: true, flow: 'edit summary label -> save notification -> failed save -> login from Inbox link -> CS claim -> reject unassigned link' }));
    await page.close();
  }
} finally { await browser.close(); }
