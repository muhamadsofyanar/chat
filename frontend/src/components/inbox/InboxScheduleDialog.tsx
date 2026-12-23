// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useRef, useState } from 'react';
import { Alert, Box, Button, Divider, LinearProgress, MenuItem, Stack, TextField, Typography } from '@mui/material';
import AttachFileIcon from '@mui/icons-material/AttachFileRounded';
import PlaceIcon from '@mui/icons-material/LocationOnOutlined';
import { useLocationFields } from './useLocationFields';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesomeOutlined';
import ScheduleIcon from '@mui/icons-material/ScheduleRounded';
import { inboxSendHeaders } from '../../hooks';
import { swalToast } from '../../services/swal';
import InboxDialog from './InboxDialog';
import { useInboxCommand, useInboxInfo } from './useInboxTools';
import { inboxPrivacyError } from './useInboxPeer';
import { frequencies, localDay, localInput, nextDate, type Frequency } from './inboxRecurrence';

type Job = {
  media_type?: string; file_name?: string;
  recurrence?: Frequency; timezone?: string; repeat_until?: string; sent_count?: number; last_sent_at?: string;
  id: number; body: string; due_at: string; kind: string; status: string; reason?: string;
};
function jobTime(value: string, timeZone?: string) {
  const date = new Date(value);
  const format = { dateStyle: 'medium', timeStyle: 'short' } as const;
  try { return date.toLocaleString('id-ID', { ...format, timeZone }); }
  catch { return date.toLocaleString('id-ID', format); }
}

type RecordRow = { job: Job; can_edit: boolean };
const states: Record<string, string> = { scheduled: 'Terjadwal', paused: 'Dijeda', sending: 'Mengirim…', sent: 'Terkirim',
  cancelled: 'Dibatalkan', expired: 'Kedaluwarsa', uncertain: 'Belum terkonfirmasi', failed: 'Gagal' };

export default function InboxScheduleDialog({ agentId, sender, name, initial, close, onScheduled, canSchedule, allowAI }: {
  agentId: number; sender: string; name: string; initial: string; close: () => void;
  onScheduled: (text: string) => void; canSchedule: boolean; allowAI: boolean;
}) {
  const list = useInboxInfo<RecordRow[]>(agentId, 'scheduled', { sender }, true, 15_000);
  const command = useInboxCommand<Job>(agentId, 'scheduled');
  const draft = useInboxCommand<{ draft: string; context_token: string }>(agentId, 'draft');
  const [review, setReview] = useState('');
  const [message, setMessage] = useState(initial);
  const [date, setDate] = useState(() => localInput(new Date(Date.now() + 3600_000)));
  const [repeat, setRepeat] = useState<Frequency>('once');
  const [end, setEnd] = useState('');
  const minimumEnd = nextDate(date, repeat);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [notice, setNotice] = useState('');
  const [cancelID, setCancelID] = useState(0);
  const [tab, setTab] = useState<'new' | 'jobs'>(canSchedule ? 'new' : 'jobs');
  const request = useRef({ key: '', id: '' });
  const busy = command.isPending || draft.isPending;
  const [file, setFile] = useState<File>();
  const [pin, setPin] = useState(false);
  const { location, fields, finding } = useLocationFields(busy);
  const audio = file && (file.type.startsWith('audio/') || /\.(mp3|m4a|ogg|opus|aac|amr)$/i.test(file.name));
  const ready = pin ? !!location && !finding : !!file || !!message.trim();
  const attach = (value?: File) => {
    setNotice('');
    if (value && (!value.size || value.size > 64 * 1024 * 1024)) {
      setNotice('Pilih file berisi data, maksimal 64 MB.'); return;
    }
    request.current.key = '';
    setFile(value);
  };
  const create = () => {
    if (!ready || busy || !canSchedule) return;
    const due = new Date(date);
    if (!date || !(due.getTime() > Date.now())) { setNotice('Pilih waktu setelah sekarang.'); return; }
    if (localInput(due) !== date.slice(0, 16)) { setNotice('Waktu ini tidak tersedia di zona waktu Anda.'); return; }
    if (repeat !== 'once' && (!minimumEnd || !end || end < minimumEnd)) {
      setNotice('Pilih tanggal akhir mulai ' + localDay(minimumEnd) + '.'); return;
    }
    const body = { sender, action: 'create', context_token: review, body: pin || audio ? '' : message.trim(),
      location: pin ? location : undefined, due_at: due.toISOString(),
      ...(repeat === 'once' ? {} : { recurrence: repeat, timezone, repeat_until: end }) };
    const key = JSON.stringify(body);
    if (request.current.key !== key) request.current = { key, id: inboxSendHeaders(body)['Idempotency-Key'] };
    const payload = { ...body, request_id: request.current.id };
    const form = file ? new FormData() : null;
    if (form && file) {
      form.append('job', JSON.stringify(payload));
      form.append('file', file);
    }
    command.mutate(form || payload, { onSuccess: () => {
      if (!pin && !audio) onScheduled(message);
      close();
      swalToast('Pesan dijadwalkan');
    } });
  };
  const jobs = Array.isArray(list.data) ? list.data : [];
  const active = jobs.filter(row => ['scheduled', 'paused', 'sending'].includes(row.job.status));
  const update = (id: number, action: string) => command.mutate({ sender, id, action }, { onSuccess: () => setCancelID(0) });
  return <InboxDialog title="Kirim nanti" subtitle={name} icon={<ScheduleIcon />} busy={busy} onClose={close}
    actions={<><Button onClick={close} disabled={busy}>{tab === 'jobs' ? 'Selesai' : 'Batal'}</Button>
      {tab === 'new' && <Button variant="contained" disabled={busy || !canSchedule || !ready || !date} onClick={create}>{command.isPending ? 'Menyimpan…' : 'Jadwalkan'}</Button>}</>}>
    <Stack spacing={2}>
      <Stack direction="row" spacing={1}>
        {(['new', 'jobs'] as const).map(key => <Button key={key} size="small" disabled={busy || (key === 'new' && !canSchedule)}
          aria-pressed={tab === key} variant={tab === key ? 'contained' : 'text'} sx={{ borderRadius: 6 }}
          onClick={() => { command.reset(); setNotice(''); setTab(key); }}>
          {key === 'new' ? 'Pesan baru' : 'Jadwal' + (active.length ? ' (' + active.length + ')' : '')}</Button>)}
      </Stack>
      {command.isError && <Alert severity="error">{inboxPrivacyError(command.error, 'Belum terkonfirmasi. Periksa daftar jadwal.')}</Alert>}
      {notice && <Alert severity="warning">{notice}</Alert>}
      {tab === 'new' ? <>
        {!review && <Stack direction="row" sx={{ alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          {file ? <>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" noWrap title={file.name}>{file.name}</Typography>
              <Typography variant="caption" color="text.secondary">{Math.ceil(file.size / 1024).toLocaleString('id-ID')} KB</Typography>
            </Box>
            <Button disabled={busy} onClick={() => attach()}>Hapus lampiran</Button>
          </> : <>
            {!pin && <Button component="label" disabled={busy} startIcon={<AttachFileIcon />}>Lampiran
              <input hidden type="file" disabled={busy} onChange={event => {
                const selected = event.target.files?.[0];
                if (selected) attach(selected);
                event.target.value = '';
              }} />
            </Button>}
            <Button startIcon={<PlaceIcon />} disabled={busy || finding} aria-pressed={pin}
              onClick={() => { setPin(!pin); setNotice(''); }}>{pin ? 'Hapus lokasi' : 'Lokasi'}</Button>
          </>}
        </Stack>}
        {pin && <>{fields}<Typography variant="caption" color="text.secondary">Titik ini tetap sama di setiap pengiriman.</Typography></>}
        {audio && <Typography variant="caption" color="text.secondary">Audio dikirim tanpa keterangan. Maksimal 16 MB.</Typography>}
        {(audio || pin) && !!message.trim() && <Alert severity="info">Teks draf tetap di chat dan tidak ikut dikirim.</Alert>}
        {!pin && !audio && <TextField autoFocus multiline minRows={3} maxRows={7} label={file ? 'Keterangan (opsional)' : 'Pesan'} value={message}
          onChange={e => { setMessage(e.target.value); if (!e.target.value) setReview(''); }} disabled={busy} slotProps={{ htmlInput: { maxLength: 4096 } }} />}
        {allowAI && !file && !pin && repeat === 'once' && (!message.trim() || review) && <Stack spacing={.5}>
          <Button size="small" disabled={busy} startIcon={<AutoAwesomeIcon />} sx={{ alignSelf: 'flex-start' }}
            onClick={() => {
              command.reset();
              draft.mutate({ sender }, { onSuccess: result => { setMessage(result.draft); setReview(result.context_token); } });
            }}>{draft.isPending ? 'Menyiapkan draf…' : review ? 'Buat ulang draf' : 'Buat draf AI'}</Button>
          {draft.isError && <Alert severity="warning">{inboxPrivacyError(draft.error, 'AI belum dapat menyusun draf.')}</Alert>}
          {review && <Typography variant="caption" color="text.secondary">Periksa draf sebelum dijadwalkan. Perubahan chat atau informasi bisnis membatalkan draf.</Typography>}
        </Stack>}
        <TextField label="Tanggal dan waktu" type="datetime-local" value={date} onChange={e => {
          const value = e.target.value;
          if (repeat !== 'once' && value && (end === minimumEnd || end < nextDate(value, repeat))) setEnd(nextDate(value, repeat));
          setNotice('');
          setDate(value);
        }}
          disabled={busy} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: localInput(new Date()) } }}
          helperText={'Zona waktu · ' + timezone} />
        {!review && <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <TextField select fullWidth label="Ulangi" value={repeat} disabled={busy} onChange={event => {
            const value = event.target.value as Frequency;
            setRepeat(value);
            setEnd(nextDate(date, value));
            setNotice('');
          }}>
            {Object.entries(frequencies).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          {repeat !== 'once' && <TextField fullWidth label="Berakhir pada" type="date" value={end} required disabled={busy}
            onChange={event => { setEnd(event.target.value); setNotice(''); }}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: minimumEnd } }} />}
        </Stack>}
        <Typography variant="body2" color="text.secondary">
          {repeat === 'once' ? 'Pesan dibatalkan jika terlambat lebih dari 15 menit.' :
            <>{minimumEnd && 'Pengiriman kedua ' + localDay(minimumEnd) + '. '}Jadwal yang terlambat lebih dari 15 menit dilewati.
              {repeat === 'monthly' && Number(date.slice(8, 10)) > 28 && ' Jika tanggalnya tidak ada, pesan dikirim pada hari terakhir bulan itu.'}</>}
        </Typography>
      </> : list.isLoading ? <LinearProgress /> : list.isError ? <Alert severity="warning" action={<Button onClick={() => void list.refetch()}>Coba lagi</Button>}>Jadwal belum tersedia.</Alert> :
        !jobs.length ? <Typography variant="body2" color="text.secondary">Belum ada pesan terjadwal.</Typography> :
        <Stack spacing={1.5} divider={<Divider />}>{jobs.map(({ job, can_edit }) => <Box key={job.id}>
          <Typography variant="subtitle2">{jobTime(job.due_at, job.timezone)} · {states[job.status] || job.status}</Typography>
          {job.recurrence && job.repeat_until && <Stack>
            <Typography variant="caption" color="primary">{frequencies[job.recurrence]} sampai {localDay(job.repeat_until)} · {job.timezone}</Typography>
            {!!job.sent_count && <Typography variant="caption" color="text.secondary">{job.sent_count} kali terkirim
              {job.last_sent_at && ' · Terakhir ' + jobTime(job.last_sent_at, job.timezone)}</Typography>}
          </Stack>}
          {job.file_name && <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{job.file_name}</Typography>}
          {job.kind !== 'manual' && <Typography variant="caption">Balasan panggilan</Typography>}
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', my: .5 }}>{job.body}</Typography>
          {cancelID === job.id && job.recurrence && <Typography variant="body2">Batalkan semua pengiriman berikutnya?</Typography>}
          {job.reason && <Typography variant="caption" color="text.secondary">{job.reason}</Typography>}
          {can_edit && ['scheduled', 'paused'].includes(job.status) && <Stack direction="row" spacing={1}>
            {cancelID === job.id ? <><Button size="small" disabled={busy} onClick={() => setCancelID(0)}>Kembali</Button>
              <Button size="small" color="error" disabled={busy} onClick={() => update(job.id, 'cancel')}>Ya, batalkan</Button></> : <>
              <Button size="small" disabled={busy} onClick={() => update(job.id, job.status === 'paused' ? 'resume' : 'pause')}>{job.status === 'paused' ? 'Lanjutkan' : 'Jeda'}</Button>
              <Button size="small" color="error" disabled={busy} onClick={() => setCancelID(job.id)}>Batalkan jadwal</Button></>}
          </Stack>}
        </Box>)}</Stack>}
    </Stack>
  </InboxDialog>;
}
