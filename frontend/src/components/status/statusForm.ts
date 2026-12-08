// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

export const STATUS_TEXT_LIMIT = 700;
export const STATUS_CAPTION_LIMIT = 1024;
export const STATUS_IMAGE_BYTES = 5 * 1024 * 1024;
export const STATUS_VIDEO_BYTES = 16 * 1024 * 1024;
export const STATUS_VIDEO_SECONDS = 90;
export type StatusContentKind = 'text' | 'image' | 'video';

export function statusText(text: string, link: string) {
  return [text.trim(), link.trim()].filter(Boolean).join('\n\n');
}
export function statusLinkError(link: string) {
  if (!link.trim()) return '';
  try {
    const url = new URL(link.trim());
    if (['https:', 'http:'].includes(url.protocol) && url.hostname && !url.username && !url.password && !/\s/.test(link.trim())) return '';
  } catch { /* Show the same actionable error for all invalid links. */ }
  return 'Gunakan tautan lengkap yang diawali https:// atau http://.';
}
export function localScheduleValue(date = new Date(Date.now() + 3600000)) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function scheduleISO(value: string, now = Date.now()): string | null {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.getTime() > now ? date.toISOString() : null;
}
export function formatStatusDate(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Waktu belum tersedia';
  return date.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function statusFileError(file: File, kind: StatusContentKind) {
  if (kind === 'image' && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'Pilih gambar JPG, PNG, atau WebP.';
  if (kind === 'video' && file.type !== 'video/mp4') return 'Pilih video MP4 dengan format H.264/AAC.';
  if (!file.size) return 'File kosong. Pilih file lain.';
  if (file.size > (kind === 'video' ? STATUS_VIDEO_BYTES : STATUS_IMAGE_BYTES)) return kind === 'video' ? 'Video maksimal 16 MB.' : 'Gambar maksimal 5 MB.';
  return '';
}
