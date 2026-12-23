// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useId, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, InputAdornment,
  Stack, TextField, Typography, useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import SearchIcon from '@mui/icons-material/SearchRounded';
import api from '../../services/api';
import { swalConfirm, swalToast } from '../../services/swal';
import { useBroadcastDetail } from '../../hooks';
import type { BroadcastDetailData } from '../../types';
import BlastDialogHeader from './BlastDialogHeader';
import { blastDialogPaper } from './presentation';
import BroadcastProgress from './BroadcastProgress';
import BroadcastStatus from './BroadcastStatus';
import BroadcastQuarantineSummary from './BroadcastQuarantineSummary';
import { broadcastProgress, recipientColors, recipientLabel } from './delivery';
import { protectionReason } from './protection';
import { useResumeBlast } from './useResumeBlast';

function RecipientResults({ detail }: { detail: BroadcastDetailData }) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const { broadcast, recipients, rotation } = detail;
  const q = search.trim().toLowerCase();
  const number = q.replace(/[+\s()-]/g, '');
  const shown = recipients.filter(r => (filter === 'all' || r.status === filter) &&
    (!q || (number && r.number.includes(number)) || r.name?.toLowerCase().includes(q) || r.message_id?.toLowerCase().includes(q)));
  const filters = [
    { key: 'all', label: 'Semua ' + recipients.length },
    { key: 'sent', label: 'Terkirim ' + broadcast.sent },
    { key: 'failed', label: 'Gagal ' + broadcast.failed },
    { key: 'skipped', label: 'Dilewati ' + broadcast.skipped },
    { key: 'pending', label: 'Menunggu ' + recipients.filter(r => r.status === 'pending').length },
    ...(filter === 'sending' || recipients.some(r => r.status === 'sending') ? [{ key: 'sending', label: 'Sedang dikirim' }] : []),
    ...(filter === 'uncertain' || broadcast.uncertain ? [{ key: 'uncertain', label: 'Belum pasti ' + (broadcast.uncertain ?? 0) }] : []),
  ];
  return <Stack component="section" aria-label="Daftar Penerima" sx={{ minWidth: 0, gap: 1.5 }}>
    <Typography component="h3" sx={{ fontSize: 17, fontWeight: 500 }}>Daftar Penerima</Typography>
    <TextField size="small" fullWidth placeholder="Cari nama, nomor, atau ID pesan…" value={search}
      slotProps={{ htmlInput: { 'aria-label': 'Cari penerima' }, input: { startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> } }}
      sx={{ '& .MuiOutlinedInput-root': { borderRadius: '28px', bgcolor: 'var(--color-surface-muted)', minHeight: 44 } }}
      onChange={e => setSearch(e.target.value)} />
    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: .75 }}>
      {filters.map(f => <Chip key={f.key} label={f.label} size="small" aria-pressed={filter === f.key}
        onClick={() => setFilter(f.key)} color={filter === f.key ? 'primary' : 'default'}
        sx={{ height: 31 }} variant={filter === f.key ? 'filled' : 'outlined'} />)}
    </Stack>
    <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, minWidth: 0, maxHeight: 'min(45svh, 450px)', overflowY: 'auto',
      '& li': { borderBottom: '1px solid', borderColor: 'divider' } }}>
      {shown.map(r => {
        const cs = rotation?.agents?.find(a => a.id === r.agent_id);
        const address = (r.number.includes('@') ? '' : '+') + r.number;
        return <Stack component="li" direction="row" key={r.id} sx={{ alignItems: 'flex-start', justifyContent: 'space-between',
          py: 1.5, gap: 1, pr: .25, overflowWrap: 'anywhere', flexWrap: 'wrap' }}>
          <Box sx={{ flex: '1 1 115px', minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 500 }}>{r.name || address}</Typography>
            {r.name && <Typography variant="caption" color="text.secondary">{address}</Typography>}
            {rotation?.enabled && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              Pengirim · {cs?.name || (r.agent_id ? '#' + r.agent_id : '—')}
            </Typography>}
          </Box>
          <Box sx={{ textAlign: 'right', flex: '1 1 128px', minWidth: 0 }}>
            <Chip size="small" variant="outlined" label={recipientLabel(r)} color={recipientColors[r.status] ?? 'default'} />
            {r.message_id && <Typography variant="caption" component="div" color="text.secondary">{r.message_id}</Typography>}
            {r.error && <Typography variant="caption" color={r.status === 'failed' ? 'error' : 'warning.main'} sx={{ display: 'block' }}>{r.error}</Typography>}
          </Box>
        </Stack>;
      })}
    </Box>
    {!shown.length && <Typography variant="body2" color="text.secondary" align="center" sx={{ py: 1 }}>
      {recipients.length ? 'Tidak ada penerima yang cocok.' : 'Belum ada data penerima.'}
    </Typography>}
    <Typography variant="caption" color="text.secondary" role="status">Menampilkan {shown.length} dari {recipients.length} penerima</Typography>
  </Stack>;
}

function Results({ detail, agentId }: { detail: BroadcastDetailData; agentId: number }) {
  const [resultPreset, setResultPreset] = useState('');
  const [presetSaving, setPresetSaving] = useState(false);
  const saveResultPreset = async () => {
    if (!detail || presetSaving || detail.broadcast.status !== 'done') return;
    const groups = [...new Set(detail.recipients.filter(r => r.status === 'sent' && r.number.endsWith('@g.us')).map(r => r.number))];
    const name = resultPreset.trim();
    if (!name || !groups.length || groups.length > 200) return;
    setPresetSaving(true);
    try {
      const path = `/agents/${agentId}/group-presets`;
      const {data} = await api.get(path);
      if (data.data.some((p: {name: string}) => p.name.toLowerCase() === name.toLowerCase()) && !await swalConfirm('Timpa preset?', 'Daftar grup preset ini akan diganti dengan hasil terkirim.')) return;
      await api.put(path, {name, groups});
      swalToast(`Preset disimpan (${groups.length} grup).`);
      setResultPreset('');
    } catch { swalToast('Preset gagal disimpan.', 'error'); } finally { setPresetSaving(false); }
  };
  const b = detail.broadcast;
  const pause = protectionReason(b.pause_reason);
  return <>
    <Box sx={{ p: 2, mb: 2, bgcolor: 'var(--color-surface-muted)', borderRadius: '18px' }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
        <Typography sx={{ fontWeight: 500 }}>Progres pengiriman</Typography>
        <BroadcastStatus status={b.status} />
      </Stack>
      <BroadcastProgress broadcast={b} />
      {!!b.uncertain && <Alert severity="warning" sx={{ mt: 1 }}>Pengiriman yang belum terkonfirmasi tidak akan diulang saat Blast dilanjutkan. Periksa chat penerima terlebih dahulu.</Alert>}
    </Box>
    <BroadcastQuarantineSummary rotation={detail.rotation} />
    {detail.broadcast.target_type === 'group' && detail.broadcast.status === 'done' && detail.broadcast.sent > 0 && (
      <Stack spacing={1} sx={{ my: 1.5 }}>
        <Typography variant="subtitle2">Simpan grup terkirim sebagai preset</Typography>
        <Typography variant="caption">Hanya grup berstatus terkirim. Izin dan persetujuan tetap harus diperiksa untuk pesan berikutnya.</Typography>
        <Stack direction={{xs:'column', sm:'row'}} spacing={1}>
          <TextField size="small" label="Nama preset baru atau lama" value={resultPreset} onChange={e => setResultPreset(e.target.value)} fullWidth />
          <Button variant="outlined" disabled={presetSaving || !resultPreset.trim() || detail.broadcast.sent > 200} onClick={() => void saveResultPreset()}>Simpan ({detail.broadcast.sent})</Button>
        </Stack>
      </Stack>
    )}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(260px, 0.8fr) minmax(0, 1.2fr)' }, gap: 3, alignItems: 'start', mt: 2 }}>
      <Stack sx={{ gap: 1.5, minWidth: 0, overflowWrap: 'anywhere' }}>
        <Typography component="h3" sx={{ fontSize: 17, fontWeight: 500 }}>Konten Blast</Typography>
        <Box sx={{ p: 2, borderRadius: '16px', border: '1px solid', borderColor: 'divider' }}>
          {b.message && <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{b.message}</Typography>}
          {b.media_type && <Chip size="small" icon={<AttachFileIcon />} label={b.file_name || b.media_type} sx={{ mt: b.message ? 1.25 : 0, maxWidth: '100%' }} />}
        </Box>
        {b.risk_level === 'high' && <Alert severity="warning" icon={false}>
          <Typography variant="body2" sx={{ fontWeight: 500 }}>Blast ini perlu perhatian</Typography>
          {b.override_reason && <Typography variant="caption">Alasan pengguna · {b.override_reason}</Typography>}
        </Alert>}
        {['wa_restricted', 'interrupted'].includes(b.status) && <Alert severity="warning" icon={false}>
          <Typography variant="body2" sx={{ fontWeight: 500, mb: .5 }}>
            {b.status === 'wa_restricted' ? 'Pengiriman dijeda oleh WhatsApp' : pause ? 'Blast dijeda oleh ChatLoop' : 'Pengiriman terhenti'}
          </Typography>
          {b.status === 'wa_restricted' ? 'Periksa status nomor di aplikasi WhatsApp sebelum mencoba kembali.'
            : pause ? <>{pause.title}. {pause.advice} Periksa Kesehatan nomor, lalu lanjutkan sisa antrean secara manual.</>
            : 'Sisa antrean tetap tersimpan. Anda dapat melanjutkan setelah ada nomor pengirim yang tersambung.'}
          {!!b.pause_code && <Typography variant="caption" sx={{ display: 'block' }}>Kode {b.pause_code}</Typography>}
        </Alert>}
      </Stack>
      <RecipientResults detail={detail} />
    </Box>
  </>;
}

export default function BroadcastDetailDialog({ agentId, id, scheduled, onClose }: {
  agentId: number; id: number | null; scheduled?: boolean; onClose: () => void;
}) {
  const titleId = useId();
  const mobile = useMediaQuery(useTheme().breakpoints.down('sm'));
  const { data: detail, isError, refetch } = useBroadcastDetail(agentId, id);
  const { resume, isPending } = useResumeBlast(agentId);
  const b = detail?.broadcast;
  return <Dialog open={!!id} onClose={onClose} aria-labelledby={titleId} fullWidth maxWidth="md" fullScreen={mobile}
    slotProps={{ paper: { sx: blastDialogPaper(mobile) } }}>
    <BlastDialogHeader titleId={titleId} title={scheduled ? 'Hasil Blast Terjadwal' : 'Detail Blast'} scheduled={scheduled}
      subtitle={b?.created_at && new Date(b.created_at).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' })}
      closeLabel="Tutup detail Blast" onClose={onClose} />
    <DialogContent dividers sx={{ p: { xs: 2, sm: 3 }, borderBottom: 0 }}>
      {isError ? <Alert severity="error" action={<Button color="inherit" onClick={() => void refetch()}>Coba lagi</Button>}>Hasil Blast belum bisa dimuat.</Alert> :
        detail ? <Results key={id} agentId={agentId} detail={detail} /> : <Box sx={{ textAlign: 'center', py: 3 }}><CircularProgress aria-label="Memuat hasil Blast" /></Box>}
    </DialogContent>
    <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.5 }}>
      <Button onClick={onClose}>Tutup</Button>
      {b && !isError && ['wa_restricted', 'interrupted'].includes(b.status) &&
        <Button variant="contained" disabled={isPending} onClick={() => void resume(b)}>Coba lanjutkan ({broadcastProgress(b).remaining})</Button>}
    </DialogActions>
  </Dialog>;
}
