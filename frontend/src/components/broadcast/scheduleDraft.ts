// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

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

export const defaultLateMinutes = 15;

export function scheduleWindow(startISO: string | undefined, lateMinutes: number, until: string | null = null) {
  const start = startISO ? Date.parse(startISO) : NaN;
  if (!Number.isFinite(start)) return {};
  const deadline = start + lateMinutes * 60_000;
  if (until === null) return { startBy: new Date(deadline).toISOString() };
  const [date, time] = until.split('T');
  const stop = scheduleTimestamp(date, time, start);
  if (!stop.iso) return { error: 'Pilih batas akhir setelah waktu mulai Blast.' };
  return { startBy: new Date(Math.min(deadline, Date.parse(stop.iso))).toISOString(), sendUntil: stop.iso };
}

export function minimumBlastMinutes(count: number, minDelay: number, restEvery: number, restDuration: number) {
  const gaps = Math.max(0, count - 1);
  const rests = restEvery > 0 ? Math.floor(gaps / restEvery) : 0;
  return (gaps * Math.max(8, minDelay) + rests * (restDuration > 0 ? restDuration : 60)) / 60;
}

export function windowTime(iso: string) {
  return new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
