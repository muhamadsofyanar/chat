// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import WorkspaceIllustration from "../common/WorkspaceIllustration";
import { useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Collapse, MenuItem, Paper, Skeleton, Stack, TextField, Typography } from '@mui/material';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import NotesOutlinedIcon from '@mui/icons-material/NotesOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import CloseIcon from '@mui/icons-material/Close';
import type { ScheduledStatus } from '../../types';
import WhatsAppText from '../inbox/WhatsAppText';
import { formatStatusDate } from './statusForm';

type Props = { now: number; items: ScheduledStatus[]; loading: boolean; fetching: boolean; failed: boolean; connected: boolean; cancelling: boolean; onRefresh: () => void; onCancel: (item: ScheduledStatus) => void };
const labels: Record<string, string> = { expired: 'Kedaluwarsa', scheduled: 'Terjadwal', running: 'Sedang dikirim', done: 'Diterima WhatsApp', failed: 'Gagal', cancelled: 'Dibatalkan', interrupted: 'Perlu diperiksa' };
const colors = { expired: 'warning', scheduled: 'warning', running: 'info', done: 'success', failed: 'error', cancelled: 'default', interrupted: 'warning' } as const;
const filters = [{ value: 'all', label: 'Semua status' }, { value: 'queue', label: 'Antrean' }, { value: 'done', label: 'Diterima WhatsApp' }, { value: 'attention', label: 'Perlu perhatian' }, { value: 'expired', label: 'Kedaluwarsa' }, { value: 'cancelled', label: 'Dibatalkan' }];
function matches(status: string, filter: string) { return filter === 'all' || (filter === 'queue' ? ['scheduled', 'running'].includes(status) : filter === 'attention' ? ['failed', 'interrupted', 'expired'].includes(status) : status === filter); }

function HistoryRow({ item, now, connected, cancelling, onCancel }: { item: ScheduledStatus } & Pick<Props, 'now' | 'connected' | 'cancelling' | 'onCancel'>) {
  const [expanded, setExpanded] = useState(false);
  const due = item.status === 'scheduled' && new Date(item.run_at).getTime() <= now;
  const longText = item.text.length > 150 || item.text.split('\n').length > 3;
  const label = due ? (connected ? 'Menunggu giliran' : 'Menunggu WhatsApp') : labels[item.status] || item.status;
  const media = item.media_type === 'image' ? 'Foto' : item.media_type === 'video' ? 'Video' : 'Teks';
  return <Box component="article" aria-label={`Status ${item.id}`} sx={{ px: { xs: 2, sm: 3 }, py: 2, borderTop: '1px solid', borderColor: 'divider' }}>
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
      <Box sx={{ width: 36, height: 36, borderRadius: '6px', bgcolor: 'action.hover', color: 'text.secondary', display: { xs: 'none', sm: 'grid' }, placeItems: 'center', flexShrink: 0 }}>{item.media_type === 'video' ? <VideocamOutlinedIcon fontSize="small" /> : item.media_type === 'image' ? <ImageOutlinedIcon fontSize="small" /> : <NotesOutlinedIcon fontSize="small" />}</Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, alignItems: 'center', mb: 1 }}><Chip size="small" variant="outlined" color={colors[item.status as keyof typeof colors] || 'default'} label={label} /><Typography variant="caption" color="text.secondary">{media}{item.media_type && item.text ? ' dengan caption' : ''}</Typography></Stack>
        <Box sx={{ fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', ...(longText && !expanded ? { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : {}) }}>
          <WhatsAppText text={item.text || `${media} tanpa caption`} />
        </Box>
        {longText && <Button size="small" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} sx={{ px: 0, mt: .5 }}>{expanded ? 'Ringkas isi' : 'Lihat isi lengkap'}</Button>}
        <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'text.secondary' }}>{item.status === 'done' ? `Diterima WhatsApp ${formatStatusDate(item.updated_at || item.run_at)}` : `Jadwal ${formatStatusDate(item.run_at)}`}</Typography>
        <Collapse mountOnEnter unmountOnExit in={['failed', 'interrupted'].includes(item.status)}><Alert severity={item.status === 'interrupted' ? 'warning' : 'error'} sx={{ mt: 1.5 }}>{item.error || (item.status === 'interrupted' ? 'Periksa Status di WhatsApp sebelum membuat kiriman ulang.' : 'Pengiriman belum berhasil.')}</Alert></Collapse>
        {item.status === 'interrupted' && <Typography variant="caption" component="p" sx={{mt: 1}}>
          Periksa WhatsApp di HP → Pembaruan → Status saya. Aplikasi tidak mengirim ulang otomatis.
        </Typography>}
        {item.status === 'scheduled' && item.start_by &&
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5 }}>
            {due && !connected ? 'Menunggu WhatsApp hingga ' : 'Kirim sebelum '}{formatStatusDate(item.start_by)}
          </Typography>}
        {item.status === 'expired' && <Typography variant="body2" color="text.secondary" sx={{ mt: .75 }}>
          {item.error || 'Batas waktu terlewat. Status tidak dikirim.'}
        </Typography>}
      </Box>
      {item.status === 'scheduled' && <Button size="small" variant="outlined" color="inherit" aria-label={`Batalkan status ${item.id}`} disabled={cancelling} onClick={() => onCancel(item)} startIcon={cancelling ? <CircularProgress size={14} /> : <CloseIcon fontSize="small" />} sx={{ flexShrink: 0, minWidth: 0, px: { xs: 1, sm: 1.5 } }}>Batalkan</Button>}
    </Stack>
  </Box>;
}

export default function StatusHistory(props: Props) {
  const [filter, setFilter] = useState('all');
  const visible = props.items.filter(item => matches(item.status, filter));
  return <Paper component="section" aria-label="Jadwal dan riwayat status" variant="outlined" sx={{ overflow: 'hidden' }}>
    <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ p: { xs: 2, sm: 3 }, gap: 2, justifyContent: 'space-between', alignItems: { sm: 'center' } }}>
      <Box><Typography component="h2" sx={{ fontSize: 17, fontWeight: 600 }}>Jadwal & riwayat</Typography><Typography variant="body2" color="text.secondary">{props.items.length >= 100 ? '100 status terbaru, diperbarui otomatis.' : 'Pantau antrean dan hasil pengiriman di sini.'}</Typography></Box>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <TextField select size="small" label="Tampilkan" value={filter} onChange={e => setFilter(e.target.value)} sx={{ minWidth: 180, flex: { xs: 1, sm: 'none' } }}>
          {filters.map(option => <MenuItem key={option.value} value={option.value}>{option.label} ({props.items.filter(s => matches(s.status, option.value)).length})</MenuItem>)}
        </TextField>
        <Button variant="outlined" aria-label="Perbarui riwayat" disabled={props.fetching} onClick={props.onRefresh} sx={{ minWidth: 46, px: 1 }}><RefreshIcon fontSize="small" /></Button>
      </Stack>
    </Stack>
    {props.failed ? <Alert severity="error" sx={{ mx: 2, mb: 2 }}>Riwayat belum dapat dimuat. Tekan Perbarui riwayat untuk mencoba lagi.</Alert>
      : props.loading ? <Stack spacing={1} sx={{ p: 3 }}><Skeleton height={64} /><Skeleton height={64} /></Stack>
      : visible.length ? visible.map(item => <HistoryRow key={item.id} item={item} {...props} />)
      : <Stack sx={{ py: 5, px: 3, alignItems: 'center', textAlign: 'center', gap: 1, borderTop: '1px solid', borderColor: 'divider' }}><WorkspaceIllustration kind={props.items.length ? 'search' : 'knowledge'} size={168} /><Typography sx={{ fontWeight: 600 }}>{props.items.length ? 'Belum ada status pada filter ini' : 'Belum ada status'}</Typography><Typography variant="body2" color="text.secondary">{props.items.length ? 'Pilih filter lain untuk melihat status Anda.' : 'Status yang dibuat akan tampil di sini bersama jadwal dan hasil pengirimannya.'}</Typography></Stack>}
  </Paper>;
}
