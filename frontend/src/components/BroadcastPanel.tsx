// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import {
  Alert, Box, Button, ButtonBase, CircularProgress, IconButton, InputAdornment, MenuItem,
  Paper, Stack, TextField, Tooltip, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import AttachFileIcon from '@mui/icons-material/AttachFileRounded';
import ClearIcon from '@mui/icons-material/CloseRounded';
import HistoryIcon from '@mui/icons-material/HistoryOutlined';
import NextIcon from '@mui/icons-material/ChevronRightRounded';
import PreviousIcon from '@mui/icons-material/ChevronLeftRounded';
import SearchIcon from '@mui/icons-material/SearchRounded';
import { useBroadcasts, useCancelBroadcast } from '../hooks';
import { useDebouncedValue } from '../useDebouncedValue';
import { swalToast, swalConfirm } from '../services/swal';
import PageHeader from './PageHeader';
import WorkspaceIllustration from './common/WorkspaceIllustration';
import BroadcastProgress from './broadcast/BroadcastProgress';
import BroadcastStatus from './broadcast/BroadcastStatus';
import { STATUS_LABEL } from './broadcast/presentation';
import BroadcastDetailDialog from './broadcast/BroadcastDetailDialog';
import CampaignComposer from './broadcast/CampaignComposer';
import { protectionReason } from './broadcast/protection';
import { useResumeBlast } from './broadcast/useResumeBlast';
import { broadcastProgress } from './broadcast/delivery';
import type { Broadcast } from '../types';

const narrow = '@container history (max-width: 740px)';
const tiny = '@container history (max-width: 440px)';
const shortTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

function HistoryRow({ broadcast: b, recent, onOpen, cancel, resume, busy }: {
  broadcast: Broadcast; recent: boolean; onOpen: (id: number) => void; busy: boolean;
  cancel: (b: Broadcast) => void; resume: (b: Broadcast) => void;
}) {
  const paused = ['wa_restricted', 'interrupted'].includes(b.status);
  const pause = b.status === 'interrupted' ? protectionReason(b.pause_reason) : undefined;
  const cancellable = paused || ['pending', 'running', 'resuming'].includes(b.status);
  const title = b.message?.trim() || b.file_name || 'Lampiran';
  const created = new Date(b.created_at);
  const date = Number.isFinite(created.getTime()) ? shortTime.format(created) : '';
  return <Box component="li" sx={{ borderTop: '1px solid', borderColor: 'divider',
    bgcolor: recent ? 'action.selected' : undefined, '&:hover': { bgcolor: 'action.hover' } }}>
    <ButtonBase aria-haspopup="dialog" onClick={() => onOpen(b.id)} sx={{
      textAlign: 'left', display: 'grid', alignItems: 'center', width: '100%', minWidth: 0,
      gridTemplateColumns: 'minmax(0, 1fr) 152px minmax(250px, .7fr) 20px',
      gap: 2, py: 2.25, px: 2.5, '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -3 },
      [narrow]: { gridTemplateColumns: 'minmax(0, 1fr) auto', px: 2, py: 2, gap: 1.25 },
      [tiny]: { gridTemplateColumns: 'minmax(0, 1fr)', px: 1.75 },
    }}>
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" sx={{ alignItems: 'center', gap: .75 }}>
          {b.media_type && <AttachFileIcon color="action" sx={{ fontSize: 18 }} />}
          <Typography noWrap title={title} sx={{ fontSize: 15, fontWeight: 500 }}>{title}</Typography>
        </Stack>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5 }}>
          {recent && 'Baru dibuat · '}{date && date + ' · '}{b.total} penerima
        </Typography>
        {pause && <Typography variant="caption" color="warning.main" sx={{ display: 'block' }}>{pause.title}</Typography>}
      </Box>
      <Box sx={{ justifySelf: 'start', [tiny]: { gridRow: 1 } }}><BroadcastStatus status={b.status} /></Box>
      <Box sx={{ minWidth: 0, [narrow]: { gridColumn: '1 / -1' } }}>
        <BroadcastProgress broadcast={b} compact />
        <Typography variant="caption" color="text.secondary">{b.sent} terkirim · {b.failed} gagal · {b.skipped} dilewati</Typography>
      </Box>
      <NextIcon color="action" sx={{ [narrow]: { display: 'none' } }} />
    </ButtonBase>
    {cancellable && <Stack direction="row" sx={{ px: 2, pb: 1.75, gap: .75, flexWrap: 'wrap', justifyContent: 'flex-end',
      '& button': { minHeight: 38 }, [tiny]: { px: 1.5, '& button': { fontSize: 13, px: 1.25 } } }}>
      <Button size="small" color="error" disabled={busy} onClick={() => cancel(b)}>Batalkan</Button>
      {paused && <Button size="small" variant="outlined" disabled={busy} onClick={() => resume(b)}>
        Coba lanjutkan ({broadcastProgress(b).remaining})
      </Button>}
    </Stack>}
  </Box>;
}

export default function BroadcastPanel({ agentId, seed }: { agentId: number; seed?: { value: string; n: number } | null }) {
  const [composeOpen, setComposeOpen] = useState(!!seed?.value);
  const [page, setPage] = useState(1);
  const [lastStartedId, setLastStartedId] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const q = useDebouncedValue(search.trim());
  const resetFilters = () => { setSearch(''); setStatus(''); setPage(1); };
  const { mutateAsync: cancelBroadcast, isPending: cancelling } = useCancelBroadcast(agentId);
  const { resume, isPending: resuming } = useResumeBlast(agentId);
  const { data, isPending, isError, refetch } = useBroadcasts(agentId, page, q, status);
  const loading = isPending || q !== search.trim();
  const broadcasts = data?.data || [];
  const total = data?.total ?? broadcasts.length;
  const limit = data?.limit || 10;
  const hasFilters = !!(q || status);
  const cancel = async (b: Broadcast) => {
    if (cancelling || !await swalConfirm('Batalkan Blast ini?', 'Pesan yang sudah terkirim tidak bisa ditarik.')) return;
    try {
      await cancelBroadcast(b.id);
      if (b.id === lastStartedId) setLastStartedId(null);
      swalToast('Permintaan pembatalan diterima.');
    } catch (error) {
      const reason = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      swalToast(reason || 'Blast belum bisa dibatalkan.', 'error');
    }
  };

  return <Box>
    <PageHeader title="Blast" subtitle="Kirim pesan ke banyak penerima dan pantau hasil pengiriman." dense compactMobile
      action={<Button variant="contained" startIcon={<AddIcon />} sx={{ minHeight: 42, px: { xs: 1.75, sm: 2.5 } }}
        onClick={() => setComposeOpen(true)}>Buat Blast</Button>} />
    <CampaignComposer key={agentId} agentId={agentId} seed={seed} open={composeOpen} onClose={() => setComposeOpen(false)}
      onStarted={id => { setComposeOpen(false); resetFilters(); setLastStartedId(id); }} />
    <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1.5, mb: 2.25, alignItems: { sm: 'center' } }}>
      <TextField size="small" fullWidth placeholder="Cari pesan atau nama file" value={search}
        onChange={e => { setSearch(e.target.value); setPage(1); }}
        sx={{ flex: { sm: 1 }, maxWidth: 580, '& .MuiOutlinedInput-root': {
          bgcolor: 'var(--color-surface-muted)', minHeight: 48, borderRadius: '28px', pl: 2,
          '&:not(.Mui-focused):not(:hover) fieldset': { borderColor: 'transparent' } } }}
        slotProps={{ htmlInput: { 'aria-label': 'Cari riwayat Blast', maxLength: 160 }, input: {
          startAdornment: <InputAdornment position="start"><SearchIcon sx={{ mr: .5 }} /></InputAdornment>,
          endAdornment: search && <InputAdornment position="end"><IconButton aria-label="Hapus pencarian" size="small"
            onClick={() => { setSearch(''); setPage(1); }}><ClearIcon fontSize="small" /></IconButton></InputAdornment>,
        } }} />
      <TextField select size="small" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}
        slotProps={{ select: { displayEmpty: true, inputProps: { 'aria-label': 'Status pengiriman' } } }}
        sx={{ minWidth: 195, alignSelf: 'flex-start', '& .MuiOutlinedInput-root': { borderRadius: '24px', minHeight: 44, px: .5 } }}>
        <MenuItem value="">Semua status</MenuItem>
        {Object.entries(STATUS_LABEL).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
      </TextField>
    </Stack>
    <Paper component="section" aria-label="Riwayat Blast" variant="outlined" sx={{ overflow: 'hidden', borderRadius: '20px',
      containerName: 'history', containerType: 'inline-size' }}>
      <Stack direction="row" sx={{ alignItems: 'center', minHeight: 62, gap: 1, px: 2.5, py: .75,
        [tiny]: { px: 1.75, flexWrap: 'wrap', minHeight: 56 } }}>
        <HistoryIcon color="primary" sx={{ fontSize: 21, [tiny]: { display: 'none' } }} />
        <Typography component="h2" sx={{ fontWeight: 500, fontSize: 17, [tiny]: { fontSize: 15 } }}>Riwayat Blast</Typography>
        {!loading && !isError && <Stack direction="row" sx={{ ml: 'auto', alignItems: 'center', gap: .25 }}>
          <Typography color="text.secondary" variant="caption" aria-live="polite" sx={{ mr: .75 }}>
            {total > limit && broadcasts.length > 0 ? ((page - 1) * limit + 1) + '–' + ((page - 1) * limit + broadcasts.length) + ' dari ' + total : total + ' Blast'}
          </Typography>
          {(page > 1 || total > limit) && <>
            <Tooltip title="Sebelumnya"><span><IconButton aria-label="Sebelumnya" disabled={page <= 1}
              onClick={() => setPage(p => p - 1)}><PreviousIcon /></IconButton></span></Tooltip>
            <Tooltip title="Berikutnya"><span><IconButton aria-label="Berikutnya" disabled={page * limit >= total}
              onClick={() => setPage(p => p + 1)}><NextIcon /></IconButton></span></Tooltip>
          </>}
        </Stack>}
      </Stack>
      {loading ? <Box sx={{ py: 5, textAlign: 'center' }}><CircularProgress aria-label="Memuat riwayat" size={26} /></Box> :
        isError ? <Alert severity="error" action={<Button color="inherit" onClick={() => void refetch()}>Coba lagi</Button>}>Riwayat belum bisa dimuat.</Alert> :
          !broadcasts.length ? <Box sx={{ px: 2, py: 4, textAlign: 'center', borderTop: '1px solid', borderColor: 'divider' }}>
            <WorkspaceIllustration kind="campaign" />
            <Typography sx={{ fontSize: 18, fontWeight: 500, mt: 1 }}>{hasFilters || page > 1 ? 'Tidak ada Blast yang cocok' : 'Belum ada pengiriman.'}</Typography>
            {hasFilters || page > 1 ? <Button onClick={resetFilters} sx={{ mt: 1 }}>Lihat semua Blast</Button> :
              <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Setelah Blast pertama, Anda dapat memantau hasil pengiriman di sini.</Typography>}
          </Box> : <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
            {broadcasts.map(b => <HistoryRow key={b.id} broadcast={b} recent={b.id === lastStartedId && b.status === 'pending'}
              busy={cancelling || resuming} cancel={cancel} resume={resume} onOpen={setDetailId} />)}
          </Box>}
    </Paper>
    <BroadcastDetailDialog agentId={agentId} id={detailId} onClose={() => setDetailId(null)} />
  </Box>;
}
