# ChatLoop frontend

React 19, TypeScript, Vite, and Material UI 9. The dashboard and sign-in layout adapt the [free official MUI templates](https://mui.com/material-ui/getting-started/templates/). Source attribution and the MIT license ship in `public/third-party-notices.txt` (also copied to the frontend build).

## Shared UI

- `src/theme.ts` owns light/dark palettes, typography, spacing, and MUI component states. Use standard `TextField`, `Button`, `Select`, `Dialog`, and `Table` components so input, focus, error, disabled, and hover states stay consistent. Use `slotProps` for MUI 9 and `sx` for palette paths.
- `PageHeader` gives each page a title, description, and primary action.
- `common/PageToolbar` shares search and result counts; `common/DataTable` shares accessible headers, row rendering, empty results, and local pagination. Keep server pagination in panels that already fetch pages from the API.
- `common/SectionCard` groups related controls or dashboard details.
- `common/AuthLayout` and `common/ThemeToggle` are shared by login and password recovery.
- `dashboard/DashboardHeader` provides breadcrumbs and keyboard menu search. Pass only the current user's visible navigation groups.
- `dashboard/AgentSwitcher` selects the active WhatsApp number without changing data ownership.

Keep application data and actions in the existing hooks/panels. Prefer theme tokens (`background.paper`, `text.secondary`, `divider`, etc.) over fixed colors in page components. Inbox keeps its conversation-specific layout and palette.

## Validation

Run `npm run build` and `node --experimental-strip-types --test tests/*.test.mjs` from this directory.

Browser checks are in `tests/browser/mui-dashboard.mjs`, `login-sidebar.mjs`, `ai-provider.mjs`, `template-import.mjs`, and the Inbox scripts. They accept `PLAYWRIGHT_MODULE`, `CHROME_PATH`, and `APP_URL` (Inbox scripts use `INBOX_URL`). Use the locally running Vite frontend; the checks intercept API requests with fixtures. `mui-dashboard.mjs` covers desktop/mobile navigation, role filtering, tables, number switching, and theme persistence. `template-import.mjs` verifies template media/download bytes, CSV/XLSX parsing with a real two-sheet Excel fixture, and the exact multipart recipient payload without sending real messages.

## Template dan impor penerima

- Di **Template Pesan**, klik judul, lampiran, atau ikon preview untuk membaca pesan lengkap dan melihat media. Dokumen dapat diunduh. Lampiran baru dimuat ketika preview dibuka.
- Di **Blast** atau form jadwal yang memakai `RecipientField`, klik **Impor CSV/XLSX**. Pilih sheet, kolom nomor, dan kolom nama; periksa baris valid, bermasalah, dan duplikat sebelum menambahkan penerima.
- Batas file 5 MB, 10.000 penerima dan 100 kolom per sheet. CSV mendukung koma, titik koma, tab, kutipan, UTF-8, serta UTF-16 dengan BOM. Simpan kolom nomor Excel sebagai **Teks**; angka/tanggal yang kehilangan presisi ditolak. Opsi awalan 8 hanya digunakan bila pengguna memastikan nomor tersebut lokal Indonesia.
- Impor mempertahankan daftar sebelumnya, menggabungkan nomor duplikat, dan mempertahankan nama yang sudah ada. Proses impor tidak memulai Blast; konfirmasi pengiriman tetap terpisah.

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->
