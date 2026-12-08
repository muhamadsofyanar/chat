// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Alert, Box, Button, Chip, Paper, Skeleton, Stack, Typography } from '@mui/material';
import AlarmIcon from '@mui/icons-material/AlarmOutlined';
import type { UseQueryResult } from '@tanstack/react-query';
import { type FollowUpReminder, type ReminderSummary, reminderTimeLabel } from '../followUpReminders';
import { followUpDate } from '../followUpTasks';

export default function FollowUpReminderCard({ query, onOpen }: { query: UseQueryResult<ReminderSummary>; onOpen: (item?: FollowUpReminder) => void }) {
  if (query.isPending) return <Skeleton variant="rounded" height={90} sx={{ mb: 2 }} aria-label="Memuat pengingat" />;
  if (query.isError) return <Alert severity="warning" sx={{ mb: 2 }} action={<Button onClick={() => void query.refetch()}>Coba lagi</Button>}>Jumlah pengingat belum bisa diperiksa.</Alert>;
  const { due_count: count = 0, data: items = [], next, server_now: now } = query.data;
  return <Paper variant="outlined" sx={{ p: 2, mb: 0, borderRadius: '8px', bgcolor: 'background.paper' }} data-testid="follow-up-reminder-card">
    <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ alignItems: { sm: 'center' }, gap: 1.5, mb: items.length ? 1.5 : 0 }}>
      <Stack direction="row" sx={{ flex: 1, alignItems: 'center', gap: 1.5, minWidth: 0 }}>
        <Box sx={{ width: 42, height: 42, borderRadius: '6px', bgcolor: 'action.selected', color: count ? 'warning.main' : 'primary.main', display: 'grid', placeItems: 'center', flexShrink: 0 }}><AlarmIcon /></Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600 }}>{count ? `${count} tindak lanjut menunggu` : 'Tidak ada tindak lanjut yang terlambat'}</Typography>
          <Typography variant="body2" color="text.secondary">{count ? 'Tugas yang sudah jatuh tempo pada nomor yang dapat Anda akses.' : next ? `Berikutnya: ${next.name || `+${next.number}`} · ${followUpDate(next.due_at)}` : 'Pengingat baru akan tampil saat waktunya tiba.'}</Typography>
        </Box>
      </Stack>
      <Button variant="outlined" onClick={() => onOpen()} sx={{ alignSelf: { xs: 'flex-end', sm: 'center' }, flexShrink: 0 }}>Lihat semua</Button>
    </Stack>
    {items.slice(0, 3).map(item => <Stack key={item.id} direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1.5, pt: 1.5, mt: 1.5, borderTop: '1px solid', borderColor: 'divider', alignItems: { sm: 'center' } }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 600 }}>{item.name || `+${item.number}`}</Typography>
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{item.reason}</Typography>
        <Typography variant="caption" color="text.secondary">{item.agent_name} · {item.assigned_name || 'Antrean tim'} · {followUpDate(item.due_at)}</Typography>
      </Box>
      <Chip variant="outlined" color="warning" label={reminderTimeLabel(item.due_at, now)} size="small" />
      <Button variant="outlined" onClick={() => onOpen(item)}>Tinjau pesan</Button>
    </Stack>)}
  </Paper>;
}
