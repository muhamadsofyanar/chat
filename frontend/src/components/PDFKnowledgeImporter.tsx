// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Checkbox, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import api from '../services/api';
import type { KnowledgeItem } from '../types';
import { importReview } from '../services/knowledgeList';

type PDFPreview = { filename: string; digest: string; document: { total_pages: number; unreadable_pages: number[]; pages: { number: number; text: string }[] } };

export default function PDFKnowledgeImporter({ agentId, onReview, quick = false }: { agentId: number; onReview: (items?: KnowledgeItem[]) => void; quick?: boolean }) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<PDFPreview>();
  const [page, setPage] = useState(0);
  const [acceptUnreadable, setAcceptUnreadable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<KnowledgeItem[]>();
  const review = importReview(saved);
  const upload = async (save: boolean, selected = file) => {
    if (!selected || busy) return;
    setBusy(true); setError('');
    const form = new FormData(); form.append('file', selected);
    if (save) { form.append('save', '1'); form.append('digest', preview?.digest || ''); form.append('accept_unreadable', acceptUnreadable ? '1' : '0'); }
    try {
      const res = await api.post(`/agents/${agentId}/knowledge/pdf`, form, { timeout: 30000 });
      if (save) {
        setSaved(res.data.data || []);
        await qc.invalidateQueries({ queryKey: ['agent', agentId] });
        if (quick) onReview(res.data.data);
      }
      else { setPreview(res.data); setPage(0); }
    } catch (e) { setError((e as { response?: { data?: { error?: string } } }).response?.data?.error || 'PDF belum berhasil diproses. Silakan coba lagi.'); }
    finally { setBusy(false); }
  };
  return <Stack spacing={2}>
    <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Unggah bahan PDF</Typography>
    <Typography variant="body2" color="text.secondary">Maksimal 5 MB dan 80 halaman. Gunakan PDF dengan teks yang bisa diseleksi. PDF hasil scan perlu diubah menjadi teks dengan OCR terlebih dahulu.</Typography>
    {!quick && <Button component="a" href="/contoh-pengetahuan-ai.txt" download variant="text" sx={{ alignSelf: 'flex-start' }}>Unduh contoh bahan untuk diisi</Button>}
    <Button component="label" variant={quick ? "contained" : "outlined"} disabled={busy} sx={{ alignSelf: 'flex-start', minHeight: 44 }}>{quick ? 'Pilih dan baca PDF' : 'Pilih PDF'}
      <input hidden type="file" accept="application/pdf,.pdf" aria-label="File bahan PDF" onChange={e => {
        const next = e.target.files?.[0];
        if (!next || busy) return;
        setPreview(undefined); setSaved(undefined); setAcceptUnreadable(false); setError(''); setFile(undefined);
        if (next.size > 5 * 1024 * 1024 || !next.name.toLowerCase().endsWith('.pdf')) setError('Pilih file PDF dengan ukuran maksimal 5 MB.');
        else {
          setFile(next);
          if (quick) void upload(false, next);
        }
        e.target.value = '';
      }} />
    </Button>
    {file && <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{file.name}</Typography>}
    {error && <Alert severity="error">{error}</Alert>}
    {quick && busy && !preview && <Typography role="status" variant="body2">Membaca PDF…</Typography>}
    {!preview && (!quick || (!!file && !busy)) && <Button variant="contained" onClick={() => void upload(false)} disabled={!file || busy} sx={{ alignSelf: 'flex-start', minHeight: 44 }}>{busy ? 'Membaca PDF…' : 'Baca PDF'}</Button>}
    {preview && <>
      <Alert severity="info">{preview.document.pages.length} dari {preview.document.total_pages} halaman memiliki teks. Periksa harga, tabel, dan urutan kalimat dengan PDF asli sebelum menerbitkan.</Alert>
      {!!preview.document.unreadable_pages?.length && <>
        <Alert severity="warning">Halaman {preview.document.unreadable_pages.join(', ')} tidak memiliki teks yang terbaca. Bagian tersebut tidak akan dipakai AI.</Alert>
        <FormControlLabel control={<Checkbox checked={acceptUnreadable} onChange={e => setAcceptUnreadable(e.target.checked)} disabled={busy || saved !== undefined} />} label="Saya sudah memeriksa halaman yang tidak terbaca dan ingin menyimpan bagian lainnya." />
      </>}
      <TextField select label="Halaman PDF" value={page} onChange={e => setPage(Number(e.target.value))} size="small">
        {preview.document.pages.map((p, i) => <MenuItem value={i} key={p.number}>Halaman {p.number}</MenuItem>)}
      </TextField>
      <Box sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1, bgcolor: 'background.default', maxHeight: 300, overflow: 'auto' }}>
        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{preview.document.pages[page]?.text}</Typography>
      </Box>
      {saved === undefined ? <Button variant="contained" onClick={() => void upload(true)} disabled={busy || (!!preview.document.unreadable_pages?.length && !acceptUnreadable)} sx={{ alignSelf: 'flex-start', minHeight: 44 }}>{busy ? 'Menyimpan…' : 'Simpan sebagai draf'}</Button>
        : <><Alert severity="success">{review.notice} Unggahan ulang file yang sama tidak membuat draf ganda.</Alert><Button variant="contained" onClick={() => onReview(saved)} sx={{ alignSelf: 'flex-start', minHeight: 44 }}>{review.filter === 'draft' ? 'Tinjau draf PDF' : 'Lihat bahan PDF'}</Button></>}
    </>}
  </Stack>;
}
