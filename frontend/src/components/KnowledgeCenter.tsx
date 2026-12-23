// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import WorkspaceIllustration from "./common/WorkspaceIllustration";
import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, IconButton, InputBase, MenuItem, Select, CircularProgress, Checkbox, FormControlLabel, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Paper, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import api from '../services/api';
import { swalConfirm, swalToast } from '../services/swal';
import type { KnowledgeItem } from '../types';
import KnowledgeIndexAction from './knowledge/KnowledgeIndexAction';
import { useKnowledgeUsage } from '../hooks';

import AddIcon from '@mui/icons-material/AddRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import SearchIcon from '@mui/icons-material/SearchRounded';
import NextIcon from '@mui/icons-material/ChevronRightRounded';
import PreviousIcon from '@mui/icons-material/ChevronLeftRounded';
import KnowledgeRow, { KnowledgeColumns } from './knowledge/KnowledgeRow';
import { filterKnowledge, knowledgeSource, knowledgeStatus, sources, type ReviewFilter, type KnowledgeSource, type KnowledgeSort } from '../services/knowledgeList';

type Conflict = { id: number; question: string; answer: string; scope: string };
type BulkSkip = { id: number; question: string; conflicts?: { id: number; question: string }[] };
type BulkSummary = { action: 'publish' | 'archive'; published: number; archived: number; skipped: BulkSkip[] };
export default function KnowledgeCenter({ agentId, items, loading, error, onAdd, onEdit, setup, onWebsite, initialFilter = 'published', preparationState }: {
  agentId: number; items: KnowledgeItem[]; loading: boolean; error: boolean;
  onAdd: () => void; onEdit: (item: KnowledgeItem) => void; setup?: boolean; onWebsite?: () => void;
  initialFilter?: ReviewFilter;
  preparationState?: string;

}) {
  const qc = useQueryClient();
  const { data: searchIndex } = useKnowledgeUsage(agentId);
  const [filter, setFilter] = useState<ReviewFilter>(initialFilter);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<KnowledgeSource | ''>('');
  const [sort, setSort] = useState<KnowledgeSort>('default');
  const [page, setPage] = useState(0);
  const [review, setReview] = useState<KnowledgeItem | null>(null);
  const [scope, setScope] = useState('general');
  const [replaceIDs, setReplaceIDs] = useState<number[]>([]);
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [failure, setFailure] = useState('');
  const [selectedIDs, setSelectedIDs] = useState<number[]>([]);
  const [deleteItems, setDeleteItems] = useState<KnowledgeItem[]>([]);
  const [deleteFailure, setDeleteFailure] = useState('');
  const [deletedCount, setDeletedCount] = useState(0);
  const deletion = useMutation({
    mutationFn: async (targets: KnowledgeItem[]) => targets.length === 1
      ? api.delete(`/agents/${agentId}/knowledge/${targets[0].id}`)
      : api.post(`/agents/${agentId}/knowledge/bulk-delete`, { ids: targets.map(item => item.id) }),
    onSuccess: async (_, targets) => {
      const removed = new Set(targets.map(item => item.id));
      await qc.cancelQueries({ queryKey: ['agent', agentId, 'knowledge'] });
      qc.setQueryData<KnowledgeItem[]>(['agent', agentId, 'knowledge'], current => current?.filter(item => !removed.has(item.id)));
      setSelectedIDs(current => current.filter(id => !removed.has(id)));
      setDeleteItems([]); setDeletedCount(targets.length);
      if (review && removed.has(review.id)) setReview(null);
      void qc.invalidateQueries({ queryKey: ['agent', agentId] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) => {
      setDeleteFailure(err.response?.data?.error || 'Penghapusan belum berhasil. Muat ulang daftar dan coba lagi.');
      void qc.invalidateQueries({ queryKey: ['agent', agentId, 'knowledge'] });
    },
  });
  const mutation = useMutation({
    mutationFn: async ({ item, action }: { item: KnowledgeItem; action: 'publish' | 'archive' }) => api.post(`/agents/${agentId}/knowledge/${item.id}/review`, {
      action, scope, replace_ids: replaceIDs,
      effective_from: from ? new Date(`${from}T00:00:00`).toISOString() : null,
      effective_until: until ? new Date(`${until}T23:59:59`).toISOString() : null,
      expected_updated_at: item.updated_at,
    }),
    onSuccess: () => { setReview(null); void qc.invalidateQueries({ queryKey: ['agent', agentId] }); },
    onError: (err: { response?: { data?: { error?: string; conflicts?: Conflict[] } } }) => {
      setFailure(err.response?.data?.error || 'Peninjauan belum bisa disimpan. Silakan coba lagi.');
      void qc.invalidateQueries({ queryKey: ['agent', agentId, 'knowledge'] });
      const incoming = err.response?.data?.conflicts || [];
      setConflicts(incoming);
      if (incoming.length) setReplaceIDs(current => current.filter(id => incoming.some(k => k.id === id)));
    },
  });
  const [bulkResult, setBulkResult] = useState<BulkSummary | null>(null);
  const [bulkFailure, setBulkFailure] = useState('');
  const bulk = useMutation({
    mutationFn: async ({ action, ids }: { action: 'publish' | 'archive'; ids: number[] }) => api.post(`/agents/${agentId}/knowledge/bulk-review`, { action, ids }),
    onSuccess: (res: { data?: { data?: { published?: number; archived?: number; skipped?: BulkSkip[] } } }, { action, ids }) => {
      const payload = res.data?.data || {};
      const skipped = payload.skipped || [];
      const skippedIDs = new Set(skipped.map(item => item.id));
      const changed = new Set(ids.filter(id => action === 'archive' || !skippedIDs.has(id)));
      qc.setQueryData<KnowledgeItem[]>(['agent', agentId, 'knowledge'], current => current?.map(item => !changed.has(item.id) ? item : action === 'publish' ? { ...item, review_status: 'published', active: true } : { ...item, review_status: 'archived', active: false }));
      setSelectedIDs([]);
      setBulkFailure('');
      setBulkResult({ action, published: payload.published ?? 0, archived: payload.archived ?? 0, skipped });
      const done = action === 'publish' ? (payload.published ?? 0) : (payload.archived ?? 0);
      swalToast(action === 'publish'
        ? (skipped.length ? `${done} draf diterbitkan, ${skipped.length} perlu ditinjau manual.` : `${done} draf diterbitkan.`)
        : `${done} pengetahuan diarsipkan.`, skipped.length ? 'warning' : 'success');
      void qc.invalidateQueries({ queryKey: ['agent', agentId] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) => {
      const message = err.response?.data?.error || 'Tindakan belum berhasil. Muat ulang daftar lalu coba lagi.';
      setBulkFailure(message);
      swalToast(message, 'error');
      void qc.invalidateQueries({ queryKey: ['agent', agentId, 'knowledge'] });
    },
  });
  const askBulk = (action: 'publish' | 'archive') => {
    if (!selected.length) return;
    const count = selected.length;
    void swalConfirm(
      action === 'publish' ? `Terbitkan ${count} pengetahuan?` : `Arsipkan ${count} pengetahuan?`,
      action === 'publish'
        ? 'Draf yang tidak bentrok langsung diterbitkan dan dipakai asisten. Draf yang bentrok dengan versi aktif tidak diubah, hanya dilaporkan untuk ditinjau satu per satu.'
        : 'Pengetahuan ini berhenti dipakai asisten untuk jawaban berikutnya. Isinya tetap tersimpan di tab Arsip.',
      action === 'publish' ? 'Terbitkan' : 'Arsipkan',
    ).then(ok => { if (ok) bulk.mutate({ action, ids: selected.map(item => item.id) }); });
  };
  const bulkBusy = bulk.isPending || deletion.isPending;
  const counts = useMemo(() => items.reduce((out, k) => { out[knowledgeStatus(k)]++; return out; }, { published: 0, draft: 0, archived: 0 }), [items]);
  const availableSources = useMemo(() => {
    const present = new Set(items.map(knowledgeSource));
    if (source) present.add(source);
    return (Object.keys(sources) as KnowledgeSource[]).filter(key => present.has(key));
  }, [items, source]);
  const filtered = useMemo(() => filterKnowledge(items, filter, source, query, sort), [items, filter, source, query, sort]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / 12) - 1));
  const visible = filtered.slice(currentPage * 12, (currentPage + 1) * 12);
  const selected = filtered.filter(item => selectedIDs.includes(item.id));
  const selectedOnPage = visible.filter(item => selectedIDs.includes(item.id)).length;
  const askDelete = (targets: KnowledgeItem[]) => { setDeleteFailure(''); setDeleteItems(targets); };
  const resetPage = () => { setPage(0); setSelectedIDs([]); };
  const changeFilter = (value: ReviewFilter) => { setFilter(value); resetPage(); };
  const selectPage = (checked: boolean) => {
    const ids = new Set(selected.map(k => k.id));
    for (const item of visible) {
      if (checked && ids.size < 500) ids.add(item.id);
      if (!checked) ids.delete(item.id);
    }
    setSelectedIDs([...ids]);
  };
  const openReview = (k: KnowledgeItem) => {
    const originalActive = items.some(item => item.id === k.supersedes_id && knowledgeStatus(item) === 'published');
    setReview(k); setReplaceIDs(k.supersedes_id && originalActive ? [k.supersedes_id] : []); setScope(k.scope || 'general'); setFrom(k.effective_from?.slice(0, 10) || ''); setUntil(k.effective_until?.slice(0, 10) || ''); setFailure(''); setConflicts([]);
  };
  return <Stack sx={{ minWidth: 0, gap: 2 }}>
    <Stack direction="row" sx={{ gap: 1, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography component={setup ? 'h3' : 'h2'} sx={{ fontWeight: 500, fontSize: { xs: 18, sm: 22 } }}>{setup ? 'Tinjau bahan jawaban' : 'Daftar pengetahuan'}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: .25, display: { xs: 'none', sm: 'block' } }}>
          {filter === 'draft' ? 'Cocokkan setiap jawaban dengan sumbernya sebelum diterbitkan.' :
            filter === 'archived' ? 'Asisten tidak lagi memakai bahan yang diarsipkan.' : 'Asisten hanya memakai bahan aktif untuk menjawab pelanggan.'}
        </Typography>
      </Box>
      <Stack direction="row" sx={{ alignItems: 'center', gap: 1 }}>
        {filter === 'published' && counts.draft > 0 && <Button sx={{ display: { xs: 'none', md: 'inline-flex' } }}
          onClick={() => { changeFilter('draft'); setQuery(''); setSource(''); }}>Tinjau {counts.draft} draf</Button>}
        <Button variant={setup ? 'outlined' : 'contained'} startIcon={<AddIcon />} onClick={onAdd}
          sx={{ minHeight: 42, px: { xs: 1.5, sm: 2.5 } }}>Tambah bahan</Button>
      </Stack>
    </Stack>
    {(searchIndex?.index_error || searchIndex?.search_status === 'partial') &&
      <Alert severity={searchIndex.index_error ? 'warning' : 'info'} action={<KnowledgeIndexAction agentId={agentId} />}>
        {searchIndex.indexing ? 'Pencarian sedang diperbarui.' : 'Sebagian bahan belum siap dicari. Coba perbarui pencarian.'}
      </Alert>}
    {preparationState && ['pending', 'crawling', 'training', 'stopping'].includes(preparationState) && <Alert severity="info" action={<Button onClick={onWebsite || onAdd}>Lihat proses</Button>}>Bahan website sedang diproses. Anda bisa tetap bekerja di halaman ini.</Alert>}
    {!!deletedCount && <Alert severity="success" onClose={() => setDeletedCount(0)}>{deletedCount} pengetahuan dihapus. Sumber ini tidak lagi digunakan untuk jawaban baru.</Alert>}
    {!!bulkResult && <Alert severity={bulkResult.skipped.length ? 'warning' : 'success'} onClose={() => setBulkResult(null)}>
      {bulkResult.action === 'publish' ? `${bulkResult.published} pengetahuan diterbitkan.` : `${bulkResult.archived} pengetahuan diarsipkan.`}
      {!!bulkResult.skipped.length && <Box sx={{ mt: .5 }}>
        <Typography variant="body2">{bulkResult.skipped.length} draf belum diterbitkan karena bentrok dengan versi yang masih aktif. Buka “Tinjau” pada draf berikut untuk memilih versi pengganti:</Typography>
        <Box component="ul" sx={{ m: 0, mt: .5, pl: 2.5, maxHeight: 200, overflow: 'auto', overflowWrap: 'anywhere', '& li': { mb: .5 } }}>
          {bulkResult.skipped.map(item => <Typography component="li" variant="body2" key={item.id}>#{item.id} {item.question}{item.conflicts?.length ? ` (bentrok dengan #${item.conflicts.map(conflict => conflict.id).join(', #')})` : ''}</Typography>)}
        </Box>
      </Box>}
    </Alert>}
    {!!bulkFailure && <Alert severity="error" onClose={() => setBulkFailure('')}>{bulkFailure}</Alert>}
    <Paper component="section" aria-label="Daftar pengetahuan" variant="outlined" sx={{
      minWidth: 0, borderRadius: '20px', overflow: 'hidden', containerName: 'knowledge', containerType: 'inline-size',
    }}>
      <Tabs value={filter} onChange={(_, value: ReviewFilter) => changeFilter(value)}
        aria-label="Status pengetahuan" variant="fullWidth" sx={{
          '& .MuiTab-root': { minWidth: 0, px: .5, minHeight: 50, lineHeight: 1.3, textTransform: 'none', fontWeight: 500,
            '@container knowledge (max-width: 450px)': { fontSize: 13, minHeight: 56 } },
          '& .MuiTab-root:nth-of-type(2)': { flexGrow: 1.35 },
        }}>
        <Tab value="published" label={`Aktif (${counts.published})`} />
        <Tab value="draft" label={`Perlu ditinjau (${counts.draft})`} />
        <Tab value="archived" label={`Arsip (${counts.archived})`} />
      </Tabs>
      <Box sx={{ px: { xs: 1.5, sm: 2 }, pt: 2, pb: 1.25, display: 'grid', alignItems: 'center', gap: 1,
        gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)',
        '@container knowledge (min-width: 730px)': { gridTemplateColumns: 'minmax(0,1fr) 164px 161px', gap: 1.5 } }}>
        <Stack direction="row" sx={{ minWidth: 0, alignItems: 'center', gap: 1.25, px: 1.75, minHeight: 46,
          gridColumn: '1 / -1', '@container knowledge (min-width: 730px)': { gridColumn: 'auto' },
          borderRadius: '28px', bgcolor: 'var(--workspace-search, var(--color-surface-muted))',
          '&:focus-within': { boxShadow: 'var(--workspace-shadow)', bgcolor: 'background.paper', outline: '2px solid', outlineColor: 'primary.main' } }}>
          <SearchIcon color="action" />
          <InputBase fullWidth placeholder="Cari pengetahuan" slotProps={{ input: { 'aria-label': 'Cari pertanyaan atau informasi' } }} value={query}
            onChange={e => { setQuery(e.target.value); resetPage(); }} sx={{ minWidth: 0, fontSize: 15 }} />
          {query && <IconButton size="small" onClick={() => { setQuery(''); resetPage(); }} aria-label="Hapus pencarian">
            <CloseIcon fontSize="small" />
          </IconButton>}
        </Stack>
        <Select size="small" value={source} displayEmpty inputProps={{ 'aria-label': 'Sumber pengetahuan' }}
          onChange={e => { setSource(e.target.value as KnowledgeSource | ''); resetPage(); }}
          sx={{ fontSize: 13, borderRadius: '14px', minWidth: 0, minHeight: 42,
            '@container knowledge (max-width: 300px)': { fontSize: 12, '& .MuiSelect-select': { pl: 1, pr: '22px !important' }, '& .MuiSelect-icon': { right: 2 } } }}>
          <MenuItem value="">Semua sumber</MenuItem>
          {availableSources.map(key => <MenuItem key={key} value={key}>{sources[key]}</MenuItem>)}
        </Select>
        <Select size="small" value={sort} inputProps={{ 'aria-label': 'Urutkan pengetahuan' }}
          onChange={e => { setSort(e.target.value as KnowledgeSort); setPage(0); }}
          sx={{ fontSize: 13, borderRadius: '14px', minWidth: 0, minHeight: 42,
            '@container knowledge (max-width: 300px)': { fontSize: 12, '& .MuiSelect-select': { pl: 1, pr: '22px !important' }, '& .MuiSelect-icon': { right: 2 } } }}>
          <MenuItem value="default">Baru dibuat</MenuItem>
          <MenuItem value="updated">Baru diperbarui</MenuItem>
          <MenuItem value="title">Judul A–Z</MenuItem>
        </Select>
      </Box>
      {!loading && !error && !!filtered.length && <Stack direction="row" sx={{
        alignItems: 'center', gap: 1, flexWrap: 'wrap', justifyContent: 'space-between',
        bgcolor: selected.length ? 'var(--workspace-selected)' : 'background.paper',
        color: selected.length ? 'var(--workspace-on-selected)' : 'text.secondary',
        px: 1.5, py: .5, minHeight: 50, borderBottom: '1px solid', borderColor: 'divider',
        '@container knowledge (max-width: 529px)': { px: .75, gap: .25 },
      }}>
        <FormControlLabel sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: 13 } }}
          label={selected.length ? selected.length + ' dipilih' : 'Pilih halaman ini'}
          control={<Checkbox checked={selectedOnPage === visible.length} indeterminate={selectedOnPage > 0 && selectedOnPage < visible.length}
            disabled={bulkBusy} onChange={e => selectPage(e.target.checked)}
            slotProps={{ input: { 'aria-label': 'Pilih semua pengetahuan di halaman ini' } }} sx={{ p: 1 }} />} />
        <Stack direction="row" sx={{ flex: 1, minWidth: 'min(100%,180px)', display: selected.length ? 'flex' : 'none',
          alignItems: 'center', gap: .5, flexWrap: 'wrap', '& .MuiButton-root': { minHeight: 36 } }}>
          {filtered.length > visible.length && selected.length < Math.min(filtered.length, 500) &&
            <Button size="small" disabled={bulkBusy} onClick={() => setSelectedIDs(filtered.slice(0, 500).map(k => k.id))}>
              {filtered.length > 500 ? 'Pilih 500 hasil pertama' : `Pilih semua hasil (${filtered.length})`}
            </Button>}
          <Button size="small" disabled={bulkBusy} onClick={() => setSelectedIDs([])}>Batal pilih</Button>
          {filter === 'draft' && <Button size="small" variant="contained" disabled={!selected.length || bulkBusy} onClick={() => askBulk('publish')}>
            {bulk.isPending && bulk.variables?.action === 'publish' ? 'Menerbitkan…' : 'Terbitkan terpilih'}
          </Button>}
          {filter !== 'archived' && <Button size="small" disabled={!selected.length || bulkBusy} onClick={() => askBulk('archive')}>
            {bulk.isPending && bulk.variables?.action === 'archive' ? 'Mengarsipkan…' : 'Arsipkan terpilih'}
          </Button>}
          <Button size="small" color="error" disabled={!selected.length || bulkBusy} onClick={() => askDelete(selected)}>Hapus terpilih</Button>
        </Stack>
        <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: .5, ml: 'auto' }}>
          <Typography variant="caption" aria-live="polite" sx={{ mr: .75, fontVariantNumeric: 'tabular-nums' }}>
            {filtered.length > 12 ? `${currentPage * 12 + 1}–${currentPage * 12 + visible.length} dari ${filtered.length}` : filtered.length + ' bahan'}
          </Typography>
          {filtered.length > 12 && <>
            <IconButton aria-label="Sebelumnya" size="small" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><PreviousIcon /></IconButton>
            <IconButton aria-label="Berikutnya" size="small" disabled={(currentPage + 1) * 12 >= filtered.length} onClick={() => setPage(currentPage + 1)}><NextIcon /></IconButton>
          </>}
        </Stack>
      </Stack>}
      {error ? <Alert severity="error" sx={{ m: 2 }} action={<Button onClick={() => void qc.refetchQueries({ queryKey: ['agent', agentId, 'knowledge'] })}>Coba lagi</Button>}>
        Pengetahuan belum bisa dimuat.
      </Alert> : loading ? <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress size={24} aria-label="Memuat pengetahuan" /></Box>
        : !filtered.length ? <Box sx={{ px: 2, py: 4, textAlign: 'center' }}>
          <WorkspaceIllustration kind={query || source ? 'search' : 'knowledge'} size={144} />
          <Typography sx={{ fontWeight: 500, fontSize: 18, mt: 1 }}>
            {query || source ? 'Tidak ada hasil pencarian' : filter === 'draft' ? 'Tidak ada draf yang menunggu tinjauan' : filter === 'published' ? 'Belum ada pengetahuan aktif' : 'Arsip masih kosong'}
          </Typography>
          {query || source ? <Button onClick={() => { setSource(''); setQuery(''); resetPage(); }}>Reset pencarian dan sumber</Button> :
            <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>
              {filter === 'archived' ? 'Bahan yang diarsipkan tidak dipakai untuk menjawab pelanggan.' :
                filter === 'draft' ? 'Bahan baru akan muncul di sini sebelum diterbitkan.' : 'Tambahkan bahan, lalu tinjau dan terbitkan draf untuk dipakai asisten.'}
            </Typography>}
        </Box> : <>
          <KnowledgeColumns />
          <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
            {visible.map(k => <KnowledgeRow key={k.id} item={k} checked={selectedIDs.includes(k.id)} busy={bulkBusy} limitReached={selected.length >= 500}
              onCheck={checked => setSelectedIDs(checked ? [...selected.map(item => item.id), k.id] : selectedIDs.filter(id => id !== k.id))}
              onEdit={() => onEdit(k)} onReview={() => openReview(k)} onDelete={() => askDelete([k])} />)}
          </Box>
        </>}
    </Paper>
    <Dialog open={!!review} onClose={() => !mutation.isPending && setReview(null)} maxWidth="sm" fullWidth slotProps={{ paper: { sx: { overflowWrap: "anywhere", m: { xs: 1.5, sm: 3 }, width: "calc(100% - 24px)" } } }}>
      <DialogTitle>Tinjau pengetahuan</DialogTitle><DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}><Stack spacing={2}>
        <Typography sx={{ fontWeight: 700 }}>{review?.question}</Typography>
        {review?.image_url && <Box component="img" src={review.image_url} alt="Gambar bahan" sx={{ width: '100%', maxHeight: 300, objectFit: 'contain', borderRadius: 1, bgcolor: 'action.hover' }} />}
        <Typography sx={{ whiteSpace: 'pre-wrap' }}>{review?.answer}</Typography>
        {review?.source_name && <Typography variant="body2">Sumber: {review.source_name} · halaman {review.source_page}</Typography>}
        {review?.source_url && <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>Sumber: {review.source_url}</Typography>}
        {review?.source_excerpt && <Paper variant="outlined" sx={{ p: 2, bgcolor: 'action.hover' }}><Typography sx={{ fontWeight: 600 }}>Bukti dari bahan sumber</Typography><Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mt: 1, maxHeight: 260, overflow: 'auto', overflowWrap: 'anywhere' }}>{review.source_excerpt}</Typography></Paper>}
        {filter === 'draft' && <Typography variant="body2" color="text.secondary">Cocokkan angka, syarat, dan pengecualian dengan sumber. Terbitkan jika informasi sudah benar dan masih berlaku.</Typography>}
        <Divider /><Box component="details"><Typography component="summary" sx={{ cursor: 'pointer', fontWeight: 600, mb: 1.5 }}>Cakupan dan masa berlaku (opsional)</Typography><Stack spacing={1.5}><TextField size="small" disabled={review?.review_status !== 'draft'} label="Berlaku untuk" value={scope} onChange={e => setScope(e.target.value)} helperText="Biarkan general untuk semua pelanggan. Isi cakupan khusus hanya jika ada perbedaan cabang atau paket." />
        <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1 }}><TextField type="date" size="small" disabled={review?.review_status !== 'draft'} label="Mulai berlaku (opsional)" value={from} onChange={e => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} /><TextField type="date" size="small" disabled={review?.review_status !== 'draft'} label="Akhir berlaku (opsional)" value={until} onChange={e => setUntil(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} /></Stack>
        </Stack></Box>
        {!!replaceIDs.length && <Alert severity="warning">Penerbitan akan mengarsipkan versi #{replaceIDs.join(', #')}. Pastikan perubahan ini memang menggantikan informasi sebelumnya.</Alert>}
        {!!failure && <Alert severity="error">{failure}</Alert>}{conflicts.map(k => <Paper variant="outlined" key={k.id} sx={{ p: { xs: 2, sm: 3 } }}><Typography sx={{ fontWeight: 600 }}>Versi aktif #{k.id}: {k.question}</Typography><Typography variant="body2">{k.answer}</Typography><FormControlLabel label={`Gantikan versi #${k.id} setelah ditinjau`} control={<Checkbox checked={replaceIDs.includes(k.id)} onChange={e => setReplaceIDs(current => e.target.checked ? [...current, k.id] : current.filter(id => id !== k.id))} />} /></Paper>)}
      </Stack></DialogContent><DialogActions><Button onClick={() => setReview(null)} disabled={mutation.isPending}>Tutup</Button>
        {review && knowledgeStatus(review) === 'published' && <Button color="warning" disabled={mutation.isPending} onClick={() => mutation.mutate({ item: review, action: 'archive' })}>Arsipkan</Button>}
        {review && knowledgeStatus(review) === 'draft' && <Button variant="contained" disabled={mutation.isPending || !scope.trim()} onClick={() => mutation.mutate({ item: review, action: 'publish' })}>{mutation.isPending ? 'Menyimpan…' : review.supersedes_id ? 'Terbitkan revisi' : 'Terbitkan'}</Button>}
      </DialogActions>
    </Dialog>
    <Dialog open={!!deleteItems.length} onClose={() => !deletion.isPending && setDeleteItems([])} maxWidth="sm" fullWidth aria-labelledby="delete-knowledge-title">
      <DialogTitle id="delete-knowledge-title">Hapus {deleteItems.length === 1 ? 'pengetahuan ini' : `${deleteItems.length} pengetahuan`}?</DialogTitle>
      <DialogContent dividers><Stack spacing={2}>
        <Typography variant="body2">Penghapusan bersifat permanen. Asisten berhenti menggunakan sumber yang dihapus untuk jawaban berikutnya. Riwayat chat yang sudah terkirim tetap tersimpan.</Typography>
        <Box component="ul" sx={{ m: 0, pl: 2.5, maxHeight: 220, overflow: 'auto', overflowWrap: 'anywhere', '& li': { mb: .75 } }}>{deleteItems.map(item => <Typography component="li" variant="body2" key={item.id}>{item.question}</Typography>)}</Box>
        {!!deleteFailure && <Alert severity="error">{deleteFailure}</Alert>}
      </Stack></DialogContent>
      <DialogActions sx={{ p: 2, gap: 1 }}><Button disabled={deletion.isPending} onClick={() => setDeleteItems([])}>Batal</Button><Button variant="contained" color="error" disabled={deletion.isPending || !deleteItems.length} onClick={() => deletion.mutate(deleteItems)}>{deletion.isPending ? 'Menghapus…' : 'Hapus permanen'}</Button></DialogActions>
    </Dialog>
  </Stack>;
}
