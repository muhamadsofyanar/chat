// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = (process.env.APP_URL || 'http://127.0.0.1:8181/app').replace(/\/app.*$/, '');
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });

async function fixture(page, role, tab) {
  const agent = {
    id: 1,
    name: 'CS Penjualan',
    number: '',
    ai_enabled: false,
    agentic_enabled: true,
    system_prompt: '',
    tone: 'ramah',
    response_length: 'balanced',
    permissions: { connect: true, manage_ai: true },
  };
  const state = {
    agent,
    status: 'disconnected',
    writes: [],
    reads: [],
    empty: false,
    error: false,
    users: [
      {
        id: 7,
        name: 'CS Lama',
        username: 'cs.lama',
        role: 'cs',
        active: true,
        agent_ids: [1],
        can_connect: false,
        can_manage_ai: false,
      },
    ],
    facts: [
      {
        id: 101,
        agent_id: 1,
        question: 'Jam operasional toko',
        answer: 'Senin sampai Jumat, pukul 08.00 sampai 17.00.',
        source: 'manual',
        source_excerpt: 'Senin sampai Jumat, pukul 08.00 sampai 17.00.',
        review_status: 'draft',
        active: false,
        scope: 'general',
      },
    ],
  };
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      method = req.method();
    if (method !== 'GET' && !path.includes('/inbox/client-debug'))
      state.writes.push({ path, body: req.postDataJSON() });
    if (method === 'GET') state.reads.push(path);
    let data = { data: [] },
      status = 200;
    if (path === '/api/login') {
      state.empty = true;
      data = { token: 'next-user-fixture', user: { id: 8, name: 'Sari', role: 'cs' } };
    } else if (path === '/api/agents' && method === 'GET') {
      data = { data: state.empty ? [] : [agent] };
      if (state.error) status = 503;
    } else if (path === '/api/agents/1' && method === 'PUT') {
      Object.assign(agent, req.postDataJSON());
      data = { data: agent };
    } else if (path === '/api/agents-status') data = { data: { 1: state.status } };
    else if (path === '/api/team/users' && method === 'GET') data = { data: state.users };
    else if (path === '/api/team/users' && method === 'POST') {
      const user = { ...req.postDataJSON(), id: 8, role: 'cs', agent_ids: [2] };
      state.users.push(user);
      data = { data: user };
    } else if (path.startsWith('/api/team/users/') && method === 'PUT') {
      Object.assign(
        state.users.find((u) => u.id === Number(path.split('/').at(-1))),
        req.postDataJSON(),
      );
      data = { message: 'Tersimpan' };
    } else if (path.endsWith('/wa/connect')) {
      state.status = 'qr';
      data = { status: 'qr' };
    } else if (path.endsWith('/wa/status'))
      data = {
        status: state.status,
        qr: state.status === 'qr' ? 'fixture-only-qr-not-a-real-session' : '',
        qr_ttl: 60,
        number: agent.number,
      };
    else if (path.includes('unread'))
      data = { total_unread: 2, total_needs_human: 0, data: [{ agent_id: 1, unread_count: 2 }] };
    else if (path.endsWith('/knowledge')) data = { data: state.facts };
    else if (path.endsWith('/knowledge-usage')) data = { used_chars: 0, max_chars: 0, max_pages: 0 };
    else if (path.endsWith('/review')) {
      state.facts[0].active = true;
      state.facts[0].review_status = 'published';
      data = { data: state.facts[0] };
    } else if (path.endsWith('/crawl')) data = { job: null, pages: [] };
    else if (path.endsWith('/handoff-notifications'))
      data = { settings: { enabled: false, number: '', dashboard_url: '' }, latest: null };
    else if (path.includes('/events'))
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  });
  await page.addInitScript(
    ({ role, tab }) => {
      if (!localStorage.getItem('cs_fixture')) {
        localStorage.setItem('cs_fixture', '1');
        localStorage.setItem('token', 'fixture');
        localStorage.setItem('user', JSON.stringify({ id: 7, name: 'Andi', role }));
        localStorage.setItem('wai_tab', tab);
        localStorage.setItem('wai_agent', '1');
      }
    },
    { role, tab },
  );
  return state;
}
async function navigate(page, name) {
  const menu = page.getByRole('button', { name: 'Buka menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole('navigation', { name: 'Menu utama' })
    .getByRole('button', { name, exact: true })
    .click();
}
async function fits(page, label) {
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
    false,
    `${label}: viewport overflow`,
  );
  for (const node of [page.locator('main').last(), page.getByRole('dialog')]) {
    if ((await node.count()) && (await node.isVisible()))
      assert.equal(
        await node.evaluate((n) => n.scrollWidth > n.clientWidth + 1),
        false,
        `${label}: container overflow`,
      );
  }
}
async function capture(page, name) {
  if (screenshots) await page.screenshot({ path: `${screenshots}/${name}.png`, fullPage: true });
}
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
try {
  for (const width of [1440, 768, 390, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 960 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const state = await fixture(page, 'cs', 'dashboard');
    await page.goto(`${base}/app`);
    await page.getByText('Mulai dari sini', { exact: true }).waitFor();
    await fits(page, `CS home ${width}`);
    await capture(page, `cs-home-${width}`);
    assert.equal(
      await page.getByRole('navigation').getByRole('button', { name: 'Pengguna CS', exact: true }).count(),
      0,
    );
    await page.getByRole('button', { name: 'Scan QR', exact: true }).first().click();
    const qr = page.getByRole('dialog', { name: 'Tautkan WhatsApp', exact: true });
    await qr.getByRole('img', { name: 'Kode QR WhatsApp' }).waitFor();
    await fits(page, `QR ${width}`);
    assert.ok(state.writes.some((w) => w.path === '/api/agents/1/wa/connect'));
    await qr.getByRole('button', { name: 'Tutup', exact: true }).click();
    if (width === 1440 || width === 390) {
      await page.getByRole('button', { name: 'Atur persona', exact: true }).click();
      await page
        .getByLabel('Instruksi persona', { exact: true })
        .fill('Asisten toko. Bantu pelanggan memakai sumber resmi. Jika belum pasti, minta bantuan CS.');
      await page.getByRole('radio', { name: /Detail dan terstruktur/ }).check();
      await page.getByRole('button', { name: 'Simpan & lanjut ke pengetahuan', exact: true }).click();
      await page.getByRole('tab', { name: 'Perlu ditinjau (1)', exact: true }).click();
      await page.getByRole('button', { name: 'Tinjau', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Terbitkan', exact: true }).click();
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
      await fits(page, `Knowledge ${width}`);
      assert.ok(
        state.writes.some((w) => w.path === '/api/agents/1' && w.body.response_length === 'detailed'),
      );
      await navigate(page, 'Simulasi AI');
      await page.getByRole('button', { name: /Kirim/ }).waitFor();
      await fits(page, `Simulator ${width}`);
      await capture(page, `cs-simulator-${width}`);
      assert.equal(
        state.reads.some((path) => path.includes('/settings/') || /\/agents\/[2-9]/.test(path)),
        false,
        'CS queried another workspace or global settings',
      );
    }
    state.agent.permissions = { connect: false, manage_ai: false };
    await page.reload();
    await navigate(page, 'WhatsApp Saya');
    await page.getByText('Admin mengelola koneksi nomor ini.', { exact: false }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Scan QR', exact: true }).count(), 0);
    assert.equal(
      await page.getByRole('navigation').getByRole('button', { name: 'Asisten AI', exact: true }).count(),
      0,
    );
    state.empty = true;
    await page.reload();
    await page.getByText('Belum ada nomor yang ditugaskan', { exact: true }).waitFor();
    await fits(page, `Empty ${width}`);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({ role: 'cs', width, passed: true, mutations: state.writes.map((w) => w.path) }),
    );
    await page.close();
  }
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 960 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const state = await fixture(page, 'admin', 'team');
    await page.goto(`${base}/app`);
    await page.getByText('Akun tim', { exact: true }).waitFor();
    await fits(page, `Admin ${width}`);
    await capture(page, `team-${width}`);
    await page.getByRole('button', { name: 'Kelola CS Lama', exact: true }).click();
    let dialog = page.getByRole('dialog');
    assert.equal(
      await dialog.getByRole('button', { name: /Inbox saja/ }).getAttribute('aria-pressed'),
      'true',
    );
    await dialog.getByRole('button', { name: /Mandiri/ }).click();
    await dialog.getByRole('button', { name: 'Simpan akses', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(
      state.writes.some((w) => w.path === '/api/team/users/7' && w.body.can_connect && w.body.can_manage_ai),
    );
    await page.getByRole('button', { name: 'Tambah akun CS', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel(/^Nama CS/).fill('Sari');
    await dialog.getByLabel(/^Username/).fill('cs.sari');
    await dialog.getByLabel(/^Password/).fill('fixture-test-123');
    await fits(page, `New CS dialog ${width}`);
    await capture(page, `team-dialog-${width}`);
    assert.ok(
      await dialog
        .getByRole('button', { name: 'Buat akun CS', exact: true })
        .evaluate((n) => n.getBoundingClientRect().height >= 44),
    );
    await dialog.getByRole('button', { name: 'Buat akun CS', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByText('@cs.sari', { exact: true }).waitFor();
    const payload = state.writes.find((w) => w.path === '/api/team/users').body;
    assert.deepEqual(
      [payload.create_agent, payload.can_connect, payload.can_manage_ai, payload.agent_ids],
      [true, true, true, []],
    );
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        role: 'admin',
        width,
        passed: true,
        flow: 'upgrade existing access -> create account and new WhatsApp slot',
      }),
    );
    await page.close();
  }
  // Login via the same React application must clear the preceding user's query cache.
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await fixture(page, 'admin', 'team');
  await page.goto(`${base}/app`);
  await page.getByText('@cs.lama', { exact: true }).waitFor();
  await page.evaluate(() => {
    history.pushState({}, '', '/login');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.getByLabel('Username', { exact: true }).fill('cs.sari');
  await page.getByLabel('Password', { exact: true }).fill('fixture-login-123');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByText('Belum ada nomor yang ditugaskan', { exact: true }).waitFor();
  assert.equal(await page.getByText('CS Penjualan', { exact: true }).count(), 0);
  assert.equal(await page.getByText('@cs.lama', { exact: true }).count(), 0);
  console.log(JSON.stringify({ accountSwitchCacheIsolation: true }));
  await page.close();
} finally {
  await browser.close();
}
