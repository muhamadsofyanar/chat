// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { validVariableKey, variableKey } from './messageVariables.ts';

const headerKey = (value: unknown) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const phoneHeaders = new Set(['nomor', 'nomorwa', 'nowa', 'nomorwhatsapp', 'whatsapp', 'phone', 'phonenumber', 'number', 'mobile', 'hp', 'nohp', 'telepon', 'nomortelepon']);
const nameHeaders = new Set(['nama', 'name', 'namalengkap', 'namakontak', 'contactname', 'namapelanggan']);
export const phoneColumnIndex = (headers: unknown[]) => headers.findIndex(cell => phoneHeaders.has(headerKey(cell)));
export const nameColumnIndex = (headers: unknown[]) => headers.findIndex(cell => nameHeaders.has(headerKey(cell)));

export function customRecipientColumns(headers: unknown[], phone: number, name: number) {
  const columns = headers.flatMap((label, column) => column === phone || column === name ? [] : [{ column, key: variableKey(label) }]);
  const seen = new Set(['nama', 'nomor']);
  for (const { column, key } of columns) {
    if (!validVariableKey(key)) return { columns, error: `Judul kolom ${column + 1} tidak valid untuk variabel. Gunakan huruf, angka, dan garis bawah; awali dengan huruf.` };
    if (seen.has(key)) return { columns, error: `Judul kolom menghasilkan variabel {${key}} yang sama. Gunakan judul berbeda.` };
    seen.add(key);
  }
  return { columns, error: columns.length > 50 ? 'Maksimal 50 kolom variabel tambahan.' : '' };
}
