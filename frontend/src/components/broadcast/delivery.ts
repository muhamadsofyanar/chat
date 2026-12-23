// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { Broadcast, BroadcastRecipient } from '../../types';

export function broadcastProgress(broadcast: Pick<Broadcast, 'total' | 'sent' | 'failed' | 'skipped' | 'uncertain'>) {
  const processed = Math.min(
    broadcast.total,
    broadcast.sent + broadcast.failed + broadcast.skipped + (broadcast.uncertain ?? 0),
  );
  const remaining = Math.max(0, broadcast.total - processed);
  const percent = broadcast.total > 0 ? Math.round((processed / broadcast.total) * 100) : 0;
  return { processed, remaining, percent };
}

export const recipientColors: Record<string, 'success' | 'warning' | 'error' | 'default'> = {
  sent: 'success', failed: 'error', skipped: 'default', pending: 'warning', sending: 'warning', uncertain: 'warning',
};
const recipientLabels: Record<string, string> = {
  sent: 'Terkirim', failed: 'Gagal', skipped: 'Dilewati', pending: 'Menunggu', sending: 'Mengirim', uncertain: 'Belum pasti',
};

const receiptLabels: Record<string, string> = { delivered: 'Diterima', read: 'Dibaca', played: 'Diputar' };

export function recipientLabel(recipient: Pick<BroadcastRecipient, 'status' | 'delivery_status'>) {
  const label = recipientLabels[recipient.status] ?? recipient.status;
  if (recipient.status !== 'sent' || !recipient.delivery_status) return label;
  return receiptLabels[recipient.delivery_status] ?? label;
}

export function needsDeliveryRefresh(row: BroadcastRecipient) {
  if (row.status === 'uncertain') return true;
  return row.status === 'sent' && !!row.message_id && !['read', 'played'].includes(row.delivery_status ?? '');
}
