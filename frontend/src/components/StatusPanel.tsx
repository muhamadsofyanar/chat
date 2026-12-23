// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Divider, IconButton, Paper, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import NotesOutlinedIcon from '@mui/icons-material/NotesOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import SendOutlinedIcon from '@mui/icons-material/SendOutlined';
import CloseIcon from '@mui/icons-material/Close';
import { useStatuses, useCreateStatus, useCancelStatus } from '../hooks';
import PageHeader from './PageHeader';
import ScheduleLimits from './common/ScheduleLimits';
import { defaultLateMinutes, scheduleWindow, windowTime } from './broadcast/scheduleDraft';
import WhatsAppEditor from './WhatsAppEditor';
import { swalConfirm, swalToast } from '../services/swal';
import type { ScheduledStatus } from '../types';
import StatusPreview from './status/StatusPreview';
import StatusHistory from './status/StatusHistory';
import { STATUS_CAPTION_LIMIT, STATUS_TEXT_LIMIT, STATUS_VIDEO_SECONDS, formatStatusDate, localScheduleValue, scheduleISO, statusFileError, statusLinkError, statusText, type StatusContentKind } from './status/statusForm';

export default function StatusPanel({ agentId, connected = false }: { agentId: number; connected?: boolean }) {
  const history = useStatuses(agentId);
  const create = useCreateStatus(agentId);
  const cancel = useCancelStatus(agentId);
  const [kind, setKind] = useState<StatusContentKind>('text');
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [url, setURL] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState('');
  const [mode, setMode] = useState<'now' | 'schedule'>('now');
  const [runAt, setRunAt] = useState(localScheduleValue);
  const [lateMinutes, setLateMinutes] = useState(defaultLateMinutes);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [lastId, setLastId] = useState<number | null>(null);
  const last = history.data?.find(item => item.id === lastId);
  const submitGuard = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const content = statusText(text, link);
  const limit = kind === 'text' ? STATUS_TEXT_LIMIT : STATUS_CAPTION_LIMIT;
  const count = Array.from(content).length;
  const linkError = statusLinkError(link);
  const busy = create.isPending || confirming;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [url]);

  const clearFile = () => { setFile(null); setURL(null); setMediaError(''); };
  const pickFile = (next: File | undefined) => {
    if (!next) return;
    const issue = statusFileError(next, kind);
    if (issue) { setMediaError(issue); return; }
    setURL(URL.createObjectURL(next)); setFile(next); setMediaError(''); setError('');
  };
  const submit = async () => {
    if (submitGuard.current) return;
    setError('');
    if (kind !== 'text' && !file) { setError(`Pilih ${kind === 'image' ? 'foto' : 'video'} terlebih dahulu.`); return; }
    if (!content && !file) { setError('Isi teks atau tautan terlebih dahulu.'); return; }
    if (mediaError || linkError || count > limit) { setError(mediaError || linkError || `Teks beserta tautan maksimal ${limit} karakter.`); return; }
    const iso = mode === 'schedule' ? scheduleISO(runAt) : null;
    if (mode === 'schedule' && !iso) { setError('Pilih tanggal dan waktu di masa depan.'); return; }
    if (mode === 'now' && !connected) { setError('Sambungkan WhatsApp atau pilih Jadwalkan.'); return; }
    submitGuard.current = true;
    setConfirming(true);
    try {
      const startBy = scheduleWindow(iso || undefined, lateMinutes).startBy;
      const accepted = await swalConfirm(mode === 'now' ? 'Posting status sekarang?' : `Jadwalkan untuk ${formatStatusDate(iso!)}?`,
        startBy ? `Jika belum dikirim sebelum ${windowTime(startBy)}, status akan dilewati.` : 'Status akan mengikuti pengaturan privasi WhatsApp nomor ini.');
      if (!accepted) return;
      const payload = new FormData();
      payload.append('text', content);
      if (file) payload.append('file', file);
      if (iso) {
        payload.append('run_at', iso);
        payload.append('late_minutes', String(lateMinutes));
      }
      const result = await create.mutateAsync(payload);
      setLastId(result?.data?.id ?? null);
      setText(''); setLink(''); clearFile();
      swalToast(mode === 'now' ? 'Status masuk antrean. Pantau hasilnya di riwayat.' : 'Jadwal status tersimpan.');
    } catch (failure) {
      setError((failure as { response?: { data?: { error?: string } } }).response?.data?.error || 'Belum mendapat konfirmasi penyimpanan. Periksa riwayat sebelum mencoba lagi.');
    } finally { submitGuard.current = false; setConfirming(false); }
  };
  const cancelStatus = async (item: ScheduledStatus) => {
    if (!await swalConfirm('Batalkan jadwal status?', 'Jadwal yang belum diproses akan dihentikan.')) return;
    try { await cancel.mutateAsync(item.id); swalToast('Jadwal dibatalkan.'); }
    catch (failure) { swalToast((failure as { response?: { data?: { error?: string } } }).response?.data?.error || 'Jadwal belum dapat dibatalkan. Periksa riwayat terbaru.', 'error'); }
  };

  return <Box>
    {last && <Alert sx={{mb: 2}} severity={last.status === 'done' ? 'success' :
      last.status === 'failed' || last.status === 'expired' ? 'error' : last.status === 'interrupted' ? 'warning' : 'info'}>
      Status #{last.id} · {last.error || (last.status === 'done' ? 'Diterima WhatsApp. Periksa tampilan di HP.' :
        last.status === 'running' ? 'Menunggu konfirmasi WhatsApp. Jangan kirim ulang.' :
        last.status === 'scheduled' ? 'Terjadwal atau menunggu giliran.' : 'Periksa riwayat di bawah.')}
    </Alert>}
    <PageHeader title="Status / Story" subtitle="Siapkan status, atur waktu tayang, dan pantau hasil pengirimannya." />
    <Paper variant="outlined" sx={{ mb: 3, overflow: 'hidden' }}>
      <Box sx={{ px: { xs: 2, sm: 3 }, py: 2, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
        <Typography component="h2" sx={{ fontSize: 17, fontWeight: 600 }}>Buat status</Typography>
        <Typography variant="body2" color="text.secondary">Status tampil 24 jam dan mengikuti privasi WhatsApp Anda.</Typography>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 320px' } }}>
        <Box component="form" aria-label="Form status" noValidate onSubmit={e => { e.preventDefault(); void submit(); }} sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
          <Stack spacing={2.5}>
            <Box><Typography sx={{ fontSize: 14, fontWeight: 600, mb: 1.25 }}>1. Isi status</Typography>
              <ToggleButtonGroup exclusive fullWidth value={kind} onChange={(_, next: StatusContentKind | null) => { if (next) { setKind(next); clearFile(); setError(''); } }} disabled={busy} aria-label="Jenis status" sx={{ '& .MuiToggleButton-root': { gap: .75, px: 1, minHeight: 48 } }}>
                <ToggleButton value="text" aria-label="Teks dan tautan"><NotesOutlinedIcon fontSize="small" />Teks</ToggleButton>
                <ToggleButton value="image" aria-label="Foto"><ImageOutlinedIcon fontSize="small" />Foto</ToggleButton>
                <ToggleButton value="video" aria-label="Video"><VideocamOutlinedIcon fontSize="small" />Video</ToggleButton>
              </ToggleButtonGroup>
            </Box>
            {kind !== 'text' && <Box sx={{ p: 2, border: '1px dashed', borderColor: mediaError ? 'error.main' : 'divider', borderRadius: '6px', bgcolor: 'action.hover' }}>
              <input ref={fileInput} type="file" hidden accept={kind === 'image' ? 'image/jpeg,image/png,image/webp' : 'video/mp4'} onChange={e => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
              <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                <Box sx={{ flex: 1, minWidth: 0 }}><Typography sx={{ fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>{file?.name || `Tambahkan ${kind === 'image' ? 'foto' : 'video'}`}</Typography><Typography variant="caption" color="text.secondary">{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : kind === 'image' ? 'JPG, PNG, WebP. Maksimal 5 MB.' : 'MP4 H.264/AAC. Maksimal 16 MB dan 90 detik.'}</Typography></Box>
                <Button variant="outlined" disabled={busy} onClick={() => fileInput.current?.click()} startIcon={<UploadFileOutlinedIcon fontSize="small" />} sx={{ bgcolor: 'background.paper', flexShrink: 0 }}>{file ? 'Ganti' : 'Pilih file'}</Button>
                {file && <IconButton aria-label="Hapus media" disabled={busy} onClick={clearFile}><CloseIcon fontSize="small" /></IconButton>}
              </Stack>
              {mediaError && <Typography role="alert" variant="caption" color="error.main" sx={{ mt: 1, display: 'block' }}>{mediaError}</Typography>}
            </Box>}
            <Box>
              <WhatsAppEditor rows={kind === 'text' ? 4 : 3} label={kind === 'text' ? 'Teks status' : 'Caption (opsional)'} value={text} disabled={busy} showPreviewToggle={false} onChange={value => { setText(value); setError(''); }} placeholder={kind === 'text' ? 'Contoh: Ada promo spesial minggu ini. Lihat penawarannya di tautan berikut.' : 'Tambahkan keterangan untuk foto atau video Anda.'} error={count > limit} />
              <Typography variant="caption" sx={{ display: 'block', textAlign: 'right', mt: .75, color: count > limit ? 'error.main' : 'text.secondary' }}>{count}/{limit} karakter, termasuk tautan</Typography>
            </Box>
            <TextField fullWidth label="Tautan (opsional)" value={link} disabled={busy} onChange={e => { setLink(e.target.value); setError(''); }} placeholder="https://website-anda.com/promo" error={!!linkError} helperText={linkError || 'Tautan akan disertakan di bawah teks atau caption.'} slotProps={{ input: { startAdornment: <LinkOutlinedIcon sx={{ mr: 1, color: 'text.secondary', fontSize: 20 }} /> } }} />
            <Divider />
            <Box><Typography sx={{ fontSize: 14, fontWeight: 600, mb: 1.25 }}>2. Waktu tayang</Typography>
              <ToggleButtonGroup exclusive value={mode} onChange={(_, next: 'now' | 'schedule' | null) => { if (next) { setMode(next); setError(''); } }} disabled={busy} fullWidth aria-label="Waktu tayang" sx={{ '& .MuiToggleButton-root': { gap: 1, minHeight: 48 } }}><ToggleButton value="now">Sekarang</ToggleButton><ToggleButton value="schedule"><ScheduleOutlinedIcon fontSize="small" />Jadwalkan</ToggleButton></ToggleButtonGroup>
              {mode === 'schedule' && <TextField fullWidth type="datetime-local" label="Tanggal & waktu" value={runAt} disabled={busy} onChange={e => { setRunAt(e.target.value); setError(''); }} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: localScheduleValue(new Date(now + 60000)) } }} helperText={`Zona waktu perangkat: ${timeZone}.`} sx={{ mt: 2 }} />}
              {mode === 'schedule' ?
                <Box sx={{ mt: 2 }}><ScheduleLimits startISO={scheduleISO(runAt) || undefined} lateMinutes={lateMinutes} onChange={setLateMinutes} disabled={busy} /></Box> :
                <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 1.25, lineHeight: 1.6 }}>{connected ? 'Status masuk antrean setelah konfirmasi dan dilewati jika belum terkirim dalam 15 menit.' : 'WhatsApp belum tersambung. Sambungkan nomor atau pilih Jadwalkan.'}</Typography>}
            </Box>
            {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
            <Button type="submit" variant="contained" size="large" disabled={busy || (mode === 'now' && !connected)} startIcon={busy ? <CircularProgress size={18} color="inherit" /> : mode === 'now' ? <SendOutlinedIcon /> : <ScheduleOutlinedIcon />} sx={{ minHeight: 50, alignSelf: { xs: 'stretch', sm: 'flex-start' }, minWidth: { sm: 200 } }}>{busy ? 'Memproses…' : mode === 'now' ? 'Posting status' : 'Simpan jadwal'}</Button>
          </Stack>
        </Box>
        <Box sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'background.paper', borderStyle: 'solid', borderWidth: { xs: '1px 0 0', lg: '0 0 0 1px' }, borderColor: 'divider', minWidth: 0 }}>
          <StatusPreview text={content} url={url} kind={kind} onDuration={duration => setMediaError(!Number.isFinite(duration) || duration <= 0 ? 'Durasi video tidak dapat dibaca.' : duration > STATUS_VIDEO_SECONDS ? 'Video maksimal 90 detik. Potong video sebelum diunggah.' : '')} onMediaError={() => setMediaError('Media tidak dapat ditampilkan. Pilih file lain yang sesuai format.')} />
        </Box>
      </Box>
    </Paper>
    <StatusHistory now={now} items={history.data || []} loading={history.isLoading} fetching={history.isFetching} failed={history.isError} connected={connected} cancelling={cancel.isPending} onRefresh={() => { void history.refetch(); }} onCancel={item => { void cancelStatus(item); }} />
  </Box>;
}
