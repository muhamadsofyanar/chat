// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useMemo, useState } from 'react';
import { isAxiosError } from 'axios';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton,
  LinearProgress, Paper, Stack, ToggleButton, ToggleButtonGroup,
  Tooltip, Typography,
} from '@mui/material';
import PreviousIcon from '@mui/icons-material/ChevronLeftRounded';
import NextIcon from '@mui/icons-material/ChevronRightRounded';
import AddIcon from '@mui/icons-material/AddRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import CalendarIcon from '@mui/icons-material/CalendarMonthOutlined';
import AgendaIcon from '@mui/icons-material/ViewAgendaOutlined';
import { useSchedules, useCancelSchedule } from '../hooks';
import WorkspaceIllustration from './common/WorkspaceIllustration';
import PageHeader from './PageHeader';
import CampaignComposer from './broadcast/CampaignComposer';
import { localDateKey } from './broadcast/scheduleDraft';
import { asDate, attention, calendarRange, groupSchedules, MONTHS, pending, scheduledTime, scheduleTitle, shortDate } from './broadcast/calendar';
import ScheduleCalendar from './broadcast/ScheduleCalendar';
import ScheduleAgenda from './broadcast/ScheduleAgenda';
import BroadcastDetailDialog from './broadcast/BroadcastDetailDialog';
import { swalToast } from '../services/swal';
import type { ScheduledMessage } from '../types';

const dialogPaper = { borderRadius: '28px', border: 0, m: { xs: 1.5, sm: 3 }, width: 'calc(100% - 24px)', maxHeight: 'calc(100dvh - 32px)' };
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function CalendarPanel({
  agentId,
  seed,
  onSeedConsumed,
}: {
  agentId: number;
  /** Penerima dari tab Kontak (format baris: nomor,nama). n = pemicu agar seed ulang tetap dijalankan. */
  seed?: { value: string; n: number } | null;
  /** Dipanggil setelah seed diterapkan agar parent bisa mengosongkan seed. */
  onSeedConsumed?: () => void;
}) {
  const today = localDateKey(new Date());
  const [selDate, setSelDate] = useState(today);
  const [agendaOpen, setAgendaOpen] = useState(false);
  const [view, setView] = useState<'calendar' | 'agenda'>('calendar');
  const [cancelling, setCancelling] = useState<ScheduledMessage | null>(null);
  const [appliedSeed, setAppliedSeed] = useState(seed?.n);
  const [composer, setComposer] = useState<{ date: string; seed?: { value: string; n: number } | null } | null>(() =>
    seed?.value?.trim() ? { date: today, seed } : null);
  if (seed?.value?.trim() && appliedSeed !== seed.n) {
    setAppliedSeed(seed.n);
    setComposer({ date: today, seed });
  }
  useEffect(() => { if (seed?.value?.trim()) onSeedConsumed?.(); }, [seed, onSeedConsumed]);
  const [detailId, setDetailId] = useState<number | null>(null);

  const selected = asDate(selDate);
  const year = selected.getFullYear(), month = selected.getMonth();
  const range = useMemo(() => calendarRange(year, month), [year, month]);
  const { data: schedules, isPending: loadingSchedules, isError: schedulesError, refetch: reloadSchedules } = useSchedules(agentId, range);
  const cancelSchedule = useCancelSchedule(agentId);
  const byDate = useMemo(() => groupSchedules(schedules || []), [schedules]);
  const dates = Object.keys(byDate).filter(key => key.startsWith(selDate.slice(0, 7))).sort();
  const daySchedules = byDate[selDate] || [];
  const monthSchedules = dates.flatMap(key => byDate[key]);
  const stats = [
    { label: 'Aktif', count: monthSchedules.filter(pending).length, color: 'primary.main' },
    { label: 'Selesai', count: monthSchedules.filter(s => s.status === 'done').length, color: 'success.main' },
    { label: 'Perlu diperiksa', count: monthSchedules.filter(attention).length, color: 'warning.main' },
    { label: 'Dibatalkan', count: monthSchedules.filter(s => s.status === 'cancelled').length, color: 'text.disabled' },
  ];
  const moveMonth = (offset: number) => {
    const first = localDateKey(new Date(year, month + offset, 1, 12));
    setSelDate(first.slice(0, 7) === today.slice(0, 7) ? today : first);
  };
  const openCreate = (key: string) => {
    setAgendaOpen(false);
    setSelDate(key);
    setComposer({ date: key });
  };
  const openDay = (key: string) => {
    if (key >= today && !byDate[key]?.length && !loadingSchedules && !schedulesError) {
      openCreate(key);
      return;
    }
    setSelDate(key);
    setAgendaOpen(true);
  };
  const dismissCancellation = () => {
    if (cancelSchedule.isPending) return;
    setCancelling(null);
    cancelSchedule.reset();
  };
  const cancel = async () => {
    if (!cancelling || cancelSchedule.isPending) return;
    try {
      await cancelSchedule.mutateAsync(cancelling.id);
      setCancelling(null);
      swalToast('Jadwal dibatalkan.', 'success');
    } catch { void reloadSchedules(); }
  };
  const closeDetail = () => setDetailId(null);
  const agenda = (items: ScheduledMessage[]) =>
    <ScheduleAgenda items={items} onCancel={setCancelling} onResult={setDetailId} />;
  const reload = <Alert severity="error" action={<Button color="inherit" onClick={() => void reloadSchedules()}>Coba lagi</Button>}>Jadwal belum bisa dimuat.</Alert>;

  return (
    <Box>
      <PageHeader title="Jadwal Blast" compactMobile dense subtitle="Pilih tanggal untuk menjadwalkan Blast atau melihat agenda."
        action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => openCreate(selDate < today ? today : selDate)}
          sx={{ minHeight: 42, px: { xs: 1.5, sm: 2.5 }, '@media (max-width: 359px)': { fontSize: 13, px: 1.25 } }}>Buat Jadwal</Button>} />

      <Stack sx={{ gap: 1.75 }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5 }}>
          <Stack direction="row" sx={{ alignItems: 'center', gap: { xs: .25, sm: 1 }, flexWrap: 'wrap' }}>
            <Button variant="outlined" onClick={() => setSelDate(today)}
              sx={{ minHeight: 40, mr: { xs: 0, sm: .75 }, px: { xs: 1.5, sm: 2.25 } }}>Hari ini</Button>
            <Tooltip title="Bulan sebelumnya"><IconButton aria-label="Bulan sebelumnya" onClick={() => moveMonth(-1)}><PreviousIcon /></IconButton></Tooltip>
            <Tooltip title="Bulan berikutnya"><IconButton aria-label="Bulan berikutnya" onClick={() => moveMonth(1)}><NextIcon /></IconButton></Tooltip>
            <Typography component="h2" aria-live="polite" sx={{ ml: .75, fontSize: { xs: 19, sm: 23 }, fontWeight: 400,
              '@media (max-width: 370px)': { fontSize: 16, ml: .25 } }}>{MONTHS[month]} {year}</Typography>
          </Stack>
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, alignItems: 'center', justifyContent: 'space-between', width: { xs: '100%', sm: 'auto' } }}>
            <Typography color="text.secondary" variant="caption" sx={{ mr: { sm: 1 } }}>{timeZone}</Typography>
            <ToggleButtonGroup exclusive value={view} onChange={(_, value) => { if (value) setView(value); }}
              aria-label="Tampilan jadwal" size="small" sx={{ borderRadius: '28px',
                '& .MuiToggleButton-root': { gap: .75, fontSize: 13, textTransform: 'none', px: { xs: 1.5, sm: 2 }, minHeight: 40 },
                '& button:first-of-type': { borderRadius: '24px 0 0 24px' }, '& button:last-of-type': { borderRadius: '0 24px 24px 0' },
                '& .Mui-selected': { bgcolor: 'var(--workspace-selected) !important', color: 'var(--workspace-on-selected) !important' },
                '@media (max-width: 359px)': { '& svg': { display: 'none' } } }}>
              <ToggleButton value="calendar"><CalendarIcon sx={{ fontSize: 18 }} />Kalender</ToggleButton>
              <ToggleButton value="agenda"><AgendaIcon sx={{ fontSize: 18 }} />Agenda</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        </Stack>
        {schedulesError && reload}
        {loadingSchedules ? <LinearProgress aria-label="Memuat jadwal" /> :
          !schedulesError && <Stack direction="row" component="section" aria-label="Ringkasan bulan" sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: .5, columnGap: { xs: 1.5, sm: 2.5 }, fontSize: 13 }}>
            <Typography variant="body2" sx={{ fontWeight: 500 }}>{monthSchedules.length} jadwal</Typography>
            {stats.filter(stat => stat.count > 0).map(stat => <Stack key={stat.label} direction="row" sx={{ alignItems: 'center', gap: .75, color: 'text.secondary' }}>
              <Box sx={{ width: 8, height: 8, bgcolor: stat.color, borderRadius: '50%' }} />
              {stat.label} ({stat.count})
            </Stack>)}
          </Stack>}
        {view === 'calendar' ? <ScheduleCalendar selected={selDate} today={today} days={byDate} onOpen={openDay} /> :
          <Paper variant="outlined" sx={{ borderRadius: '20px', overflow: 'hidden' }}>
            {!loadingSchedules && !schedulesError && !dates.length && <Box sx={{ py: 4, px: 2, textAlign: 'center' }}>
              <WorkspaceIllustration kind="schedule" size={160} />
              <Typography sx={{ mt: 1, fontSize: 17, fontWeight: 500 }}>Belum ada jadwal bulan ini</Typography>
            </Box>}
            {dates.map(key => <Box key={key}>
              <Stack direction="row" sx={{ bgcolor: 'var(--color-surface-muted)', alignItems: 'center', justifyContent: 'space-between', gap: 1, py: .75, px: 2, minHeight: 48 }}>
                <Typography component="h3" sx={{ fontWeight: 500, fontSize: 15 }}>{shortDate(key)}</Typography>
                {key >= today && <IconButton aria-label={'Tambah jadwal ' + shortDate(key)} onClick={() => openCreate(key)}><AddIcon fontSize="small" /></IconButton>}
              </Stack>
              <Box sx={{ px: { xs: 1.75, sm: 3 } }}>{agenda(byDate[key])}</Box>
            </Box>)}
          </Paper>}
      </Stack>

      <Dialog open={agendaOpen} onClose={() => setAgendaOpen(false)} fullWidth maxWidth="sm" aria-labelledby="agenda-day"
        slotProps={{ paper: { sx: dialogPaper } }}>
        <Stack direction="row" sx={{ px: { xs: 2, sm: 3 }, py: 2, gap: 1.5, alignItems: 'center' }}>
          <Box sx={{ display: { xs: 'none', sm: 'grid' }, placeItems: 'center', width: 46, height: 46, bgcolor: 'var(--workspace-selected)',
            color: 'var(--workspace-on-selected)', borderRadius: '50%' }}><CalendarIcon /></Box>
          <Box sx={{ flex: 1 }}>
            <DialogTitle id="agenda-day" sx={{ p: 0, border: 0, fontSize: { xs: 19, sm: 22 }, lineHeight: 1.35 }}>{shortDate(selDate)}</DialogTitle>
            <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>
              {!schedulesError && !loadingSchedules && daySchedules.length + ' jadwal · '}{timeZone}
            </Typography>
          </Box>
          <IconButton aria-label="Tutup agenda" onClick={() => setAgendaOpen(false)}><CloseIcon /></IconButton>
        </Stack>
        <DialogContent dividers sx={{ py: .25, px: { xs: 2, sm: 3 } }}>
          {loadingSchedules ? <LinearProgress aria-label="Memuat agenda" /> : schedulesError ? reload :
            daySchedules.length ? agenda(daySchedules) : <Box sx={{ py: 3, textAlign: 'center' }}>
              <WorkspaceIllustration kind="schedule" size={134} />
              <Typography sx={{ mt: 1, fontWeight: 500 }}>Tidak ada jadwal pada tanggal ini</Typography>
              {selDate < today && <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Pilih hari ini atau tanggal mendatang untuk membuat jadwal.</Typography>}
            </Box>}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 2 }}>
          <Button onClick={() => setAgendaOpen(false)}>Tutup</Button>
          {selDate >= today && <Button variant="contained" startIcon={<AddIcon />} onClick={() => openCreate(selDate)}>Tambah jadwal</Button>}
        </DialogActions>
      </Dialog>

      <Dialog open={!!cancelling} onClose={dismissCancellation} aria-labelledby="cancel-schedule" fullWidth maxWidth="xs"
        slotProps={{ paper: { sx: dialogPaper } }}>
        <DialogTitle id="cancel-schedule">Batalkan jadwal ini?</DialogTitle>
        <DialogContent sx={{ overflowWrap: 'anywhere' }}>
          {cancelling && <>
            <Typography>{shortDate(localDateKey(new Date(cancelling.run_at)))} · {scheduledTime(cancelling)}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{cancelling.recipient_count} {cancelling.target_type === 'group' ? 'grup' : 'nomor'}</Typography>
            <Typography variant="body2" sx={{ mt: 2, p: 1.75, borderRadius: '14px', bgcolor: 'var(--color-surface-muted)', whiteSpace: 'pre-wrap' }}>{scheduleTitle(cancelling)}</Typography>
          </>}
          {cancelSchedule.isError && <Alert severity="error" sx={{ mt: 2 }}>{(isAxiosError(cancelSchedule.error) && cancelSchedule.error.response?.data?.error) || 'Jadwal belum bisa dibatalkan.'}</Alert>}
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 2, flexWrap: 'wrap', gap: .75 }}>
          <Button disabled={cancelSchedule.isPending} onClick={dismissCancellation}>Kembali</Button>
          <Button disabled={cancelSchedule.isPending || !schedules?.some(s => s.id === cancelling?.id && s.status === 'scheduled')}
            color="error" variant="contained" onClick={() => void cancel()}>Batalkan jadwal</Button>
        </DialogActions>
      </Dialog>

      {composer && <CampaignComposer key={agentId} agentId={agentId} mode="schedule" initialDate={composer.date}
        seed={composer.seed} open onClose={() => setComposer(null)} onStarted={(_, date) => {
          setComposer(null);
          if (date) setSelDate(date);
        }} />}

      <BroadcastDetailDialog agentId={agentId} id={detailId} scheduled onClose={closeDetail} />
    </Box>
  );
}
