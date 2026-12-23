// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { ScheduledMessage } from '../../types';
import { localDateKey } from './scheduleDraft';

export const DOW = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const STATUS_COLOR: Record<string, 'primary' | 'success' | 'warning' | 'error' | 'default'> = {
  expired: 'warning', scheduled: 'primary', running: 'primary', resuming: 'primary', wa_restricted: 'warning', done: 'success', failed: 'error', cancelled: 'default', interrupted: 'error',
};
export const STATUS_LABEL: Record<string, string> = {
  expired: 'Kedaluwarsa', scheduled: 'Terjadwal', running: 'Sedang kirim', resuming: 'Mencoba lanjut', wa_restricted: 'Dijeda WhatsApp', done: 'Selesai', failed: 'Gagal', interrupted: 'Tertunda', cancelled: 'Dibatalkan',
};

const dateText = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const timeText = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export const asDate = (key: string) => new Date(key + 'T12:00:00');
export const shortDate = (key: string) => dateText.format(asDate(key));
export const scheduledTime = (s: ScheduledMessage) => timeText.format(new Date(s.run_at));
export const scheduleTitle = (s: ScheduledMessage) => s.message?.trim() || s.file_name || 'Lampiran';
export const attention = (s: ScheduledMessage) => ['failed', 'expired', 'wa_restricted', 'interrupted'].includes(s.status);
export const pending = (s: ScheduledMessage) => ['scheduled', 'running', 'resuming'].includes(s.status);

export function groupSchedules(schedules: ScheduledMessage[]) {
  const dates: Record<string, ScheduledMessage[]> = {};
  for (const item of schedules) {
    const day = new Date(item.run_at);
    if (!Number.isFinite(day.getTime())) continue;
    (dates[localDateKey(day)] ||= []).push(item);
  }
  for (const group of Object.values(dates)) {
    group.sort((a, b) => Date.parse(a.run_at) - Date.parse(b.run_at) || a.id - b.id);
  }
  return dates;
}

// Build calendar dates in local time, including the end of adjacent weeks.
// Calendar-day arithmetic avoids skipping a date on daylight-saving changes.
export function monthDays(year: number, month: number) {
  const start = new Date(year, month, 1, 12).getDay();
  const length = new Date(year, month + 1, 0, 12).getDate();
  const count = Math.ceil((start + length) / 7) * 7;
  return Array.from({ length: count }, (_, i) => localDateKey(new Date(year, month, i - start + 1, 12)));
}

export function calendarRange(year: number, month: number) {
  const days = monthDays(year, month);
  const start = new Date(days[0] + 'T00:00:00');
  const end = new Date(days[days.length - 1] + 'T00:00:00');
  end.setDate(end.getDate() + 1);
  return { from: start.toISOString(), until: end.toISOString() };
}
