// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Alert, Box, Button, Chip, Paper, Skeleton, Stack, Typography } from '@mui/material';
import WorkspaceIllustration from './common/WorkspaceIllustration';
import AlarmIcon from '@mui/icons-material/AlarmOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForwardRounded';
import { activityHeader, panelInset } from './dashboard/overviewStyles';
import type { UseQueryResult } from '@tanstack/react-query';
import { type FollowUpReminder, type ReminderSummary, reminderTimeLabel } from '../followUpReminders';
import { followUpDate } from '../followUpTasks';

export default function FollowUpReminderCard({ query, onOpen, compact = false }: {
  query: UseQueryResult<ReminderSummary>; onOpen: (item?: FollowUpReminder) => void; compact?: boolean;
}) {
  if (query.isPending) return <Skeleton variant="rounded" height={compact ? 56 : 90} sx={compact ? { my: 2, mx: panelInset } : { mb: 2 }} aria-label="Memuat pengingat" />;
  if (query.isError) return <Alert severity="warning" sx={compact ? { m: 2 } : { mb: 2 }} action={<Button onClick={() => void query.refetch()}>Coba lagi</Button>}>Jumlah pengingat belum bisa diperiksa.</Alert>;
  const { due_count: count = 0, data: items = [], next, server_now: now } = query.data;
  return <Paper component="section" variant={compact ? 'elevation' : 'outlined'} elevation={0} aria-label={compact ? 'Tindak lanjut' : undefined}
    sx={{ overflowWrap: 'anywhere', ...(compact ? { borderRadius: 0 } : { p: 2, borderRadius: '16px' }) }}
    data-testid="follow-up-reminder-card">
    {compact ? (
      <Box sx={activityHeader}>
        <AlarmIcon color={count ? 'warning' : 'primary'} sx={{ fontSize: 22 }} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography component="h2">
            {count ? `${count} tindak lanjut menunggu` : 'Tindak lanjut'}
          </Typography>
          <Typography color="text.secondary">
            {count ? 'Jatuh tempo · semua nomor' : next ? `Berikutnya · ${next.name || '+' + next.number} · ${followUpDate(next.due_at)}` : 'Belum ada yang jatuh tempo'}
          </Typography>
        </Box>
        <Button size="small" endIcon={<ArrowForwardIcon />} onClick={() => onOpen()}
          sx={{ '@container activity (max-width: 370px)': { '& .MuiButton-endIcon': { display: 'none' } } }}>Lihat semua</Button>
      </Box>
    ) : (
      <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ alignItems: { sm: 'center' }, gap: 1.5, mb: items.length ? 1.5 : 0 }}>
        <Stack direction="row" sx={{ flex: 1, alignItems: 'center', gap: 1.5, minWidth: 0 }}>
          {!count && !next ? <Box sx={{ flexShrink: 0 }}><WorkspaceIllustration kind="schedule" size={88} /></Box> : <Box sx={{ width: 42, height: 42, borderRadius: '50%', bgcolor: 'action.selected', color: count ? 'warning.main' : 'primary.main', display: 'grid', placeItems: 'center', flexShrink: 0 }}><AlarmIcon /></Box>}
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 500 }}>{count ? `${count} tindak lanjut menunggu` : 'Tidak ada tindak lanjut yang terlambat'}</Typography>
            <Typography variant="body2" color="text.secondary">{count ? 'Tugas yang sudah jatuh tempo pada nomor yang dapat Anda akses.' : next ? `Berikutnya: ${next.name || `+${next.number}`} · ${followUpDate(next.due_at)}` : 'Pengingat baru akan tampil saat waktunya tiba.'}</Typography>
          </Box>
        </Stack>
        <Button variant={count ? "outlined" : "text"} onClick={() => onOpen()} sx={{ alignSelf: { xs: 'flex-end', sm: 'center' }, flexShrink: 0 }}>Lihat semua</Button>
      </Stack>
    )}
    {items.slice(0, 3).map(item => <Stack key={item.id} direction={compact ? 'row' : { xs: 'column', sm: 'row' }}
      sx={{ pt: 1.5, borderTop: '1px solid', borderColor: 'divider',
        ...(compact ? { mx: panelInset, pb: 1.5, gap: 1, flexWrap: 'wrap', alignItems: 'center' } : { mt: 1.5, gap: 1.5, alignItems: { sm: 'center' } }) }}>
      <Box sx={{ flex: compact ? '1 1 210px' : 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 500 }}>{item.name || `+${item.number}`}</Typography>
        <Typography variant="body2" noWrap={compact} title={item.reason}>{item.reason}</Typography>
        <Typography variant="caption" color="text.secondary">{item.agent_name} · {item.assigned_name || 'Antrean tim'} · {followUpDate(item.due_at)}</Typography>
      </Box>
      <Chip variant="outlined" color="warning" label={reminderTimeLabel(item.due_at, now)} size="small" />
      <Button variant="outlined" size={compact ? 'small' : 'medium'} onClick={() => onOpen(item)}>Tinjau pesan</Button>
    </Stack>)}
  </Paper>;
}
