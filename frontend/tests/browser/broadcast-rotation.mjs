// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });

try {
  for (const width of [1440, 768, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1050 } });
    const errors = [], simulations = [], broadcasts = [], resumes = [];
    const agents = [
      { id: 1, name: 'CS Utama', number: '628000000001' },
      { id: 2, name: 'CS Toko', number: '628000000002' },
      { id: 3, name: 'CS Cabang', number: '628000000003' },
    ];
    const statuses = { 1: 'connected', 2: 'connected', 3: 'disconnected' };
    const campaign = { id: 77, agent_id: 1, status: 'interrupted', message: 'Jadwal layanan September', total: 60, sent: 30, failed: 0, skipped: 0, min_delay: 10, max_delay: 30, rest_every: 25, rest_duration: 90, created_at: '2026-09-08T01:00:00Z' };
    const quarantine = { reason: 'disconnect', reason_label: 'Terputus', active: true, advice: 'Hubungkan kembali nomor melalui menu perangkat.', at: '2026-09-08T01:10:00Z', until: '2026-09-08T01:10:45Z' };
    let failSimulation = false, holdSimulation = false, finishSimulation;
    page.on('pageerror', error => errors.push(error.message));
    // Every API request is intercepted. No real send, connect, or database write.
    await page.route('**/api/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      if (!path.startsWith('/api/')) return route.continue();
      let data = { data: [] }, status = 200;
      if (path === '/api/agents') data = { data: agents };
      else if (path === '/api/agents-status') data = { data: statuses };
      else if (path.endsWith('/broadcast/rotation-test')) {
        const body = req.postDataJSON();
        simulations.push({ path, ids: body.agent_ids });
        if (holdSimulation) await new Promise(resolve => { finishSimulation = resolve; });
        if (failSimulation) { status = 409; data = { error: 'Nomor pengirim terputus saat simulasi. Periksa kembali.' }; }
        else data = { data: {
          pool_size: body.agent_ids.length, sample_size: 60, failed_agent_id: body.agent_ids[0], reassigned: 30, messages_sent: 0,
          agents: body.agent_ids.map((id, i) => ({ ...agents.find(a => a.id === id), initial_count: 30, after_failover_count: i ? 60 : 0, simulated_failed: !i })),
        } };
      } else if (path.endsWith('/broadcast') && req.method() === 'POST') {
        broadcasts.push(req.postData());
        data = { data: { id: 99 } };
      } else if (path.endsWith('/broadcasts/77/resume')) {
        resumes.push(path);
        campaign.status = 'resuming';
        data = { status: 'resuming', pending: 30 };
      } else if (path.endsWith('/broadcasts/77')) data = { data: {
        broadcast: campaign, recipients: [], rotation: {
          enabled: true, pool_size: 2, quarantine_active: 1, quarantine: [{ ...quarantine, agent_id: 1 }],
          agents: agents.slice(0, 2).map((agent, i) => ({ ...agent, role: i ? 'backup' : 'primary', connected: !!i, pending_count: i ? 0 : 30, sent_count: i ? 30 : 0, failed_count: 0, skipped_count: 0, quarantine: i ? null : quarantine })),
        },
      } };
      else if (path.endsWith('/broadcasts')) data = { data: [campaign], total: 1, limit: 10 };
      else if (path.endsWith('/status')) data = { status: 'connected' };
      else if (path.includes('unread')) data = { total_unread: 0, total_needs_human: 0, data: [] };
      else if (path.includes('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      else if (req.method() !== 'GET' && !path.endsWith('/inbox/client-debug')) {
        errors.push(`Unexpected write: ${req.method()} ${path}`);
        status = 400;
      }
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    });
    await page.addInitScript(() => {
      localStorage.setItem('token', 'fixture');
      localStorage.setItem('user', JSON.stringify({ name: 'Admin', role: 'admin' }));
      localStorage.setItem('wai_tab', 'broadcast');
      localStorage.setItem('wai_agent', '1');
    });
    await page.goto(process.env.APP_URL || 'http://127.0.0.1:8181/app');
    const openComposer = async () => {
      await page.getByRole('button', { name: 'Buat Blast', exact: true }).click();
      await page.getByRole('textbox', { name: 'Pesan', exact: true }).fill('Halo, jadwal layanan minggu ini.');
      await page.getByRole('textbox', { name: 'Tempel data penerima', exact: true }).fill('6281333333399,Budi');
      await page.getByRole('button', { name: /^Pengaturan pengiriman/ }).click();
    };
    await openComposer();
    const section = page.getByRole('region', { name: 'Rotasi & cadangan nomor' });
    const primary = section.getByRole('checkbox', { name: 'Nomor utama CS Utama', exact: true });
    const extra = section.getByRole('checkbox', { name: 'Pilih CS Toko', exact: true });
    const offline = section.getByRole('checkbox', { name: 'Pilih CS Cabang', exact: true });
    const simulate = section.getByRole('button', { name: 'Simulasikan peralihan', exact: true });
    const result = section.getByRole('status', { name: 'Hasil simulasi peralihan' });
    await primary.waitFor();
    assert(await primary.isChecked());
    assert(await primary.isDisabled());
    assert(await offline.isDisabled(), 'Offline senders remain visible but cannot be added');
    await extra.check();
    await simulate.click();
    await result.waitFor();
    assert.deepEqual(simulations.at(-1).ids, [1, 2]);
    await section.getByRole('button', { name: 'Lihat rincian simulasi' }).click();
    await section.getByText('30 awal → 0 setelah dialihkan').waitFor();
    assert.equal(broadcasts.length, 0, 'A simulation never creates a broadcast');
    await section.scrollIntoViewIfNeeded();
    if (screenshots) await section.screenshot({ path: `${screenshots}/rotation-${width}.png` });

    // While a simulation is running, changing the selection must invalidate it.
    holdSimulation = true;
    await simulate.click();
    await section.getByRole('button', { name: 'Menjalankan simulasi…' }).waitFor();
    while (!finishSimulation) await new Promise(resolve => setTimeout(resolve, 20));
    await extra.uncheck();
    await extra.check();
    const oldResponse = page.waitForResponse(response => response.url().endsWith('/broadcast/rotation-test'));
    finishSimulation();
    await oldResponse;
    assert.equal(await result.count(), 0, 'An old response must not appear after selecting the same pool again');
    holdSimulation = false;

    failSimulation = true;
    await simulate.click();
    await section.getByText('Nomor pengirim terputus saat simulasi. Periksa kembali.').waitFor();
    assert.equal(await result.count(), 0, 'A failed simulation is not shown as success');
    failSimulation = false;

    const send = page.getByRole('button', { name: 'Mulai Blast (1)', exact: true });
    assert(await send.isEnabled());
    await simulate.click();
    await result.waitFor();
    statuses[2] = 'disconnected';
    await section.getByText(/Ada nomor tambahan yang belum tersambung/).waitFor();
    assert.equal(await result.count(), 0, 'Connection changes clear an outdated simulation');
    assert(await extra.isChecked(), 'Disconnected selections must stay visible');
    assert(await extra.isEnabled(), 'A disconnected selection can still be removed');
    assert(await send.isDisabled(), 'An invalid pool cannot start a broadcast');
    assert(await simulate.isDisabled());
    if (screenshots) await section.screenshot({ path: `${screenshots}/rotation-disconnected-${width}.png` });
    await extra.uncheck();
    assert(await send.isEnabled(), 'Removing the disconnected sender restores a valid single-sender draft');
    statuses[2] = 'connected';
    await page.waitForFunction(() => !document.querySelector('[aria-label="Pilih CS Toko"]').disabled);
    await extra.check();

    // Changing the primary CS clears only its rotation selection, including returning to it.
    await page.getByRole('button', { name: 'Tutup editor Blast', exact: true }).click();
    await page.getByRole('combobox', { name: 'Nomor CS', exact: true }).click();
    await page.getByRole('option', { name: /CS Toko/ }).click();
    await openComposer();
    await section.getByText('Mengirim dengan nomor utama saja', { exact: true }).waitFor();
    assert.equal(await result.count(), 0);
    await page.getByRole('button', { name: 'Tutup editor Blast', exact: true }).click();
    await page.getByRole('combobox', { name: 'Nomor CS', exact: true }).click();
    await page.getByRole('option', { name: /CS Utama/ }).click();
    await openComposer();
    assert.equal(await extra.isChecked(), false);
    await extra.check();
    await send.click();
    await page.getByRole('button', { name: 'Ya', exact: true }).click();
    await page.getByRole('dialog', { name: 'Buat Blast', exact: true }).waitFor({ state: 'hidden' });
    assert.equal(broadcasts.length, 1, 'Only the explicitly confirmed fixture broadcast is created');
    assert.match(broadcasts[0], /name="agent_ids"\r?\n\r?\n\[1,2\]/);
    await page.getByText(campaign.message, { exact: true }).filter({ visible: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Detail Blast', exact: true });
    const health = dialog.getByRole('region', { name: 'Status nomor pengirim', exact: true });
    await health.waitFor();
    assert.equal(await health.getByText('Cadangan', { exact: true }).count(), 0);
    await health.getByText('Tambahan', { exact: true }).waitFor();
    if (screenshots) await health.screenshot({ path: `${screenshots}/rotation-history-${width}.png` });
    await dialog.getByRole('button', { name: 'Coba lanjutkan (30)', exact: true }).click();
    await page.getByRole('button', { name: 'Ya', exact: true }).click();
    await page.getByText('Mencoba melanjutkan Blast.', { exact: true }).waitFor();
    assert.equal(resumes.length, 1, 'An interrupted campaign can be resumed from its detail');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `No overflow at ${width}px`);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ width, passed: true, simulations: simulations.length, mockedBroadcasts: broadcasts.length, mockedResumes: resumes.length }));
    await page.close();
  }
} finally { await browser.close(); }
