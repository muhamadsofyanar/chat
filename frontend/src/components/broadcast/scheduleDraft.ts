// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

const pad = (number: number) => String(number).padStart(2, '0');
export const localDateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function suggestedSchedule(requestedDate?: string, now = new Date()) {
  const next = new Date(now.getTime() + 10 * 60 * 1000);
  if (requestedDate && requestedDate > localDateKey(now)) return { date: requestedDate, time: '09:00' };
  return { date: localDateKey(next), time: `${pad(next.getHours())}:${pad(next.getMinutes())}` };
}

export function scheduleTimestamp(date: string, time: string, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return { error: 'Isi tanggal dan jam pengiriman.' };
  const value = new Date(`${date}T${time}:00`);
  if (!Number.isFinite(value.getTime()) || localDateKey(value) !== date || `${pad(value.getHours())}:${pad(value.getMinutes())}` !== time) return { error: 'Tanggal atau jam tidak valid.' };
  if (value.getTime() <= now) return { error: 'Pilih waktu yang belum lewat.' };
  return { iso: value.toISOString() };
}
