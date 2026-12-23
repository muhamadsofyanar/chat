// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { isAxiosError } from 'axios';
import { Alert, Box, Button, CircularProgress, Stack, TextField, Typography } from '@mui/material';
import NextIcon from '@mui/icons-material/ArrowForwardRounded';
import SparkIcon from '@mui/icons-material/AutoAwesomeOutlined';
import UploadIcon from '@mui/icons-material/UploadFileOutlined';
import { useGenerateKnowledge, useSetupWizard } from '../../hooks';
import type { KnowledgeItem } from '../../types';
import { importReview, knowledgeAvailable, knowledgeStatus, type ReviewFilter } from '../../services/knowledgeList';
import { swalToast } from '../../services/swal';
import KnowledgeCenter from '../KnowledgeCenter';
import PDFKnowledgeImporter from '../PDFKnowledgeImporter';
import WebKnowledgeImporter from '../WebKnowledgeImporter';
import KnowledgeSources from './KnowledgeSources';

const paths = ['text', 'web', 'pdf', 'business'] as const;
type Method = typeof paths[number];
export type SetupMaterial = {
  method: Method; text: string; name: string; products: string; policies: string;
};
interface Props {
  agentId: number;
  agentName: string;
  initialReview?: ReviewFilter | null;
  materials: SetupMaterial;
  setMaterials: (next: SetupMaterial) => void;
  aiReady: boolean;
  checkingAI: boolean;
  items: KnowledgeItem[];
  loading: boolean;
  error: boolean;
  preparation?: string;
  onRetry: () => void;
  onEdit: (item: KnowledgeItem) => void;
  onBack: () => void;
  onContinue: () => void;
}

const limit = 12_000;
const processing = ['pending', 'crawling', 'training', 'stopping'];

export default function SetupKnowledge(p: Props) {
  const { agentId, items, materials: form } = p;
  const [review, setReview] = useState<ReviewFilter | null>(p.initialReview ?? null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const generate = useGenerateKnowledge(agentId);
  const wizard = useSetupWizard(agentId);
  const busy = reading || generate.isPending || wizard.isPending;
  const published = items.filter(item => knowledgeAvailable(item)).length;
  const outOfRange = items.filter(item => knowledgeStatus(item) === 'published').length - published;
  const pending = items.filter(item => knowledgeStatus(item) === 'draft').length;
  const size = Array.from(form.text).length;
  const manual = form.method === 'business';
  const update = (patch: Partial<SetupMaterial>) => { p.setMaterials({ ...form, ...patch }); setError(''); };
  const choose = (method: Method) => { update({ method }); setReview(null); };
  const showReview = (items?: KnowledgeItem[]) => {
    const { filter, notice } = importReview(items);
    setReview(filter);
    setError('');
    if (items?.length) swalToast(notice, 'success');
  };
  const readText = async (file?: File) => {
    if (!file || busy) return;
    if (!/\.(txt|md)$/i.test(file.name) || file.size > limit * 4) {
      setError('Pilih berkas TXT atau Markdown berisi maksimal 12.000 karakter.');
      return;
    }
    setReading(true);
    try {
      const value = (await file.text()).trim();
      if (!value || value.includes('\0') || value.includes('\uFFFD')) {
        setError('Teks belum terbaca. Gunakan berkas teks UTF-8 atau tempel isinya di sini.');
        return;
      }
      const text = [form.text.trim(), value].filter(Boolean).join('\n\n');
      if (Array.from(text).length > limit) {
        setError('Gabungan teks melebihi 12.000 karakter. Simpan dalam beberapa bagian.');
        return;
      }
      update({ text });
    } catch {
      setError('Berkas belum bisa dibaca. Tempel teksnya langsung di sini.');
    } finally { setReading(false); }
  };

  const submit = async () => {
    if (!agentId || busy) return;
    setError('');
    try {
      const result = manual
        ? await wizard.mutateAsync({ biz_name: form.name.trim(), products: form.products.trim(), policies: form.policies.trim(), cs_name: p.agentName })
        : await generate.mutateAsync({ text: form.text.trim(), count: 0 });
      if (!result.knowledge) {
        setError('Tidak ada bahan baru. Periksa pengetahuan yang sudah tersimpan atau tambahkan informasi lain.');
        return;
      }
      if (!manual) update({ text: '' });
      showReview(result.data);
    } catch (cause) {
      setError((isAxiosError(cause) && cause.response?.data?.error) || 'Bahan jawaban belum bisa dibuat. Teks Anda masih tersedia.');
    }
  };

  return <Stack sx={{ gap: 2, mt: { xs: 2, sm: 3 }, minWidth: 0 }}>
    {!p.aiReady && !p.checkingAI && <Alert severity="warning">Hubungkan AI di langkah kedua untuk menyusun draf.</Alert>}
    {p.error && !review && <Alert severity="warning" action={<Button onClick={p.onRetry}>Coba lagi</Button>}>Bahan tersimpan belum bisa dimuat.</Alert>}
    {!p.error && (published > 0 || outOfRange > 0 || pending > 0 || p.loading) && <Stack direction="row" sx={{
      alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.25,
      bgcolor: 'var(--color-surface-muted)', p: 1.75, borderRadius: '16px',
    }}>
      <Typography variant="body2" sx={{ fontWeight: 500 }} aria-live="polite">{p.loading ? 'Memuat pengetahuan…' :
        [published ? published + ' bahan aktif' : '', pending ? pending + ' draf' : '', outOfRange ? outOfRange + ' di luar masa berlaku' : ''].filter(Boolean).join(' · ')}</Typography>
      <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
        {!review && <Button variant={published ? 'outlined' : 'contained'} onClick={() => setReview(pending ? 'draft' : 'published')} disabled={busy || p.loading}>
          {pending ? 'Tinjau draf' : 'Lihat pengetahuan'}
        </Button>}
        {published > 0 && <Button variant="contained" endIcon={<NextIcon />} disabled={busy || p.loading} onClick={p.onContinue}>Lanjut coba chat</Button>}
      </Stack>
    </Stack>}

    {review ? <KnowledgeCenter setup agentId={agentId} items={items} initialFilter={review}
      preparationState={p.preparation} onWebsite={() => choose('web')} onAdd={() => setReview(null)}
      onEdit={p.onEdit} loading={p.loading} error={p.error} /> : <>
      <Box>
        <Typography component="h3" sx={{ fontSize: { xs: 18, sm: 20 }, fontWeight: 500 }}>Siapkan pengetahuan AI</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Pilih sumber, lalu tinjau draf sebelum terbit.</Typography>
      </Box>
      <KnowledgeSources options={paths} value={form.method} disabled={busy} onChange={choose} />
      {form.method !== 'web' && processing.includes(p.preparation || '') && <Alert severity="info"
        action={<Button disabled={busy} onClick={() => choose('web')}>Lihat proses</Button>}>Bahan website sedang diproses.</Alert>}
      <Stack key={form.method} className="workspace-enter" sx={{ gap: 2, minWidth: 0, pt: .5 }}>
        {form.method === 'web' && <WebKnowledgeImporter agentId={agentId} onReview={showReview} />}
        {form.method === 'pdf' && <PDFKnowledgeImporter quick agentId={agentId} onReview={showReview} />}
        {form.method === 'text' && <Box>
          <TextField label="Informasi bisnis" multiline fullWidth minRows={4} maxRows={10} disabled={busy}
            value={form.text} onChange={e => update({ text: e.target.value })} error={size > limit}
            placeholder="Tempel daftar harga, katalog produk, atau jawaban yang biasa dikirim ke pelanggan."
            slotProps={{ inputLabel: { shrink: true } }} sx={{ '& .MuiOutlinedInput-root': { borderRadius: '16px' } }} />
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mt: .75 }}>
            <Button component="label" size="small" disabled={busy} startIcon={<UploadIcon />}>Buka berkas teks
              <input type="file" hidden aria-label="Berkas TXT atau Markdown" accept=".txt,.md,text/plain,text/markdown" onChange={e => {
                const file = e.target.files?.[0]; e.target.value = ''; void readText(file);
              }} />
            </Button>
            <Typography color={size > limit ? 'error' : 'text.secondary'} variant="caption" aria-live="polite">
              {size.toLocaleString('id-ID')} / 12.000 karakter
            </Typography>
          </Stack>
        </Box>}
        {manual && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2,minmax(0,1fr))' }, gap: 2 }}>
          <TextField label="Nama bisnis" placeholder="Toko Berkah" required value={form.name} disabled={busy}
            onChange={e => update({ name: e.target.value })} sx={{ gridColumn: '1 / -1' }} />
          <TextField label="Produk, harga, dan cara pesan" required multiline minRows={4} value={form.products} disabled={busy}
            placeholder="Kopi 250 gram Rp45.000. Pesan lewat WhatsApp dan bayar dengan transfer." onChange={e => update({ products: e.target.value })} />
          <TextField label="Aturan bisnis (opsional)" multiline minRows={4} value={form.policies} disabled={busy}
            placeholder="Jam pengiriman, syarat retur, atau ketentuan lain." onChange={e => update({ policies: e.target.value })} />
        </Box>}
        {!!error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      </Stack>
    </>}
    <Stack direction={{ xs: 'column-reverse', sm: 'row' }} sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1, justifyContent: 'space-between' }}>
      <Button disabled={busy} onClick={p.onBack}>Kembali</Button>
      {!review && (manual || form.method === 'text') && <Stack direction="row"
        sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 2, rowGap: .75, justifyContent: { xs: 'center', sm: 'flex-end' },
          width: { xs: '100%', sm: 'auto' }, maxWidth: '100%', ml: 'auto' }}>
        <Typography color="text.secondary" variant="caption">
          Penyusunan draf memakai saldo AI.
        </Typography>
        <Button variant="contained" onClick={() => void submit()} sx={{ width: { xs: '100%', sm: 'auto' }, minHeight: 44 }}
          startIcon={busy ? <CircularProgress color="inherit" size={16} /> : <SparkIcon />}
          disabled={busy || !agentId || (manual ? !form.name.trim() || !form.products.trim() : !p.aiReady || !form.text.trim() || size > limit)}>
          {generate.isPending || wizard.isPending ? 'Menyusun draf…' : 'Buat bahan jawaban'}
        </Button>
      </Stack>}
    </Stack>
  </Stack>;
}
