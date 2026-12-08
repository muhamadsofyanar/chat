// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';

// Synthetic API fixtures only: no outgoing WhatsApp requests.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const artifacts = process.env.INBOX_ARTIFACTS || '/tmp/chatloop-inbox-parity';
await mkdir(artifacts, { recursive: true });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const sender = '628111111111';
const group = '120363000000001@g.us';
const contacts = [
  { sender: '0', name: 'WhatsApp Business', read_only: true, last_at: '2026-09-25T09:00:00Z', last_msg: 'Kabar dari WhatsApp' },
  { sender: group, name: 'Grup Member', is_group: true, last_at: '2026-09-26T09:00:00Z', last_msg: 'Anda membuat grup "Grup Member"' },
  { sender, name: 'Chat Media', last_at: '2026-10-07T09:00:00Z', last_msg: 'Lampiran gambar, video, audio' },
  { sender: '628222222222', name: 'Sematan baru', pinned: true, pinned_at: '2026-10-06T09:00:00Z', last_at: '2026-09-01T09:00:00Z' },
  { sender: '628333333333', name: 'Sematan lama', pinned: true, pinned_at: '2026-10-05T09:00:00Z', last_at: '2026-10-08T09:00:00Z' },
  ...Array.from({ length: 295 }, (_, i) => ({ sender: `6284${String(i).padStart(8, '0')}`, name: `Kontak ${i}`, last_at: '2026-08-01T09:00:00Z' })),
];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==', 'base64');
const blobs = { 1: png, 2: Buffer.from('video fixture bytes'), 3: Buffer.from('audio fixture bytes') };
const messages = [
  { id: 1, media_type: 'image', mimetype: 'image/png', file_name: 'gambar.png' },
  { id: 2, media_type: 'video', mimetype: 'video/mp4', file_name: 'video.mp4' },
  { id: 3, media_type: 'audio', mimetype: 'audio/ogg', file_name: 'audio.ogg' },
].map(m => ({ sender, message: '', reply: '', created_at: '2026-10-07T09:00:00Z', media_available: true, media_downloadable: true, wa_msg_id: `fixture-${m.id}`, ...m }));
const mediaRequests = [];
let failAudio = false;
let delayAudio = false;
let cancelled = false;
await page.route('**/api/**', async route => {
  const request = route.request();
  const url = new URL(request.url());
  const p = url.pathname;
  if (!p.startsWith('/api/')) return route.continue();
  let data = { data: [] };
  if (p === '/api/agents') data = { data: [{ id: 1, name: 'Customer Care', ai_enabled: false }] };
  else if (p === '/api/agents-status') data = { data: { 1: 'connected' } };
  else if (p.endsWith('/status')) data = { status: 'connected' };
  else if (p.endsWith('/contacts')) data = { data: contacts };
  else if (p.endsWith('/conversation')) {
    const selected = url.searchParams.get('sender');
    data = { data: selected === sender ? messages : [{ id: 9, sender: selected, message: selected === group ? 'Anda membuat grup "Grup Member"' : 'Kabar dari WhatsApp', media_type: selected === group ? 'system' : '', created_at: '2026-09-26T09:00:00Z' }], sender: selected, media_token: 'fixture-only', has_more: false };
  } else if (p.endsWith('/conversation-work')) data = { data: [], operators: [], current_user_id: 1, can_manage: true, sla_minutes: 15 };
  else if (p.includes('history-sync')) data = { data: { state: 'idle' } };
  else if (p.endsWith('/brief')) data = { data: null };
  else if (p.endsWith('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
  else if (p.includes('profile-picture')) return route.fulfill({ status: 404, body: '' });
  else if (p.endsWith('/incoming-cursor')) data = { data: { cursor: 0, events: [], has_more: false } };
  else if (p.includes('/media/')) {
    const id = Number(p.split('/').at(-1));
    mediaRequests.push(id);
    if (id === 3 && delayAudio) {
      await new Promise(resolve => setTimeout(resolve, 700));
      cancelled = true;
    }
    if (id === 3 && failAudio) return route.fulfill({ status: 410, contentType: 'application/json', body: JSON.stringify({ error: 'Media lama sudah tidak tersedia di WhatsApp.' }) });
    return route.fulfill({ status: 200, contentType: messages[id - 1].mimetype, body: blobs[id] }).catch(() => {});
  }
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
});

try {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'fixture-only'); localStorage.setItem('user', JSON.stringify({ id: 1, name: 'Admin Uji', role: 'admin' }));
    localStorage.setItem('wai_tab', 'inbox'); localStorage.setItem('wai_agent', '1'); localStorage.setItem('chatloop_inbox_sound', 'off');
  });
  await page.goto(process.env.INBOX_URL || 'http://127.0.0.1:5173/app');
  const ordered = ['Sematan lama', 'Sematan baru', 'Chat Media', 'Grup Member', 'WhatsApp Business'];
  await page.getByRole('button', { name: /WhatsApp Business/ }).first().waitFor();
  const positions = [];
  for (const name of ordered) positions.push((await page.getByRole('button', { name: new RegExp(name) }).first().boundingBox()).y);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b), 'pinned/activity order should follow WhatsApp');
  assert.ok(await page.getByRole('button', { name: /Kontak \d/ }).count() < 295, 'contacts must remain windowed');
  await page.getByRole('button', { name: /WhatsApp Business/ }).first().click();
  await page.getByText('Chat layanan WhatsApp hanya dapat dibaca.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('textbox', { name: 'Pesan WhatsApp' }).count(), 0);
  const start = performance.now();
  await page.getByRole('button', { name: /Chat Media/ }).first().click();
  await page.getByRole('button', { name: 'Unduh gambar', exact: true }).waitFor();
  console.log(`Fixture chat selection and image render: ${Math.round(performance.now() - start)}ms`);
  assert.equal(mediaRequests.filter(id => id === 2 || id === 3).length, 0, 'audio/video must not eagerly download on chat open');
  for (const [label, id, filename] of [['gambar', 1, 'gambar.png'], ['video', 2, 'video.mp4'], ['audio', 3, 'audio.ogg']]) {
    const downloadEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: `Unduh ${label}`, exact: true }).click();
    const download = await downloadEvent;
    assert.equal(download.suggestedFilename(), filename);
    assert.deepEqual(await readFile(await download.path()), blobs[id]);
  }
  assert.equal(mediaRequests.filter(id => id === 1).length, 1, 'image download should reuse loaded preview');
  failAudio = true;
  await page.getByRole('button', { name: 'Unduh audio', exact: true }).click();
  await page.getByText('Media lama sudah tidak tersedia di WhatsApp.', { exact: true }).waitFor();
  failAudio = false;
  await page.screenshot({ path: `${artifacts}/desktop-light.png` });
  await page.getByRole('button', { name: 'Aktifkan mode gelap', exact: true }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await page.screenshot({ path: `${artifacts}/desktop-dark.png` });
  delayAudio = true;
  const lastRequest = mediaRequests.length;
  await page.getByRole('button', { name: 'Unduh audio', exact: true }).click();
  await page.waitForFunction(() => document.body.innerText.includes('Mengunduh…'));
  await page.getByRole('button', { name: /Grup Member/ }).first().click();
  await page.waitForTimeout(800);
  assert.ok(cancelled && mediaRequests.length > lastRequest, 'switch-chat cancellation scenario did not run');
  assert.equal(await page.getByText('Mengunduh…', { exact: true }).count(), 0);
  delayAudio = false;
  await page.getByRole('button', { name: /Chat Media/ }).first().click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Unduh audio', exact: true }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `${artifacts}/mobile-dark.png` });
  assert.deepEqual(errors, []);
  console.log('PASS: WhatsApp ordering, persistent service/group fixtures, three real browser downloads, byte equality, no eager video/audio, image reuse, errors/cancellation, desktop/mobile/dark.');
} catch (error) {
  await page.screenshot({ path: `${artifacts}/failure.png` }).catch(() => {});
  console.error(errors, await page.locator('body').innerText().catch(() => ''));
  throw error;
} finally { await browser.close(); }
