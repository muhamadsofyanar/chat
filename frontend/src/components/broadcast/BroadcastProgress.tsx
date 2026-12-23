// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, LinearProgress, Stack, Typography } from '@mui/material';
import { broadcastProgress } from './delivery';
import type { Broadcast } from '../../types';

const ACTIVE_STATUSES = new Set(['pending', 'running', 'resuming', 'cancel_requested']);

function isBroadcastActive(status: string) {
  return ACTIVE_STATUSES.has(status);
}

function progressLabel(status: string, percent: number, processed: number) {
  if (status === 'pending') return 'Menunggu antrean…';
  if (status === 'resuming') return 'Menyiapkan untuk lanjut…';
  if (status === 'cancel_requested') return 'Menghentikan pengiriman…';
  if (status === 'running' && processed === 0) return 'Menyiapkan pengiriman…';
  if (status === 'running') return `${percent}% sedang dikirim`;
  if (status === 'expired') return 'Batas waktu tercapai';
  if (status === 'done') return 'Pengiriman selesai';
  if (status === 'cancelled') return 'Pengiriman dibatalkan';
  if (status === 'wa_restricted') return 'Pengiriman dijeda WhatsApp';
  if (status === 'interrupted') return 'Pengiriman tertunda';
  if (status === 'failed') return 'Pengiriman gagal';
  return `${percent}% diproses`;
}

export default function BroadcastProgress({
  broadcast,
  compact = false,
}: {
  broadcast: Pick<Broadcast, 'status' | 'total' | 'sent' | 'failed' | 'skipped' | 'uncertain'>;
  compact?: boolean;
}) {
  const { processed, remaining, percent } = broadcastProgress(broadcast);
  const partial = broadcast.status === 'done' && broadcast.failed > 0;
  const label = partial ? 'Selesai dengan kegagalan' : progressLabel(broadcast.status, percent, processed);
  const active = isBroadcastActive(broadcast.status);
  const preparing = active && processed === 0;

  return (
    <Box sx={{ minWidth: 0 }}>
      <LinearProgress
        aria-label={label}
        className={active ? 'blast-progress blast-progress--active' : 'blast-progress'}
        variant={preparing ? 'indeterminate' : 'determinate'}
        value={preparing ? undefined : percent}
        color={partial || broadcast.uncertain || broadcast.status === 'expired' ? 'warning' : broadcast.status === 'done' ? 'success' : broadcast.status === 'failed' ? 'error' : 'primary'}
        sx={{ height: compact ? 6 : 8, mb: 0.65, bgcolor: 'action.hover' }}
      />
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', gap: 1 }}>
        <Typography variant="caption" sx={{ fontWeight: active ? 700 : 600, color: active ? 'primary.main' : 'text.secondary' }}>
          {label}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
          {processed}/{broadcast.total}
        </Typography>
      </Stack>
      {!!broadcast.uncertain && (
        <Typography variant="caption" color="warning.main" sx={{ display: 'block', fontWeight: 600 }}>
          {broadcast.uncertain} belum terkonfirmasi
        </Typography>
      )}
      {!compact && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
          {broadcast.sent} terkirim · {broadcast.failed} gagal · {broadcast.skipped} dilewati · {remaining} menunggu
        </Typography>
      )}
    </Box>
  );
}
