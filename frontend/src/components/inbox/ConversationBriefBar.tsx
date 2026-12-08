// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useId, useState } from 'react';
import { Alert, Box, Button, ButtonBase, Chip, CircularProgress, Collapse, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import NotesOutlinedIcon from '@mui/icons-material/NotesOutlined';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import type { ConversationBrief } from '../../types';
import type { ConversationWork } from '../../conversationWork';

const stageLabels: Record<string, string> = {
  new: 'Sapaan', info: 'Tanya info', interest: 'Berminat',
  transaction: 'Pemesanan', issue: 'Kendala', done: 'Selesai',
};

function briefDate(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('id-ID', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

const panelSx = { p: 1.5, minWidth: 0, border: '1px solid', borderColor: 'divider', borderRadius: '6px', bgcolor: 'background.paper' };
const headingSx = { fontSize: 12.5, fontWeight: 700, color: 'text.primary', mb: 0.75 };

export default function ConversationBriefBar({
  brief, work, loading, refreshing, onRefresh, onReload, error,
}: {
  brief?: ConversationBrief;
  work?: ConversationWork;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onReload: () => void;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  if (loading && !brief) {
    return <Stack direction="row" spacing={1} role="status" sx={{ px: 2, py: 1.25, alignItems: 'center', borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.default' }}>
      <CircularProgress size={16} />
      <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>Menyusun ringkasan…</Typography>
    </Stack>;
  }
  if (!brief && error) {
    return <Alert severity="warning" sx={{ borderRadius: 0 }} action={<Button onClick={onReload}>Coba lagi</Button>}>
      Ringkasan belum bisa dimuat.
    </Alert>;
  }
  if (!brief) return null;

  // Work status can arrive before the refreshed brief after a resolve action.
  const resolved = work ? work.status === 'resolved' : brief.work_status === 'resolved';
  const reopened = work?.status === 'open' && brief.work_status === 'resolved';
  const state = resolved ? 'Percakapan selesai' : reopened ? 'Penanganan dibuka kembali' : brief.current_state;
  const stage = resolved ? 'done' : reopened ? 'info' : brief.stage;
  const summary = resolved ? 'Penanganan telah ditandai selesai oleh CS. Riwayat percakapan tetap tersedia.' : reopened ? 'Penanganan dibuka kembali. Ringkasan sedang diperbarui.' : brief.summary;
  const nextSteps = resolved || reopened ? [] : (brief.open_items || []);
  const facts = brief.fact_evidence || [];
  const legacyFacts = facts.length ? [] : (brief.key_facts || []);
  const stateColor = resolved ? 'primary.dark' : brief.waiting_for === 'cs' ? '#a45a13' : '#425a65';
  const pending = refreshing || brief.stale || reopened;

  return <Box sx={{ flexShrink: 0, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.default' }}>
    <Stack direction="row" spacing={1} sx={{ px: { xs: 1.5, md: 2 }, py: 0.8, alignItems: 'center' }}>
      <ButtonBase
        onClick={() => setOpen(value => !value)}
        aria-label={open ? 'Tutup ringkasan' : 'Buka ringkasan'}
        aria-expanded={open}
        aria-controls={regionId}
        sx={{ flex: 1, minWidth: 0, minHeight: 44, gap: 1.25, textAlign: 'left', justifyContent: 'flex-start', borderRadius: '6px', '&.Mui-focusVisible': { outline: '2px solid #13874d', outlineOffset: 3 } }}
      >
        <Box sx={{ width: 34, height: 34, flexShrink: 0, display: 'grid', placeItems: 'center', bgcolor: 'action.selected', color: 'primary.dark', borderRadius: '6px' }}>
          <NotesOutlinedIcon sx={{ fontSize: 20 }} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography noWrap sx={{ fontSize: 13.5, fontWeight: 600, color: 'text.primary' }} title={brief.intent}>
            {brief.intent || 'Ringkasan percakapan'}
          </Typography>
          <Typography noWrap sx={{ fontSize: 12, color: stateColor, mt: 0.2 }}>
            {pending ? 'Memperbarui ringkasan…' : [state, nextSteps[0]].filter(Boolean).join(' · ') || 'Ringkasan percakapan'}
          </Typography>
        </Box>
      </ButtonBase>
      <Chip label={stageLabels[stage] || 'Ringkasan'} size="small" variant="outlined" sx={{ height: 26, borderRadius: '5px !important', bgcolor: resolved ? 'action.selected' : 'background.paper', borderColor: resolved ? 'divider' : 'divider', color: resolved ? 'primary.dark' : 'text.secondary', fontWeight: 600, fontSize: 11.5 }} />
      <IconButton
        onClick={() => setOpen(value => !value)}
        aria-label={open ? 'Ciutkan detail ringkasan' : 'Lihat detail ringkasan'}
        aria-expanded={open}
        aria-controls={regionId}
        sx={{ width: 36, height: 36, borderRadius: '6px', color: 'text.secondary' }}
      >
        {open ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
      </IconButton>
    </Stack>
    <Collapse in={open}>
      <Box id={regionId} role="region" aria-label="Ringkasan percakapan" sx={{ px: { xs: 1.5, md: 2 }, pb: 1.5, maxHeight: 'min(42vh, 380px)', overflowY: 'auto', overscrollBehavior: 'contain' }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1.4fr) minmax(0, 1fr)' }, gap: 1.25 }}>
          <Box sx={panelSx}>
            <Typography component="h3" sx={headingSx}>Ringkasan</Typography>
            <Typography sx={{ fontSize: 13, lineHeight: 1.65, color: 'text.secondary', overflowWrap: 'anywhere' }}>{summary || 'Belum cukup informasi untuk merangkum kebutuhan pelanggan.'}</Typography>
          </Box>
          <Box sx={panelSx}>
            <Typography component="h3" sx={headingSx}>Langkah berikutnya</Typography>
            {nextSteps.length ? <Box component="ul" sx={{ m: 0, pl: 2, color: 'text.secondary', '& li + li': { mt: 0.75 } }}>
              {nextSteps.map((item, i) => <Typography component="li" key={i} sx={{ fontSize: 13, lineHeight: 1.6, overflowWrap: 'anywhere' }}>{item}</Typography>)}
            </Box> : <Typography sx={{ fontSize: 13, lineHeight: 1.65, color: 'text.secondary' }}>
              {resolved ? 'Tidak ada penanganan terbuka. Gunakan Buka kembali jika perlu dilanjutkan.' : 'Belum ada tindak lanjut yang teridentifikasi dari pesan terakhir.'}
            </Typography>}
          </Box>
        </Box>
        {!resolved && !!brief.risk_flags?.length && <Typography sx={{ my: 1.25, fontSize: 12.5, lineHeight: 1.6, color: 'warning.main', overflowWrap: 'anywhere' }}>
          <strong>Perlu perhatian:</strong> {brief.risk_flags.join(' · ')}
        </Typography>}
        {!!(facts.length || legacyFacts.length) && <Box sx={{ ...panelSx, mt: 1.25 }}>
          <Typography component="h3" sx={headingSx}>Informasi penting</Typography>
          <Typography sx={{ fontSize: 11.5, color: 'text.secondary', mb: 1 }}>Cuplikan pesan terbaru beserta sumbernya.</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 1.25 }}>
            {facts.map((fact, i) => <Box key={`${fact.message_id}-${i}`} sx={{ pl: 1.25, borderLeft: '2px solid #d7e7dd', minWidth: 0 }}>
              <Typography sx={{ fontSize: 11.5, color: 'text.secondary', mb: 0.4 }}>
                {fact.role === 'customer' ? 'Pelanggan' : 'CS'}{briefDate(fact.created_at) ? ` · ${briefDate(fact.created_at)}` : ''}
              </Typography>
              <Typography sx={{ fontSize: 12.5, lineHeight: 1.6, color: 'text.secondary', overflowWrap: 'anywhere' }}>{fact.text}</Typography>
            </Box>)}
            {legacyFacts.map((fact, i) => <Typography key={i} sx={{ fontSize: 12.5, color: 'text.secondary', overflowWrap: 'anywhere' }}>{fact}</Typography>)}
          </Box>
        </Box>}
        {!!brief.limitations?.length && <Typography sx={{ mt: 1.25, fontSize: 12, lineHeight: 1.5, color: 'text.secondary' }}>{brief.limitations.join(' ')}</Typography>}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 1.25, alignItems: { sm: 'center' }, justifyContent: 'space-between' }}>
          <Typography sx={{ fontSize: 11.5, lineHeight: 1.5, color: 'text.secondary' }}>
            {brief.enhancement === 'ai' ? 'Dibantu AI' : 'Ringkasan otomatis'} · {brief.message_count} pesan terbaru
            {briefDate(brief.updated_at) && <Box component="span" sx={{ display: 'block' }}>Diperbarui {briefDate(brief.updated_at)}</Box>}
          </Typography>
          {!resolved && <Tooltip title="Menyusun ringkasan dengan layanan AI yang diatur. Menggunakan saldo AI.">
            <span><Button size="small" variant="outlined" onClick={onRefresh} disabled={refreshing} startIcon={refreshing ? <CircularProgress size={15} /> : <AutoAwesomeOutlinedIcon />} sx={{ minHeight: 38, borderRadius: '6px', whiteSpace: 'nowrap' }}>
              {refreshing ? 'Menyusun…' : 'Perjelas dengan AI'}
            </Button><Typography component="span" sx={{ display: 'block', mt: 0.5, fontSize: 11, color: 'text.secondary' }}>Opsional · memakai saldo AI</Typography></span>
          </Tooltip>}
        </Stack>
        {(brief.enhancement_note || error) && <Typography sx={{ mt: 1, fontSize: 12, lineHeight: 1.5, color: 'text.secondary' }}>{brief.enhancement_note || 'Pembaruan belum berhasil. Ringkasan terakhir tetap ditampilkan.'}</Typography>}
      </Box>
    </Collapse>
  </Box>;
}
