// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });

function flow(trigger = 'menu') {
  return { image_base_url: '/api/agents/1/flow/image?image=', enabled: false, trigger, match_type: 'exact', display_mode: 'auto', delay_min: 3, delay_max: 6,
    structure: JSON.stringify({ root: 'welcome', nodes: {
      welcome: { message: 'Selamat datang. Silakan pilih bantuan yang dibutuhkan.', options: [
        { key: '1', label: 'Lihat katalog', action: 'goto', target: 'products' },
        { key: '2', label: 'Jam layanan', action: 'reply', reply: 'Senin sampai Jumat, pukul 09.00–17.00 WIB.' },
        { key: '3', label: 'Bicara dengan CS', action: 'handoff', reply: 'Baik, saya teruskan ke rekan CS. Anda tidak perlu mengulang pertanyaannya.' },
      ] },
      products: { message: 'Pilih informasi produk.', options: [{ key: '1', label: 'Kursus', action: 'goto', target: 'courses' }] },
      courses: { message: 'Lihat informasi kursus di katalog kami.', options: [] },
    } }),
  };
}

try {
  for (const width of [1440, 768, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1050 } });
    page.setDefaultTimeout(15000);
    const errors = [], saves = [], previews = [];
    const saved = { 1: flow(), 2: flow('layanan') };
    let failSave = false, failPreview = false, failLoad = false, holdSave = false, finishSave;
    page.on('pageerror', error => errors.push(error.message));
    // All API traffic is mocked. These fixtures cannot send WhatsApp or change the real database.
    await page.route('**/api/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      if (!path.startsWith('/api/')) return route.continue();
      let data = { data: [] }, status = 200;
      const agentId = Number(path.match(/\/agents\/(\d+)/)?.[1]);
      if (path === '/api/agents') data = { data: [{ id: 1, name: 'CS Utama', number: '628000000001' }, { id: 2, name: 'CS Toko', number: '628000000002' }] };
      else if (path === '/api/agents-status') data = { data: { 1: 'connected', 2: 'connected' } };
      else if (path.endsWith('/flow/images')) data = { data: { image: 'a'.repeat(64) + '.png' } };
      else if (path.endsWith('/flow/image')) return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5lEAAAAASUVORK5CYII=', 'base64') });
      else if (path.endsWith('/flow/preview')) {
        const body = req.postDataJSON(); previews.push({ agentId, ...body });
        if (failPreview) { status = 500; data = { error: 'Simulasi sedang tidak tersedia. Coba kembali.' }; }
        else {
          const structure = JSON.parse(body.config.structure);
          let node = body.node_id, reply = '', handoff = false, handled = true;
          if (body.text === body.config.trigger) node = structure.root;
          else if (body.text === '0') node = structure.root;
          else if (body.action_id) {
            const key = body.action_id.split(':').at(-1);
            const option = structure.nodes[node].options.find(option => option.key === key);
            if (option.action === 'goto') node = option.target;
            else { reply = option.reply; handoff = option.action === 'handoff'; if (handoff) node = ''; }
          } else { handled = false; node = ''; }
          const current = structure.nodes[node];
          data = { data: { handled, handoff, node_id: node, reply: reply || current?.message || '', buttons: current?.options.map(option => ({ id: `fixture:${node}:${option.key}`, label: option.label })) || [] } };
        }
      } else if (path.endsWith('/flow')) {
        if (req.method() === 'POST') {
          const body = req.postDataJSON(); saves.push({ agentId, ...body });
          if (holdSave) await new Promise(resolve => { finishSave = resolve; });
          if (failSave) { status = 500; data = { error: 'Alur belum bisa disimpan. Silakan coba lagi.' }; }
          else { saved[agentId] = body; data = { data: body }; }
        } else if (failLoad) { status = 500; data = { error: 'Alur belum bisa dimuat' }; }
        else data = { data: saved[agentId] };
      } else if (path.endsWith('/status')) data = { status: 'connected' };
      else if (path.includes('unread')) data = { total_unread: 0, total_needs_human: 0, data: [] };
      else if (path.includes('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      else if (req.method() !== 'GET' && !path.endsWith('/inbox/client-debug')) { errors.push(`Unexpected write: ${req.method()} ${path}`); status = 400; }
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    });
    await page.addInitScript(() => {
      localStorage.setItem('token', 'fixture');
      localStorage.setItem('user', JSON.stringify({ name: 'Admin', role: 'admin' }));
      localStorage.setItem('wai_tab', 'alur');
      if (!localStorage.getItem('wai_agent')) localStorage.setItem('wai_agent', '1');
    });
    await page.goto(process.env.APP_URL || 'http://127.0.0.1:8181/app');
    const editor = page.getByRole('region', { name: 'Editor menu', exact: true });
    const message = editor.getByRole('textbox', { name: 'Pesan pembuka', exact: true });
    const trigger = page.getByRole('textbox', { name: 'Kata pemicu', exact: true });
    const save = page.getByRole('button', { name: 'Simpan alur', exact: true });
    const tryFlow = page.getByRole('button', { name: 'Coba alur', exact: true });
    await editor.waitFor().catch(async error => { console.error(JSON.stringify({ errors, body: await page.locator("body").innerText() })); if (screenshots) await page.screenshot({ path: `${screenshots}/flow-failure-${width}.png`, fullPage: true }); throw error; });
    assert.equal(await message.inputValue(), JSON.parse(saved[1].structure).nodes.welcome.message);
    assert.equal(await editor.getByRole('textbox', { name: 'Nama pilihan' }).count(), 0, 'Choice forms are collapsed initially');
    assert.equal(await page.getByRole('combobox', { name: 'Jeda balasan' }).count(), 0, 'Advanced settings do not fill the initial screen');
    assert(await save.isDisabled());
    const display = editor.getByRole('combobox', { name: 'Tampilan pilihan', exact: true });
    await display.click();
    assert.equal(await page.getByRole('option').count(), 2, 'Display mode has only two choices');
    assert.equal(await page.getByRole('option', { name: 'Otomatis', exact: true }).count(), 0);
    await page.getByRole('option', { name: 'Teks bernomor', exact: true }).click();
    await editor.getByText('Pelanggan membalas kode atau nama pilihan.', { exact: true }).waitFor();
    if (width === 1440) await page.getByRole('complementary', { name: 'Pratinjau balasan' }).getByText('1. Lihat katalog', { exact: true }).waitFor();
    await display.click();
    await page.getByRole('option', { name: 'Tombol WhatsApp', exact: true }).click();
    await editor.getByText(/Pelanggan mengetuk tombol/).waitFor();
    if (width === 1440) await page.getByRole('complementary', { name: 'Pratinjau balasan' }).getByRole('button', { name: 'Lihat katalog', exact: true }).waitFor();
    if (screenshots) await page.screenshot({ path: `${screenshots}/flow-${width}.png`, fullPage: true });

    await editor.getByRole('button', { name: 'Edit pilihan 2', exact: true }).click();
    await editor.getByRole('textbox', { name: 'Teks balasan' }).fill('Senin sampai Jumat, pukul 08.00–16.00 WIB.');
    await editor.getByRole('button', { name: 'Tambah emoji pilihan' }).click();
    const emojiPicker = page.getByRole('dialog', { name: 'Emoji pilihan', exact: true });
    await emojiPicker.getByPlaceholder('Cari emoji…').fill('roket');
    await emojiPicker.locator('button[data-unified="1f680"]').last().click();
    assert.equal(await editor.getByRole('textbox', { name: 'Nama pilihan' }).inputValue(), 'Jam layanan');
    await editor.getByRole('button', { name: 'Ganti emoji pilihan' }).click();
    await emojiPicker.getByRole('button', { name: 'Hapus emoji', exact: true }).click();
    await editor.getByRole('button', { name: 'Tambah emoji pilihan' }).click();
    await emojiPicker.getByPlaceholder('Cari emoji…').fill('roket');
    await emojiPicker.locator('button[data-unified="1f680"]').last().click();
    if (width === 1440) await page.getByRole('complementary', { name: 'Pratinjau balasan' }).getByRole('button', { name: '🚀 Jam layanan', exact: true }).waitFor();
    assert.equal(await editor.getByRole('textbox', { name: 'Nama pilihan' }).count(), 1);
    if (screenshots) await editor.screenshot({ path: `${screenshots}/flow-choice-${width}.png` });
    await editor.getByRole('button', { name: 'Edit pilihan 1', exact: true }).click();
    await editor.getByRole('button', { name: 'Edit submenu', exact: true }).click();
    assert.equal(await message.inputValue(), 'Pilih informasi produk.');
    await page.getByRole('button', { name: 'Menu utama', exact: true }).click();
    await page.getByRole('button', { name: 'Pengaturan', exact: true }).click();
    await page.getByRole('combobox', { name: 'Jeda balasan' }).waitFor();
    assert.match(await page.getByRole('combobox', { name: 'Jeda balasan' }).innerText(), /3–6/);
    await page.getByRole('dialog').getByRole('button', { name: 'Selesai', exact: true }).click();

    // A draft can be simulated while inactive, using the dedicated endpoint only.
    await tryFlow.click();
    const dialog = page.getByRole('dialog');
    const input = dialog.getByRole('textbox', { name: 'Pesan simulasi alur' });
    await dialog.getByRole('button', { name: 'Buka menu', exact: true }).click();
    await dialog.getByRole('button', { name: 'Lihat katalog', exact: true }).waitFor();
    assert.equal(previews.at(-1).config.enabled, false);
    assert.equal(JSON.parse(previews.at(-1).config.structure).root, 'welcome');
    assert.equal(saves.length, 0);
    if (screenshots) await dialog.screenshot({ path: `${screenshots}/flow-preview-${width}.png` });
    await dialog.getByRole('button', { name: 'Lihat katalog', exact: true }).click();
    await dialog.getByText('Pilih informasi produk.', { exact: true }).waitFor();
    assert.equal(previews.at(-1).node_id, 'welcome');
    assert.equal(previews.at(-1).action_id, 'fixture:welcome:1');
    await input.fill('0');
    await dialog.getByRole('button', { name: 'Kirim pesan simulasi alur' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('[role="dialog"] button')].filter(button => button.textContent === 'Bicara dengan CS').length === 2);
    assert.equal(previews.at(-1).node_id, 'products');
    await input.fill('Bisa jelaskan layanan yang cocok untuk saya?');
    await dialog.getByRole('button', { name: 'Kirim pesan simulasi alur' }).click();
    await dialog.getByText(/Pesan diteruskan ke percakapan AI/).waitFor();
    await dialog.getByRole('button', { name: 'Mulai ulang' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('[role="dialog"] button')].filter(button => button.textContent === 'Bicara dengan CS' && !button.disabled).length === 1);
    await dialog.getByRole('button', { name: 'Bicara dengan CS', exact: true }).click();
    await dialog.getByText(/Diteruskan ke CS/).waitFor();
    assert(await input.isDisabled());
    await dialog.getByRole('button', { name: 'Mulai ulang' }).click();
    await input.waitFor({ state: 'visible' });
    await page.waitForFunction(() => !document.querySelector('[role="dialog"] input').disabled);
    assert.equal(previews.at(-1).node_id, '');
    failPreview = true;
    await input.fill('Pertanyaan lain');
    await dialog.getByRole('button', { name: 'Kirim pesan simulasi alur' }).click();
    await dialog.getByText('Simulasi sedang tidak tersedia. Coba kembali.', { exact: true }).waitFor();
    assert.equal(await input.inputValue(), 'Pertanyaan lain');
    failPreview = false;
    await dialog.getByRole('button', { name: 'Tutup', exact: true }).click();

    await editor.getByRole('button', { name: 'Edit pilihan 2', exact: true }).click();
    await editor.getByLabel('Upload gambar balasan', { exact: true }).setInputFiles({ name: 'catalog.png', mimeType: 'image/png', buffer: Buffer.from('fixture image') });
    await editor.getByRole('button', { name: 'Ganti gambar', exact: true }).waitFor();
    await editor.getByRole('checkbox', { name: 'Tampilkan menu lagi setelah balasan' }).check();
    if (screenshots) await page.screenshot({ path: `${screenshots}/flow-image-${width}.png`, fullPage: true });
    await save.click();
    await page.getByText('Tersimpan', { exact: true }).waitFor();
    assert.equal(saves.length, 1);
    assert.equal(saves[0].display_mode, 'auto');
    assert.equal(JSON.parse(saves[0].structure).nodes.welcome.options[1].label, '🚀 Jam layanan');
    assert.equal(JSON.parse(saves[0].structure).nodes.welcome.options[1].image, 'a'.repeat(64) + '.png');
    assert.equal(JSON.parse(saves[0].structure).nodes.welcome.options[1].action, 'reply_menu');
    assert.equal(JSON.parse(saves[0].structure).root, 'welcome');
    assert.equal(saves[0].delay_min, 3);
    assert.equal(saves[0].delay_max, 6);
    assert.equal(await page.evaluate(() => localStorage.getItem('wai_flow_draft_1')), null);

    if (width === 1440) {
      // Switching CS and reloading must not overwrite another number's local draft.
      await trigger.fill('bantuan');
      await page.getByRole('combobox', { name: 'Nomor CS', exact: true }).click();
      await page.getByRole('option', { name: /CS Toko/ }).click();
      await page.waitForFunction(() => [...document.querySelectorAll('input')].some(input => input.value === 'layanan'));
      assert.equal(await trigger.inputValue(), 'layanan');
      await trigger.fill('toko');
      await page.getByRole('combobox', { name: 'Nomor CS', exact: true }).click();
      await page.getByRole('option', { name: /CS Utama/ }).click();
      await page.waitForFunction(() => [...document.querySelectorAll('input')].some(input => input.value === 'bantuan'));
      await page.reload();
      await trigger.waitFor();
      assert.equal(await trigger.inputValue(), 'bantuan');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('wai_flow_draft_2')).trigger), 'toko');

      // Deleting a root choice removes its entire exclusive subtree from the saved draft.
      await editor.getByRole('button', { name: 'Edit pilihan 1', exact: true }).click();
      await editor.getByRole('button', { name: 'Hapus pilihan', exact: true }).click();
      await page.getByText('2 submenu yang terhubung beserta isinya akan dihapus dari draf.').waitFor();
      await page.getByRole('button', { name: 'Ya', exact: true }).click();
      await editor.getByRole('button', { name: 'Tambah pilihan', exact: true }).click();
      assert.equal(await editor.getByRole('textbox', { name: 'Kode', exact: true }).inputValue(), '1');
      await editor.getByRole('textbox', { name: 'Nama pilihan', exact: true }).fill('Cara memesan');
      await editor.getByRole('textbox', { name: 'Teks balasan', exact: true }).fill('Pilih produk dari katalog, lalu hubungi CS.');
      await editor.getByRole('textbox', { name: 'Kode', exact: true }).fill('0');
      const saveCount = saves.length, previewCount = previews.length;
      await save.click();
      await page.getByText(/Periksa 1 bagian/).waitFor();
      assert.equal(saves.length, saveCount);
      await tryFlow.click();
      assert.equal(previews.length, previewCount);
      assert.equal(await page.getByRole('dialog').count(), 0);
      await editor.getByRole('textbox', { name: 'Kode', exact: true }).fill('1');

      // A failed save retains all edits; a pending save prevents edits to its snapshot.
      failSave = true;
      await save.click();
      await page.getByText('Alur belum bisa disimpan. Silakan coba lagi.', { exact: true }).waitFor();
      assert.equal(await trigger.inputValue(), 'bantuan');
      assert.equal(Object.keys(JSON.parse(saves.at(-1).structure).nodes).length, 1);
      assert(await page.evaluate(() => !!localStorage.getItem('wai_flow_draft_1')));
      failSave = false;
      holdSave = true;
      await save.click();
      await page.getByRole('button', { name: 'Menyimpan…' }).waitFor();
      assert(await trigger.isDisabled());
      assert(await tryFlow.isDisabled());
      while (!finishSave) await new Promise(resolve => setTimeout(resolve, 20));
      finishSave();
      await page.getByText('Tersimpan', { exact: true }).waitFor();
      holdSave = false;
      assert.equal(await page.evaluate(() => localStorage.getItem('wai_flow_draft_1')), null);

      failLoad = true;
      await page.reload();
      await page.getByText('Alur belum bisa dimuat. Data tersimpan tidak diganti.', { exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Simpan alur', exact: true }).count(), 0);
      failLoad = false;
      await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
      await trigger.waitFor();
      assert.equal(await trigger.inputValue(), 'bantuan');
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `No overflow at ${width}px`);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ width, passed: true, mockedSaves: saves.length, mockedPreviews: previews.length, pageErrors: errors.length }));
    await page.close();
  }
} finally { await browser.close(); }
