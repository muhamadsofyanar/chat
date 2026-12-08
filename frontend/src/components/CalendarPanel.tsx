// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useState, type ReactNode } from 'react';
import {
  Box, Typography, Card, CardContent, Button, Stack, IconButton, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions, CircularProgress, Divider, Alert,
  Table, TableBody, TableCell, TableHead, TableRow, useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import DeleteIcon from '@mui/icons-material/Delete';
import AddIcon from '@mui/icons-material/Add';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import EventAvailableIcon from '@mui/icons-material/EventAvailableOutlined';
import AccessTimeIcon from '@mui/icons-material/AccessTimeOutlined';
import PeopleAltIcon from '@mui/icons-material/PeopleAltOutlined';
import TodayIcon from '@mui/icons-material/TodayOutlined';
import { useSchedules, useCancelSchedule, useBroadcastDetail, useResumeBroadcast } from '../hooks';
import PageHeader from './PageHeader';
import CampaignComposer from './broadcast/CampaignComposer';
import BroadcastProgress from './broadcast/BroadcastProgress';
import BroadcastQuarantineSummary from './broadcast/BroadcastQuarantineSummary';
import { swalConfirm, swalToast } from '../services/swal';
import type { ScheduledMessage } from '../types';

const DOW = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const STATUS_COLOR: Record<string, 'success' | 'warning' | 'error' | 'default'> = {
  scheduled: 'warning', running: 'warning', resuming: 'warning', wa_restricted: 'warning', done: 'success', failed: 'error', cancelled: 'default', interrupted: 'error',
};
const STATUS_LABEL: Record<string, string> = {
  scheduled: 'Terjadwal', running: 'Sedang kirim', resuming: 'Mencoba lanjut', wa_restricted: 'Dijeda WhatsApp', done: 'Selesai', failed: 'Gagal', interrupted: 'Tertunda', cancelled: 'Dibatalkan',
};
const RCP_COLOR: Record<string, 'success' | 'warning' | 'error' | 'default'> = {
  sent: 'success', failed: 'error', skipped: 'default', pending: 'warning',
};
const RCP_LABEL: Record<string, string> = {
  sent: 'Terkirim', failed: 'Gagal', skipped: 'Dilewati', pending: 'Menunggu',
};
const pad = (n: number) => String(n).padStart(2, '0');

function SectionHeader({ icon, title, subtitle }: { icon: ReactNode; title: string; subtitle?: string }) {
  return (
    <Stack direction="row" sx={{ alignItems: 'center', gap: 1, mb: 1 }}>
      <Box sx={{
        width: 30, height: 30, display: 'grid', placeItems: 'center', borderRadius: 1,
        bgcolor: 'action.hover', color: 'primary.main', flexShrink: 0,
      }}>
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{title}</Typography>
        {subtitle && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{subtitle}</Typography>}
      </Box>
    </Stack>
  );
}

function statusTone(status: string) {
  if (status === 'done') return 'success.main';
  if (status === 'failed' || status === 'interrupted') return 'error.main';
  if (status === 'wa_restricted') return 'warning.main';
  if (status === 'cancelled') return 'text.disabled';
  return 'warning.main';
}

function dateKeyFromDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function shortDate(key: string | null) {
  if (!key) return '';
  return new Date(`${key}T00:00:00`).toLocaleDateString('id-ID', {
    weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
  });
}

function scheduledTime(s: ScheduledMessage) {
  return new Date(s.run_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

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
  const theme = useTheme();
  const mobileDialog = useMediaQuery(theme.breakpoints.down('sm'));
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [selDate, setSelDate] = useState<string>(dateKeyFromDate(today));
  const [appliedSeed, setAppliedSeed] = useState(seed?.n);
  const [composer, setComposer] = useState<{ date: string; seed?: { value: string; n: number } | null } | null>(() =>
    seed?.value?.trim() ? { date: dateKeyFromDate(new Date()), seed } : null);
  if (seed?.value?.trim() && appliedSeed !== seed.n) {
    setAppliedSeed(seed.n);
    setComposer({ date: dateKeyFromDate(new Date()), seed });
  }
  useEffect(() => { if (seed?.value?.trim()) onSeedConsumed?.(); }, [seed, onSeedConsumed]);
  const [detailId, setDetailId] = useState<number | null>(null);

  const { data: schedules, isPending: loadingSchedules, isError: schedulesError, refetch: reloadSchedules } = useSchedules(agentId);
  const cancelSchedule = useCancelSchedule(agentId);
  const { data: detail } = useBroadcastDetail(agentId, detailId);
  const resumeBroadcast = useResumeBroadcast(agentId);

  const resume = async () => {
    if (!detail?.broadcast) return;
    try {
      await resumeBroadcast.mutateAsync(detail.broadcast.id);
      swalToast('Mencoba melanjutkan Blast.');
    } catch (error) {
      const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      swalToast(message || 'Blast belum bisa dilanjutkan.', 'error');
    }
  };

  const byDate: Record<string, ScheduledMessage[]> = {};
  (schedules || []).forEach(s => {
    const key = dateKeyFromDate(new Date(s.run_at));
    (byDate[key] ||= []).push(s);
  });
  Object.values(byDate).forEach(list => {
    list.sort((a, b) => new Date(a.run_at).getTime() - new Date(b.run_at).getTime());
  });

  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(firstDow).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const dateKey = (day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;
  const todayKey = dateKeyFromDate(today);
  const isToday = (day: number) => dateKey(day) === todayKey;
  const daySchedules = byDate[selDate] || [];
  const activeCount = daySchedules.filter(s => s.status === 'scheduled' || s.status === 'running' || s.status === 'resuming').length;
  const monthSchedules = (schedules || []).filter(s => {
    const d = new Date(s.run_at);
    return d.getFullYear() === year && d.getMonth() === month;
  });
  const monthActive = monthSchedules.filter(s => s.status === 'scheduled' || s.status === 'running' || s.status === 'resuming').length;
  const monthDone = monthSchedules.filter(s => s.status === 'done').length;
  const monthIssues = monthSchedules.filter(s => s.status === 'failed' || s.status === 'interrupted' || s.status === 'wa_restricted').length;
  const prevMonth = () => {
    if (month === 0) { setYear(y => y - 1); setMonth(11); } else setMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (month === 11) { setYear(y => y + 1); setMonth(0); } else setMonth(m => m + 1);
  };

  const openCreate = (key = selDate) => { setSelDate(key); setComposer({ date: key }); };

  const cancel = async (s: ScheduledMessage) => {
    const ok = await swalConfirm('Batalkan jadwal ini?', `${scheduledTime(s)} - ${s.recipient_count} ${s.target_type === 'group' ? 'grup' : 'nomor'}`);
    if (!ok) return;
    try {
      await cancelSchedule.mutateAsync(s.id);
      swalToast('Jadwal dibatalkan');
    } catch {
      swalToast('Jadwal belum bisa dibatalkan', 'error');
    }
  };

  const closeDetail = () => setDetailId(null);

  return (
    <Box>
      <PageHeader title="Jadwal Blast" subtitle="Atur waktu pengiriman dan pantau hasilnya."
        action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => openCreate()}>Buat Jadwal</Button>} />
      {schedulesError && <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => void reloadSchedules()}>Coba lagi</Button>}>Jadwal belum bisa dimuat.</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.1fr) 380px' }, gap: 1.5, alignItems: 'start' }}>
        <Card>
          <CardContent>
            <SectionHeader
              icon={<EventAvailableIcon fontSize="small" />}
              title="Kalender pengiriman"
            />
            <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1, mb: 0.75 }}>
              <Stack direction="row" sx={{ alignItems: 'center', gap: { xs: 0.25, sm: 1 } }}>
                <IconButton onClick={prevMonth} aria-label="Bulan sebelumnya"><ChevronLeftIcon /></IconButton>
                <Typography sx={{ fontWeight: 600, minWidth: { xs: 128, sm: 160 }, textAlign: 'center' }}>{MONTHS[month]} {year}</Typography>
                <IconButton onClick={nextMonth} aria-label="Bulan berikutnya"><ChevronRightIcon /></IconButton>
              </Stack>
              <Button size="small" variant="outlined" startIcon={<TodayIcon />} onClick={() => {
                const now = new Date();
                setYear(now.getFullYear());
                setMonth(now.getMonth());
                setSelDate(dateKeyFromDate(now));
              }} sx={{ flexShrink: 0 }}>
                Hari ini
              </Button>
            </Stack>

            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', mb: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 1, bgcolor: 'action.hover', overflow: 'hidden' }}>
              <Box sx={{ px: 1, py: 0.75, textAlign: 'center' }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{monthSchedules.length} jadwal</Typography>
                <Typography variant="caption" color="text.secondary">Bulan ini</Typography>
              </Box>
              <Box sx={{ px: 1, py: 0.75, textAlign: 'center', borderLeft: '1px solid', borderColor: 'divider' }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, color: monthActive ? 'warning.main' : 'text.primary' }}>{monthActive}</Typography>
                <Typography variant="caption" color="text.secondary">Aktif</Typography>
              </Box>
              <Box sx={{ px: 1, py: 0.75, textAlign: 'center', borderLeft: '1px solid', borderColor: 'divider' }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, color: monthDone ? 'success.main' : 'text.primary' }}>{monthDone}</Typography>
                <Typography variant="caption" color="text.secondary">Selesai</Typography>
              </Box>
            </Box>
            {monthIssues > 0 && (
              <Alert severity="warning" icon={false} sx={{ mb: 1.25 }}>
                {monthIssues} jadwal perlu diperiksa.
              </Alert>
            )}
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 0.5, mb: 0.5 }}>
              {DOW.map(d => <Typography key={d} variant="caption" sx={{ textAlign: 'center', fontWeight: 700, color: 'text.secondary' }}>{d}</Typography>)}
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 0.5 }}>
              {cells.map((day, i) => day === null ? <Box key={i} /> : (() => {
                const key = dateKey(day);
                const items = byDate[key] || [];
                const selected = key === selDate;
                const failed = items.some(s => s.status === 'failed' || s.status === 'interrupted' || s.status === 'wa_restricted');
                const done = items.some(s => s.status === 'done');
                return (
                  <Box component="button" type="button" key={i} onClick={() => setSelDate(key)}
                    aria-label={shortDate(key)} aria-pressed={selected} title="Lihat agenda tanggal ini"
                    sx={{
                      cursor: 'pointer', border: '1px solid', borderColor: selected ? 'primary.main' : 'divider', borderRadius: 1,
                      minHeight: { xs: 58, sm: 72 }, p: 0.75, font: 'inherit', color: 'text.primary', textAlign: 'left', bgcolor: selected ? 'action.selected' : isToday(day) ? 'action.hover' : 'background.paper',
                      '&:hover': { bgcolor: 'action.hover' },
                    }}>
                    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 0.5 }}>
                      <Typography variant="caption" sx={{ fontWeight: 600 }}>{day}</Typography>
                      {items.length > 0 && <Chip size="small" label={items.length} color={failed ? 'error' : done ? 'success' : 'warning'} sx={{ height: 18, minWidth: 22, fontSize: 11 }} />}
                    </Stack>
                    {items.length > 0 && (
                      <>
                        <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' }, mt: 0.65, lineHeight: 1.2 }}>
                          {scheduledTime(items[0])}{items.length > 1 ? ` +${items.length - 1}` : ''}
                        </Typography>
                        <Box sx={{ mt: 0.6, display: 'flex', gap: 0.35, flexWrap: 'wrap' }}>
                          {items.slice(0, 4).map(s => (
                            <Box key={s.id} sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: statusTone(s.status) }} />
                          ))}
                        </Box>
                      </>
                    )}
                  </Box>
                );
              })())}
            </Box>
          </CardContent>
        </Card>

        <Card sx={{ position: { lg: 'sticky' }, top: { lg: 12 } }}>
          <CardContent>
            <Stack direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
              <SectionHeader
                icon={<AccessTimeIcon fontSize="small" />}
                title="Agenda"
                subtitle={shortDate(selDate)}
              />
            </Stack>
            <Stack direction="row" spacing={0.75} sx={{ mb: 1.25, flexWrap: 'wrap', gap: 0.75 }}>
              <Chip size="small" label={`${daySchedules.length} total`} />
              <Chip size="small" label={`${activeCount} aktif`} color={activeCount ? 'warning' : 'default'} />
              <Chip size="small" label={`${daySchedules.filter(s => s.status === 'done').length} selesai`} color={daySchedules.some(s => s.status === 'done') ? 'success' : 'default'} variant="outlined" />
              {daySchedules.some(s => s.status === 'failed' || s.status === 'interrupted' || s.status === 'wa_restricted') && (
                <Chip size="small" label="Ada yang perlu dicek" color="error" />
              )}
            </Stack>
            <Divider sx={{ mb: 1 }} />

            {loadingSchedules ? <Box sx={{ py: 4, textAlign: 'center' }}><CircularProgress size={24} /></Box> : daySchedules.length === 0 ? (
              <Box sx={{ py: 4, px: 1, textAlign: 'center', color: 'text.secondary' }}>
                <EventAvailableIcon sx={{ fontSize: 34, color: 'text.disabled', mb: 1 }} />
                <Typography variant="body2" sx={{ fontWeight: 700, color: 'text.primary' }}>Belum ada jadwal.</Typography>
              </Box>
            ) : (
              <Stack spacing={1} sx={{ maxHeight: { xs: 420, lg: 'calc(100vh - 250px)' }, overflowY: 'auto', pr: 0.25 }}>
                {daySchedules.map(s => (
                  <Box key={s.id} sx={{ p: 1.1, border: '1px solid', borderColor: 'divider', borderRadius: 1, bgcolor: 'background.paper' }}>
                    <Stack direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mb: 0.35, flexWrap: 'wrap', gap: 0.5 }}>
                          <Chip size="small" icon={<AccessTimeIcon />} label={scheduledTime(s)} variant="outlined" />
                          <Chip size="small" icon={<PeopleAltIcon />} label={`${s.recipient_count} ${s.target_type === 'group' ? 'grup' : 'nomor'}`} variant="outlined" />
                          {s.media_type && <Chip size="small" icon={<AttachFileIcon />} label={s.file_name || 'Lampiran'} variant="outlined" />}
                          {s.risk_level === 'high' && <Chip size="small" label="Perlu perhatian" color="warning" variant="outlined" />}
                        </Stack>
                        <Typography variant="body2" sx={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {s.message}
                        </Typography>
                      </Box>
                      <Chip size="small" label={STATUS_LABEL[s.status] ?? s.status} color={STATUS_COLOR[s.status] ?? 'default'} />
                    </Stack>
                    <Stack direction="row" spacing={0.75} sx={{ mt: 1, justifyContent: 'flex-end', alignItems: 'center' }}>
                      {s.broadcast_id && (
                        <Button size="small" variant="outlined" startIcon={<VisibilityIcon />} onClick={() => setDetailId(s.broadcast_id || null)}>
                          Lihat Hasil
                        </Button>
                      )}
                      {s.status === 'scheduled' && (
                        <Button size="small" color="error" variant="text" startIcon={<DeleteIcon />} onClick={() => cancel(s)}>
                          Batalkan
                        </Button>
                      )}
                    </Stack>
                  </Box>
                ))}
              </Stack>
            )}
          </CardContent>
        </Card>
      </Box>

      {composer && <CampaignComposer key={agentId} agentId={agentId} mode="schedule" initialDate={composer.date}
        seed={composer.seed} open onClose={() => setComposer(null)} onStarted={(_, date) => {
          setComposer(null);
          if (date) { const selected = new Date(`${date}T00:00:00`); setSelDate(date); setYear(selected.getFullYear()); setMonth(selected.getMonth()); }
        }} />}

      <Dialog open={!!detailId} onClose={closeDetail} fullWidth maxWidth="sm" fullScreen={mobileDialog}>
        <DialogTitle>Hasil Blast Terjadwal</DialogTitle>
        <DialogContent dividers>
          {detail ? (() => {
            const b = detail.broadcast;
            return (
              <>
                <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1 }}>
                  <Chip label={STATUS_LABEL[b.status] ?? b.status} color={STATUS_COLOR[b.status] ?? 'default'} />
                </Stack>
                <Box sx={{ p: 1.25, bgcolor: 'action.hover', borderRadius: 1, mb: 1.5 }}>
                  <BroadcastProgress broadcast={b} />
                </Box>
                <BroadcastQuarantineSummary rotation={detail.rotation} compact />
                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', my: 1.5 }}>{b.message}</Typography>
                {b.status === 'wa_restricted' && (
                  <Alert severity="warning" icon={false} sx={{ mb: 1.5 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>Pengiriman dijeda oleh WhatsApp</Typography>
                    <Typography variant="caption" sx={{ display: 'block' }}>
                      {Math.max(0, b.total - b.sent - b.failed - b.skipped)} penerima masih menunggu.
                    </Typography>
                    {b.pause_code ? <Typography variant="caption" color="text.secondary">Detail teknis: kode {b.pause_code}</Typography> : null}
                  </Alert>
                )}
                <Box sx={{ maxHeight: 360, overflowY: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell>Nomor</TableCell>
                        <TableCell>Nama</TableCell>
                        <TableCell align="right">Status</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {detail.recipients.map(r => (
                        <TableRow key={r.id}>
                          <TableCell>+{r.number}</TableCell>
                          <TableCell>{r.name || '-'}</TableCell>
                          <TableCell align="right">
                            <Chip size="small" label={RCP_LABEL[r.status] ?? r.status} color={RCP_COLOR[r.status] ?? 'default'} />
                            {r.error && <Typography variant="caption" color={r.status === 'pending' ? 'warning.main' : 'error'} sx={{ display: 'block' }}>{r.error}</Typography>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              </>
            );
          })() : (
            <Box sx={{ textAlign: 'center', py: 3 }}><CircularProgress /></Box>
          )}
        </DialogContent>
        <DialogActions>
          {detail?.broadcast.status === 'wa_restricted' && (
            <Button variant="contained" disabled={resumeBroadcast.isPending} onClick={resume}>
              Coba lanjutkan ({Math.max(0, detail.broadcast.total - detail.broadcast.sent - detail.broadcast.failed - detail.broadcast.skipped)})
            </Button>
          )}
          <Button onClick={closeDetail}>Tutup</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
