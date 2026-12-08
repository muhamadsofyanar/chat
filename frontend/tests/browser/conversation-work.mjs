// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.APP_URL || "http://127.0.0.1:8181/app";
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });

async function fixture(page, role, solo = false) {
  const contacts = [
    { sender: "6281234567890", name: "Budi Pelanggan" },
    { sender: "6281234567891", name: "Lina Pelanggan" },
    { sender: "6281234567892", name: "Dewi Pelanggan" },
    { sender: "6281234567893", name: "Riwayat Lama" },
  ].map((contact, i) => ({
    ...contact,
    last_at: new Date(Date.now() - i * 10000).toISOString(),
    last_msg: "Bisa dibantu?",
    unread_count: 0,
    needs_human: false,
  }));
  const state = {
    rows: contacts
      .slice(0, 3)
      .map((contact, i) => ({
        sender: contact.sender,
        assigned_user_id: i === 0 ? 0 : i === 1 ? 7 : 8,
        assigned_name: i === 0 ? "" : i === 1 ? "Andi CS" : "Sari CS",
        status: "open",
        waiting_since: new Date(Date.now() - 20 * 60000).toISOString(),
        due_at: new Date(
          Date.now() + (i === 1 ? 10 : -5) * 60000,
        ).toISOString(),
        overdue: i !== 1,
        version: 1,
      })),
    writes: [],
    aiBriefRequests: 0,
    minutes: 15,
  };
  await page.route("**/api/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname,
      method = request.method();
    let body = { data: [] };
    if (path === "/api/agents")
      body = {
        data: [
          {
            id: 1,
            name: "CS Penjualan",
            number: "6281111111111",
            ai_enabled: true,
            permissions: { connect: true, manage_ai: true },
          },
        ],
      };
    else if (path === "/api/agents-status") body = { data: { 1: "connected" } };
    else if (path.endsWith("/wa/status")) body = { status: "connected" };
    else if (path.endsWith("/conversation-work"))
      body = {
        data: state.rows,
        operators: [
          { id: 7, name: "Andi CS" },
          ...(!solo ? [{ id: 8, name: "Sari CS" }] : []),
        ],
        current_user_id: 7,
        can_manage: role === "admin",
        sla_minutes: state.minutes,
      };
    else if (path.includes("/conversation-work/")) {
      const input = request.postDataJSON(),
        sender = path.split("/").at(-1),
        row = state.rows.find((row) => row.sender === sender);
      assert.equal(input.version, row.version);
      state.writes.push(input.action);
      if (input.action === "claim") {
        row.status = "open";
        row.assigned_user_id = 7;
        row.assigned_name = "Andi CS";
        if (solo) { row.waiting_since = null; row.due_at = null; row.overdue = false; }
      }
      if (input.action === "transfer") {
        row.assigned_user_id = input.assigned_user_id;
        row.assigned_name =
          input.assigned_user_id === 8 ? "Sari CS" : input.assigned_user_id === 7 ? "Andi CS" : "";
      }
      if (input.action === "resolve") {
        row.status = "resolved";
        row.assigned_user_id = 0;
        row.assigned_name = "";
        row.overdue = false;
        row.waiting_since = null;
        row.due_at = null;
      }
      row.version++;
      body = { ok: true };
    } else if (path.endsWith("/conversation-work-settings")) {
      assert.equal(role, "admin");
      state.minutes = request.postDataJSON().minutes;
      body = { ok: true };
    } else if (path.endsWith("/contacts")) body = { data: contacts };
    else if (path.endsWith("/conversation"))
      body = {
        data: [
          {
            id: 10,
            sender: url.searchParams.get("sender"),
            message: "Halo, bisa dibantu?",
            reply: "",
            from_human: false,
            delivery_status: "sent",
            created_at: new Date().toISOString(),
          },
        ],
        sender: url.searchParams.get("sender"),
        has_more: false,
        media_token: "fixture-only",
        needs_human: false,
      };
    else if (path.includes("/inbox/events"))
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: "",
      });
    else if (path.includes("/history-sync")) body = { data: { state: "idle" } };
    else if (path.includes("/brief")) {
      if (method === "POST") state.aiBriefRequests++;
      body = {
        data: {
          intent: "Menanyakan harga paket dan cara pembelian",
          summary: "Pelanggan menanyakan dua pilihan paket. CS sudah memberikan harga, lalu pelanggan mengirim pesan suara yang belum ditanggapi.",
          current_state: "Menunggu balasan CS",
          waiting_for: "cs",
          stage: "info",
          open_items: ["Dengarkan pesan suara terakhir sebelum menanggapi."],
          key_facts: ["Paket Dasar Rp190.000", "Paket Lengkap Rp200.000"],
          fact_evidence: [
            { text: "Paket Dasar Rp190.000, akses materi selama satu tahun.", role: "cs", message_id: 9, created_at: new Date().toISOString() },
            { text: "Paket Lengkap Rp200.000, termasuk sesi konsultasi.", role: "cs", message_id: 9, created_at: new Date().toISOString() },
          ],
          limitations: ["Isi pesan suara belum tersedia sebagai teks; ringkasan belum mencakup ucapannya."],
          message_count: 5,
          source: "heuristic",
          enhancement: "local",
          updated_at: new Date().toISOString(),
          needs_human: false,
        },
      };
    }
    else if (path.includes("unread"))
      body = { data: [], agents: [], total_unread: 0 };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  await page.addInitScript(
    ({ role }) => {
      localStorage.setItem("token", "fixture-only");
      localStorage.setItem(
        "user",
        JSON.stringify({ id: 7, name: "Andi", role }),
      );
      localStorage.setItem("wai_agent", "1");
      localStorage.setItem("wai_tab", "inbox");
    },
    { role },
  );
  return state;
}

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH,
});
try {
  for (const [role, width, solo] of [
    ["admin", 1440],
    ["admin", 768, true],
    ["cs", 390],
    ["cs", 320],
  ]) {
    const context = await browser.newContext({
        viewport: { width, height: 900 },
      }),
      page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const state = await fixture(page, role, solo);
    await page.goto(base);
    const filter = page.getByRole("combobox", {
      name: "Penanganan chat",
      exact: true,
    });
    await filter.waitFor();
    await filter.click();
    await page
      .getByRole("option", { name: "Belum ditangani (1)", exact: true })
      .click();
    await page.getByRole("listbox").waitFor({ state: "hidden" });
    await page.getByRole("button", { name: /^B Budi Pelanggan / }).waitFor();
    assert.equal(
      await page.getByText("Riwayat Lama", { exact: true }).count(),
      0,
    );
    if (screenshots)
      await page.screenshot({
        path: `${screenshots}/work-list-${role}-${width}.png`,
      });
    await page.getByRole("button", { name: /^B Budi Pelanggan / }).click();
    await page.getByRole("button", { name: "Ambil chat", exact: true }).click();
    await page.getByText("Andi CS", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Transfer", exact: true }).click();
    if (solo) {
      const dialog = page.getByRole("dialog", { name: "Transfer percakapan" });
      await dialog.getByText(/Belum ada CS lain yang dapat menerima chat ini/).waitFor();
      assert(await dialog.getByRole("button", { name: "Transfer ke CS", exact: true }).isDisabled());
      await dialog.getByRole("combobox", { name: "CS tujuan", exact: true }).click();
      assert.equal(await page.getByRole("option").count(), 1);
      await page.getByRole("option", { name: "Kembalikan ke antrean", exact: true }).click();
      await page.getByRole("listbox").waitFor({ state: "hidden" });
      await dialog.getByText(/Penanggung jawab dilepas/).waitFor();
      if (screenshots) await page.screenshot({ path: `${screenshots}/work-no-recipient-${width}.png` });
      await dialog.getByRole("button", { name: "Kembalikan ke antrean", exact: true }).click();
      await page.getByText("Chat dikembalikan ke antrean. CS yang memiliki akses dapat mengambilnya.", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Kembali", exact: true }).click();
      // Already filtered to Belum ditangani: a released, answered chat must stay visible.
      await page.getByRole("button", { name: /^B Budi Pelanggan / }).waitFor();
      assert.equal(state.rows[0].waiting_since, null);
      assert.deepEqual(state.writes, ["claim", "transfer"]);
      assert.deepEqual(errors, []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      console.log(JSON.stringify({ role, width, passed: true, flow: "no recipient -> clear setup guidance -> release answered chat -> queue visible" }));
      await context.close();
      continue;
    }
    await page
      .getByRole("combobox", { name: "CS tujuan", exact: true })
      .click();
    await page.getByRole("option", { name: "Sari CS", exact: true }).click();
    await page
      .getByRole("button", { name: "Transfer ke CS", exact: true })
      .click();
    await page
      .getByText("Percakapan ditangani Sari CS.", { exact: false })
      .waitFor();
    await page.getByText("Transfer berhasil ke Sari CS. Penerima dapat membuka Inbox, memilih nomor CS Penjualan, lalu Chat Saya.", { exact: true }).waitFor();
    assert(
      await page
        .getByRole("textbox", { name: "Pesan WhatsApp", exact: true })
        .isDisabled(),
    );
    if (screenshots)
      await page.screenshot({
        path: `${screenshots}/work-transfer-${role}-${width}.png`,
      });
    if (width < 900)
      await page.getByRole("button", { name: "Kembali", exact: true }).click();
    await filter.click();
    await page
      .getByRole("option", { name: "Chat Saya (1)", exact: true })
      .click();
    await page.getByRole("button", { name: /^L Lina Pelanggan / }).click();
    await page.getByRole("button", { name: "Buka ringkasan", exact: true }).click();
    const overview = page.getByRole("region", { name: "Ringkasan percakapan", exact: true });
    await page.locator('.MuiCollapse-entered').filter({ has: overview }).waitFor();
    await overview.getByText("Informasi penting", { exact: true }).waitFor();
    await overview.getByText("Paket Lengkap Rp200.000, termasuk sesi konsultasi.", { exact: true }).waitFor();
    assert.equal(state.aiBriefRequests, 0, "Opening the Inbox and overview must not call paid AI");
    if (screenshots) await page.screenshot({ path: `${screenshots}/overview-${role}-${width}.png` });
    await page
      .getByRole("button", { name: "Tandai selesai", exact: true })
      .click();
    const workBar = page.getByRole("region", { name: "Penanganan percakapan", exact: true });
    await workBar.getByText("Percakapan selesai", { exact: true }).waitFor();
    assert.equal(await workBar.getByText("Belum ada penanggung jawab", { exact: true }).count(), 0);
    assert.equal(await workBar.getByRole("button", { name: "Ambil chat", exact: true }).count(), 0);
    await workBar.getByRole("button", { name: "Buka kembali", exact: true }).waitFor();
    await overview.getByText("Penanganan telah ditandai selesai oleh CS. Riwayat percakapan tetap tersedia.", { exact: true }).waitFor();
    assert.equal(await overview.getByText("Dengarkan pesan suara terakhir sebelum menanggapi.", { exact: true }).count(), 0, "Stale brief must not reopen resolved work");
    assert.equal(state.aiBriefRequests, 0);
    if (screenshots) await page.screenshot({ path: `${screenshots}/overview-resolved-${role}-${width}.png` });
    if (width < 900)
      await page.getByRole("button", { name: "Kembali", exact: true }).click();
    await filter.click();
    await page
      .getByRole("option", { name: "Selesai (1)", exact: true })
      .click();
    await page
      .getByRole("button", { name: /^L Lina Pelanggan / })
      .first()
      .waitFor();
    if (role === "admin") {
      await page
        .getByRole("button", { name: "Atur target waktu balas", exact: true })
        .click();
      await page
        .getByRole("spinbutton", { name: "Target (menit)", exact: true })
        .fill("30");
      await page
        .getByRole("button", { name: "Simpan target", exact: true })
        .click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      assert.equal(state.minutes, 30);
    } else
      assert.equal(
        await page
          .getByRole("button", { name: "Atur target waktu balas", exact: true })
          .count(),
        0,
      );
    assert.deepEqual(state.writes, ["claim", "transfer", "resolve"]);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
      false,
    );
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        role,
        width,
        passed: true,
        flow: "unassigned -> claim -> transfer -> readonly -> mine -> resolved",
      }),
    );
    await context.close();
  }
} finally {
  // Some local Chrome builds close before their automation transport settles.
  // Only stop waiting after Chrome has actually disconnected.
  let timer;
  try {
    await Promise.race([
      browser.close(),
      new Promise((resolve, reject) => {
        timer = setTimeout(() => browser.isConnected()
          ? reject(new Error("Browser cleanup timed out while still connected"))
          : resolve(), 5000);
      }),
    ]);
  } finally { clearTimeout(timer); }
}

// All assertions and browser cleanup have finished; end this standalone CLI.
process.exit(0);
