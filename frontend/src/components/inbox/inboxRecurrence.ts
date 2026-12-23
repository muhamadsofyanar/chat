// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

export const frequencies = { once: 'Sekali', daily: 'Setiap hari', weekly: 'Setiap minggu', monthly: 'Setiap bulan' };
export type Frequency = keyof typeof frequencies;

export function localInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

// Match the server's inclusive local end date. For monthly reminders always
// use the original day, clamped to the last day of shorter months.
export function nextDate(value: string, repeat: Frequency) {
  const start = new Date(value);
  if (repeat === 'once' || !Number.isFinite(start.getTime())) return '';
  for (let i = 1; i <= 3; i++) {
    const next = new Date(start);
    if (repeat === 'monthly') {
      next.setMonth(start.getMonth() + i + 1, 0);
      next.setDate(Math.min(start.getDate(), next.getDate()));
    } else {
      next.setDate(start.getDate() + i * (repeat === 'weekly' ? 7 : 1));
    }
    if (next.getHours() === start.getHours() && next.getMinutes() === start.getMinutes()) return localInput(next).slice(0, 10);
  }
  return '';
}

export function localDay(value: string) {
  return new Date(value + 'T12:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}
