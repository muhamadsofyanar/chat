// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Checkbox, Chip, CircularProgress, LinearProgress, Paper, Stack, TextField, Typography } from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { useCrawlStatus, useStartCrawl, useStopTraining, useTrainCrawlPages } from '../hooks';
import type { CrawlPage } from '../types';

const trainable = (page: CrawlPage) => (page.status === 'crawled' || page.status === 'failed') && (page.can_train ?? (page.char_count >= 40 && !page.content_issue));
const unreadable = (page: CrawlPage) => (page.status === 'crawled' || page.status === 'failed') && !trainable(page);
const errorText = (error: unknown) => (error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Proses belum berhasil. Silakan coba lagi.';

export default function WebKnowledgeImporter({ agentId, onReview, onClose, footerContainer }: { agentId: number; onReview: () => void; onClose?: () => void; footerContainer?: HTMLElement | null }) {
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useCrawlStatus(agentId);
  const start = useStartCrawl(agentId), train = useTrainCrawlPages(agentId), stop = useStopTraining(agentId);
  const [url, setURL] = useState('');
  const [selection, setSelection] = useState<{ jobId: number; ids: number[] } | null>(null);
  const [failure, setFailure] = useState('');
  const [query, setQuery] = useState('');
  const job = data?.job, pages = data?.pages || [];
  const crawling = job?.status === 'pending' || job?.status === 'crawling';
  const preparing = job?.status === 'training' || job?.status === 'stopping';
  const busy = crawling || preparing || start.isPending || train.isPending;
  const eligible = pages.filter(trainable);
  const unreadableCount = pages.filter(unreadable).length;
  const retryable = eligible.filter(p => p.status === 'failed');
  const selected = (selection?.jobId === job?.id ? selection?.ids || [] : eligible.filter(p => p.recommended).map(p => p.id)).filter(id => eligible.some(p => p.id === id));
  const drafts = job?.draft_count || 0;
  const prepared = pages.filter(p => p.status === 'trained').length;
  const queued = pages.filter(p => p.status === 'queued').length;
  const skipped = pages.filter(p => p.status === 'skipped').length;
  const step = busy ? (crawling || start.isPending ? 0 : 1) : drafts > 0 || prepared > 0 ? 2 : eligible.length ? 1 : 0;
  const previous = useRef(job?.status);
  useEffect(() => {
    const wasPreparing = previous.current === 'training' || previous.current === 'stopping';
    previous.current = job?.status;
    if (wasPreparing && (job?.status === 'done' || job?.status === 'failed')) {
      void qc.invalidateQueries({ queryKey: ['agent', agentId, 'knowledge'] });
      void qc.invalidateQueries({ queryKey: ['agent', agentId, 'knowledge-usage'] });
    }
  }, [agentId, job?.status, qc]);
  const choose = (ids: number[]) => job && setSelection({ jobId: job.id, ids });
  const begin = async (sourceURL = url.trim()) => {
    setFailure('');
    try { await start.mutateAsync(sourceURL); setURL(sourceURL); setSelection(null); setQuery(''); }
    catch (error) { setFailure(errorText(error)); }
  };
  const prepare = async () => {
    if (!job || !selected.length) return;
    setFailure('');
    try { await train.mutateAsync({ jobId: job.id, pageIds: selected, updatePersona: false }); choose([]); }
    catch (error) { setFailure(errorText(error)); }
  };
  const stopPreparation = async () => {
    if (!job) return;
    setFailure('');
    try { await stop.mutateAsync(job.id); }
    catch (error) { setFailure(errorText(error)); }
  };

  const controls = <Stack spacing={1} sx={{ width: '100%', '& .MuiButton-root': { minHeight: 44 } }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1.5, justifyContent: 'flex-end' }}>
        {onClose && <Button onClick={onClose}>Tutup</Button>}
        {!busy && !!selected.length && <Button variant={drafts ? 'outlined' : 'contained'} onClick={prepare} startIcon={<AutoAwesomeIcon />}>Susun draf dari {selected.length} halaman</Button>}
        {!busy && drafts > 0 && <Button variant="contained" onClick={() => onReview()} endIcon={<ArrowForwardIcon />}>Tinjau {drafts} draf</Button>}
      </Stack>
      <Typography variant="caption">Penyusunan draf memakai saldo AI. Persona tetap sama. Harga dan status pesanan mengikuti data operasional.</Typography>
    </Stack>;

  return <><Stack spacing={2.5}>
    <Box aria-label="Tahapan pengetahuan website" sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
      {['Ambil halaman', 'Susun draf', 'Tinjau & terbitkan'].map((label, index) => <Box key={label} aria-current={index === step ? 'step' : undefined} sx={{ borderTop: '3px solid', borderColor: index <= step ? 'primary.main' : 'divider', pt: 1 }}>
        <Typography variant="caption" color={index === step ? 'primary.main' : 'text.secondary'} sx={{ fontWeight: index === step ? 700 : 500 }}>{index + 1}. {label}</Typography>
      </Box>)}
    </Box>
    <Box>
      <Typography sx={{ fontWeight: 700, mb: .5 }}>Website sebagai bahan pengetahuan</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Ambil halaman yang relevan, susun fakta dengan AI, lalu periksa hasilnya sebelum digunakan untuk menjawab.</Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <TextField fullWidth label="Alamat website" placeholder="https://websitebisnismu.com" value={url} onChange={e => setURL(e.target.value)} disabled={busy} onKeyDown={e => { if (e.key === 'Enter' && url.trim() && !busy) void begin(); }} />
        <Button variant="contained" onClick={() => void begin()} disabled={busy || !url.trim()} sx={{ flexShrink: 0 }}>Ambil halaman</Button>
      </Stack>
    </Box>
    {isLoading && <CircularProgress size={24} aria-label="Memuat proses pengetahuan" />}
    {isError && <Alert severity="error" action={<Button onClick={() => void refetch()}>Coba lagi</Button>}>Status pengambilan belum bisa dimuat.</Alert>}
    {!!failure && <Alert severity="error" onClose={() => setFailure('')}>{failure}</Alert>}
    {!!job?.error && <Alert severity="error">{job.error}</Alert>}
    {busy && <Paper variant="outlined" sx={{ p: 2 }} role="status" aria-live="polite">
      <Typography sx={{ fontWeight: 700, mb: .75 }}>{crawling || start.isPending ? 'Mengambil halaman website…' : job?.status === 'stopping' ? 'Menyelesaikan halaman yang sedang diproses…' : 'AI membaca sumber dan memeriksa fakta…'}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{crawling || start.isPending ? `${pages.length} halaman diperiksa. Website yang memuat isi secara bertahap bisa membutuhkan waktu lebih lama. Proses tetap berjalan jika Anda berpindah halaman.` : `${prepared} halaman selesai · ${queued} menunggu giliran. Hasil yang lolos pemeriksaan disimpan sebagai draf.`}</Typography>
      <LinearProgress aria-label="Proses pengetahuan berjalan" />
      {preparing && <Button onClick={stopPreparation} disabled={stop.isPending || job?.status === 'stopping'} sx={{ mt: 1 }}>Hentikan setelah halaman ini</Button>}
    </Paper>}
    {!busy && drafts > 0 && <Alert severity="success" sx={{ '& .MuiAlert-message': { width: '100%' } }}>
      <Typography sx={{ fontWeight: 700 }}>{drafts} draf siap ditinjau</Typography>
      <Typography variant="body2">Periksa jawaban dan kutipan sumbernya. AI mulai menggunakan pengetahuan setelah Anda menerbitkannya.</Typography>
    </Alert>}
    {!busy && prepared > 0 && drafts === 0 && <Alert severity="info">Halaman sudah diproses. Tidak ada draf baru yang menunggu tinjauan dari sumber ini.</Alert>}
    {!busy && unreadableCount > 0 && <Paper variant="outlined" role="status" sx={{ p: 2 }}>
      <Typography sx={{ fontWeight: 700, mb: .5 }}>{eligible.length ? `${unreadableCount} halaman belum bisa dijadikan bahan` : 'Isi website belum berhasil terbaca'}</Typography>
      <Typography variant="body2" color="text.secondary">Halaman yang kosong, terlalu pendek, atau masih loading tidak bisa disusun menjadi draf. Periksa keterangannya, lalu ambil ulang website.</Typography>
      {!!job?.root_url && <Button variant="outlined" onClick={() => void begin(job.root_url)} sx={{ mt: 1.5 }}>Ambil ulang website</Button>}
    </Paper>}
    {!busy && retryable.length > 0 && <Alert severity="warning">{retryable.length} halaman belum berhasil disusun. Isi sumber tetap tersimpan dan dapat dipilih untuk dicoba ulang.</Alert>}
    {!!pages.length && <Stack spacing={1.5}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        <Box><Typography sx={{ fontWeight: 500, overflowWrap: 'anywhere' }}>Halaman dari {job?.domain}</Typography><Typography variant="body2" color="text.secondary">{pages.length} diperiksa · {eligible.length} siap disusun{skipped ? ` · ${skipped} tanpa fakta pelanggan` : ''}. Periksa cuplikan isi sebelum memilih.</Typography></Box>
        <Chip label={`${selected.length} dipilih`} variant="outlined" />
      </Stack>
      <TextField size="small" fullWidth label="Cari halaman" value={query} onChange={e => setQuery(e.target.value)} />
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button variant="outlined" disabled={busy || !eligible.length} onClick={() => choose(eligible.filter(p => p.recommended).map(p => p.id))}>Pilih rekomendasi</Button>
        <Button disabled={busy || !eligible.length} onClick={() => choose(selected.length === eligible.length ? [] : eligible.map(p => p.id))}>{selected.length === eligible.length && eligible.length > 0 ? 'Batal pilih semua' : 'Pilih semua'}</Button>
        {!!retryable.length && <Button disabled={busy} onClick={() => choose(retryable.map(p => p.id))}>Pilih yang gagal disusun</Button>}
      </Stack>
      <Paper variant="outlined" sx={{ maxHeight: 330, overflow: 'auto' }}>
        {pages.filter(p => `${p.title} ${p.url}`.toLowerCase().includes(query.toLowerCase())).map(p => <Stack key={p.id} direction="row" spacing={1} sx={{ p: 1.5, borderBottom: '1px solid', borderColor: 'divider', bgcolor: selected.includes(p.id) ? 'action.selected' : undefined }}>
          <Checkbox slotProps={{ input: { 'aria-label': `Pilih ${p.title || p.url}` } }} checked={selected.includes(p.id)} disabled={busy || !trainable(p)} onChange={e => choose(e.target.checked ? [...selected, p.id] : selected.filter(id => id !== p.id))} sx={{ alignSelf: 'flex-start', p: 1 }} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{p.title || p.url}</Typography>
            <Typography variant="caption" sx={{ display: 'block', overflowWrap: 'anywhere', mt: .25 }}>{p.url}</Typography>
            <Stack direction="row" sx={{ gap: .75, mt: .75, flexWrap: 'wrap' }}>
              <Chip size="small" variant="outlined" label={unreadable(p) ? 'Isi belum terbaca' : p.status === 'trained' ? 'Sudah diproses' : p.status === 'queued' ? 'Mengantre' : p.status === 'training' ? 'Memeriksa fakta…' : p.status === 'skipped' ? 'Tanpa fakta pelanggan' : p.status === 'failed' ? 'Perlu dicoba ulang' : `${p.char_count.toLocaleString('id-ID')} karakter`} color={p.status === 'trained' ? 'success' : p.status === 'failed' || unreadable(p) ? 'warning' : 'default'} />
              {p.recommended && trainable(p) && <Chip size="small" label="Rekomendasi" color="primary" variant="outlined" />}
            </Stack>
            {!unreadable(p) && !!p.content_preview && <Typography variant="body2" color="text.secondary" sx={{ mt: 1, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{p.content_preview}</Typography>}
            {!!(p.error || (unreadable(p) && p.content_issue)) && <Typography variant="body2" color={p.status === 'failed' ? 'error' : 'text.secondary'} sx={{ mt: 1, overflowWrap: 'anywhere' }}>{p.error || p.content_issue}</Typography>}
          </Box>
        </Stack>)}
        {!pages.some(p => `${p.title} ${p.url}`.toLowerCase().includes(query.toLowerCase())) && <Typography sx={{ p: 2 }} color="text.secondary">Tidak ada halaman yang cocok.</Typography>}
      </Paper>
    </Stack>}
  </Stack>
    {footerContainer ? createPortal(controls, footerContainer) : !onClose && controls}
  </>;
}
