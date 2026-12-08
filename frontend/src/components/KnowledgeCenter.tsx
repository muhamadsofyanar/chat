// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Chip, CircularProgress, Checkbox, FormControlLabel, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Paper, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import api from '../services/api';
import { swalConfirm, swalToast } from '../services/swal';
import type { KnowledgeItem } from '../types';
import { useKnowledgeUsage } from '../hooks';

type ReviewFilter = 'published' | 'draft' | 'archived';
type Conflict = { id: number; question: string; answer: string; scope: string };
type BulkSkip = { id: number; question: string; conflicts?: { id: number; question: string }[] };
type BulkSummary = { action: 'publish' | 'archive'; published: number; archived: number; skipped: BulkSkip[] };
function knowledgeStatus(k: KnowledgeItem): ReviewFilter {
  if (k.review_status === 'draft') return 'draft';
  return k.active === false || k.review_status === 'archived' ? 'archived' : 'published';
}

export default function KnowledgeCenter({ agentId, items, loading, error, onAdd, onEdit, onTest, initialFilter = 'published', preparationState }: {
  agentId: number; items: KnowledgeItem[]; loading: boolean; error: boolean;
  onAdd: () => void; onEdit: (item: KnowledgeItem) => void; onTest: () => void;
  initialFilter?: ReviewFilter;
  preparationState?: string;

}) {
  const qc = useQueryClient();
	const { data: searchIndex } = useKnowledgeUsage(agentId);
	const rebuild = useMutation({
		mutationFn: () => api.post(`/agents/${agentId}/knowledge/reindex`),
		onSuccess: () => { qc.setQueryData(['agent', agentId, 'knowledge-usage'], current => ({ ...(current as object || {}), indexing: true })); void qc.invalidateQueries({ queryKey: ['agent', agentId, 'knowledge-usage'] }); },
		onError: (err: { response?: { data?: { error?: string } } }) => swalToast(err.response?.data?.error || 'Pembaruan pencarian belum berhasil.', 'error'),
	});
  const [filter, setFilter] = useState<ReviewFilter>(initialFilter);
  const [query, setQuery] = useState('');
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
  const filtered = useMemo(() => items.filter(k => knowledgeStatus(k) === filter && `${k.question} ${k.answer} ${k.scope || ''}`.toLowerCase().includes(query.toLowerCase())), [items, filter, query]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / 12) - 1));
  const visible = filtered.slice(currentPage * 12, (currentPage + 1) * 12);
  const selected = filtered.filter(item => selectedIDs.includes(item.id));
  const selectedOnPage = visible.filter(item => selectedIDs.includes(item.id)).length;
  const askDelete = (targets: KnowledgeItem[]) => { setDeleteFailure(''); setDeleteItems(targets); };
  const changeFilter = (value: ReviewFilter) => { setFilter(value); setPage(0); setSelectedIDs([]); };
  const openReview = (k: KnowledgeItem) => {
    const originalActive = items.some(item => item.id === k.supersedes_id && knowledgeStatus(item) === 'published');
    setReview(k); setReplaceIDs(k.supersedes_id && originalActive ? [k.supersedes_id] : []); setScope(k.scope || 'general'); setFrom(k.effective_from?.slice(0, 10) || ''); setUntil(k.effective_until?.slice(0, 10) || ''); setFailure(''); setConflicts([]);
  };
  return <Stack spacing={2}>
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ justifyContent: 'space-between', alignItems: { sm: 'center' } }}>
      <Box><Typography variant="h6" sx={{ fontWeight: 700 }}>Bahan pengetahuan</Typography><Typography variant="body2" color="text.secondary">FAQ, kebijakan, dan panduan. Sertakan syarat lengkap, lalu terbitkan agar dipakai AI.</Typography></Box>
      <Stack direction="row" spacing={1}><Button variant="outlined" onClick={onTest}>Uji jawaban</Button><Button variant="contained" onClick={onAdd}>Tambah bahan</Button></Stack>
    </Stack>
    {searchIndex?.index_error && <Alert severity="warning" action={<Button color="inherit" disabled={rebuild.isPending || searchIndex.indexing} onClick={() => rebuild.mutate()}>Perbarui</Button>}>Sebagian bahan belum siap dicari. Coba perbarui pencarian.</Alert>}
    {preparationState && ['pending', 'crawling', 'training', 'stopping'].includes(preparationState) && <Alert severity="info" action={<Button onClick={onAdd}>Lihat proses</Button>}>Bahan website sedang diproses. Anda bisa tetap bekerja di halaman ini.</Alert>}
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
    {filter === 'published' && counts.draft > 0 && <Alert severity="info" action={<Button onClick={() => { changeFilter('draft'); setQuery(''); }}>Tinjau draf</Button>}>{counts.draft} draf menunggu pemeriksaan Anda.</Alert>}
    <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, minWidth: 0 }}>
      <Tabs value={filter} onChange={(_, value: ReviewFilter) => changeFilter(value)} aria-label="Status pengetahuan" variant="fullWidth" sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider', '& .MuiTab-root': { minWidth: 0, px: 1, minHeight: 48, textTransform: 'none', fontWeight: 600 } }}>
        <Tab value="published" label={`Aktif (${counts.published})`} /><Tab value="draft" label={`Perlu ditinjau (${counts.draft})`} /><Tab value="archived" label={`Arsip (${counts.archived})`} />
      </Tabs>
      <TextField size="small" label="Cari pertanyaan atau informasi" value={query} onChange={e => { setQuery(e.target.value); setPage(0); setSelectedIDs([]); }} fullWidth />
      {!loading && !error && !!filtered.length && <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ mt: 1.5, gap: 1, justifyContent: 'space-between', alignItems: { sm: 'center' } }}>
        <FormControlLabel sx={{ m: 0 }} label={selected.length ? `${selected.length} dipilih` : 'Pilih halaman ini'} control={<Checkbox size="small" checked={selectedOnPage === visible.length} indeterminate={selectedOnPage > 0 && selectedOnPage < visible.length} disabled={bulkBusy} onChange={e => setSelectedIDs(current => e.target.checked ? [...new Set([...current.filter(id => filtered.some(k => k.id === id)), ...visible.map(k => k.id)])].slice(0, 500) : current.filter(id => !visible.some(k => k.id === id)))} slotProps={{ input: { 'aria-label': 'Pilih semua pengetahuan di halaman ini' } }} />} />
        <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          {filtered.length > visible.length && selected.length < Math.min(filtered.length, 500) && <Button size="small" disabled={bulkBusy} onClick={() => setSelectedIDs(filtered.slice(0, 500).map(k => k.id))}>{filtered.length > 500 ? 'Pilih 500 hasil pertama' : `Pilih semua hasil (${filtered.length})`}</Button>}
          {!!selected.length && <Button size="small" disabled={bulkBusy} onClick={() => setSelectedIDs([])}>Batal pilih</Button>}
          {filter === 'draft' && <Button size="small" variant="contained" disabled={!selected.length || bulkBusy} onClick={() => askBulk('publish')}>{bulk.isPending && bulk.variables?.action === 'publish' ? 'Menerbitkan…' : `Terbitkan terpilih${selected.length ? ` (${selected.length})` : ''}`}</Button>}
          {filter !== 'archived' && <Button size="small" variant="outlined" disabled={!selected.length || bulkBusy} onClick={() => askBulk('archive')}>{bulk.isPending && bulk.variables?.action === 'archive' ? 'Mengarsipkan…' : `Arsipkan terpilih${selected.length ? ` (${selected.length})` : ''}`}</Button>}
          <Button size="small" color="error" variant="outlined" disabled={!selected.length || bulkBusy} onClick={() => askDelete(selected)}>Hapus terpilih{selected.length ? ` (${selected.length})` : ''}</Button>
        </Stack>
      </Stack>}
    </Paper>
    {error ? <Alert severity="error">Pengetahuan belum bisa dimuat.</Alert> : loading ? <CircularProgress size={24} aria-label="Memuat pengetahuan" /> : !filtered.length ? <Paper variant="outlined" sx={{ p: 3 }}>
      <Typography sx={{ fontWeight: 600 }}>{filter === 'draft' ? 'Tidak ada bahan yang menunggu tinjauan' : filter === 'published' ? 'Belum ada pengetahuan aktif yang cocok' : 'Arsip masih kosong'}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Bahan yang baru ditambahkan tersedia di “Perlu ditinjau”. Periksa isinya sebelum menerbitkan.</Typography>
    </Paper> : visible.map(k => <Paper variant="outlined" key={k.id} sx={{ p: { xs: 1.5, sm: 2 }, borderColor: selectedIDs.includes(k.id) ? 'primary.main' : 'divider' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ justifyContent: "space-between", gap: 1 }}>
        <Stack direction="row" sx={{ gap: 1, minWidth: 0 }}><Checkbox size="small" sx={{ alignSelf: 'flex-start', mt: -.75, ml: -.75 }} checked={selectedIDs.includes(k.id)} disabled={bulkBusy || !selectedIDs.includes(k.id) && selected.length >= 500} onChange={e => setSelectedIDs(current => e.target.checked ? [...current, k.id] : current.filter(id => id !== k.id))} slotProps={{ input: { 'aria-label': `Pilih pengetahuan: ${k.question}` } }} />
        {k.image_url && <Box component="img" src={k.image_url} alt="Gambar bahan" loading="lazy" sx={{ width: 64, height: 64, flexShrink: 0, objectFit: 'contain', borderRadius: 1, bgcolor: 'action.hover', display: { xs: 'none', sm: 'block' } }} />}
        <Box sx={{ minWidth: 0 }}><Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{k.question}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{k.answer}</Typography>
          <Stack direction="row" sx={{gap: .75, flexWrap: "wrap",  mt: 1.5 }}><Chip size="small" variant="outlined" label={k.scope === 'general' || !k.scope ? 'Umum' : k.scope} /><Chip size="small" variant="outlined" label={k.source === 'pdf' ? 'PDF' : k.source === 'correction' ? 'Koreksi simulasi' : k.source === 'web' ? 'Website' : k.source === 'manual' ? 'Teks' : 'Bahan teks'} />{k.image_url && <Chip size="small" variant="outlined" label="Gambar" />}{k.supersedes_id ? <Chip size="small" color="warning" label={`Revisi #${k.supersedes_id}`} /> : null}</Stack>
        </Box></Stack>
        <Stack direction="row" sx={{ gap: .5, alignSelf: "flex-start", flexShrink: 0, flexWrap: 'wrap' }}><Button size="small" disabled={bulkBusy} onClick={() => onEdit(k)}>Edit</Button><Button size="small" variant="outlined" disabled={bulkBusy} onClick={() => openReview(k)}>{filter === 'draft' ? 'Tinjau' : 'Detail'}</Button><Button size="small" color="error" disabled={bulkBusy} onClick={() => askDelete([k])} aria-label={`Hapus pengetahuan: ${k.question}`}>Hapus</Button></Stack>
      </Stack>
    </Paper>)}
    {filtered.length > 12 && <Stack direction="row" spacing={1} sx={{ justifyContent: "center" }}><Button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Sebelumnya</Button><Typography sx={{ alignSelf: 'center' }}>{currentPage + 1} / {Math.ceil(filtered.length / 12)}</Typography><Button disabled={(currentPage + 1) * 12 >= filtered.length} onClick={() => setPage(currentPage + 1)}>Berikutnya</Button></Stack>}
    <Dialog open={!!review} onClose={() => !mutation.isPending && setReview(null)} maxWidth="md" fullWidth>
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
