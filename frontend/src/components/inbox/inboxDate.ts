// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// Inbox day dividers, timestamps and search all use Asia/Jakarta (UTC+7).
export function inboxDay(date: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return;
  const midnight = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date) return;
  const start = midnight - 7 * 3600000;
  return { day_start: new Date(start).toISOString(), day_end: new Date(start + 86400000).toISOString() };
}
