// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import type { KnowledgeItem } from '../types';
import type { TestChatResponse } from '../hooks';

type Conflict = { id: number; question: string; answer: string; scope: string };
export default function SimulationCorrectionDialog({ agentId, turnId, question, reply, sources = [], onClose, onSaved }: {
  agentId: number; turnId: string; question: string; reply: string;
  sources?: TestChatResponse['answer_sources']; onClose: () => void; onSaved: (published: boolean, question: string) => void;
}) {
  const qc = useQueryClient();
  // answer_sources bisa null (server mengirim null saat jawaban tanpa sumber Pengetahuan).
  const listSources = sources ?? [];
  const initialSource = listSources.length === 1 ? listSources[0] : undefined;
  const [sourceId, setSourceId] = useState(initialSource?.id || 0);
  const [topic, setTopic] = useState(initialSource?.question || question.slice(0, 500));
  const [answer, setAnswer] = useState('');
  const [draft, setDraft] = useState<KnowledgeItem>();
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [replaceIds, setReplaceIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['agent', agentId, 'knowledge'] });
    void qc.invalidateQueries({ queryKey: ['agent', agentId, 'ai-readiness'] });
    void qc.invalidateQueries({ queryKey: ['agent', agentId, 'knowledge-usage'] });
  };
  const save = async (publish: boolean) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const item = draft || (await api.post<{ data: KnowledgeItem }>(`/agents/${agentId}/test-chat/logs/${turnId}/correction`, {
        question: topic.trim(), answer: answer.trim(), source_id: sourceId,
      })).data.data;
      setDraft(item);
      if (publish && item.review_status !== 'published') {
        await api.post(`/agents/${agentId}/knowledge/${item.id}/review`, {
          action: 'publish', scope: item.scope, expected_updated_at: item.updated_at,
          effective_from: item.effective_from || null, effective_until: item.effective_until || null,
          replace_ids: replaceIds,
        });
      }
      refresh();
      onSaved(publish || item.review_status === 'published', item.question);
    } catch (err) {
      const response = (err as { response?: { data?: { error?: string; conflicts?: Conflict[] } } }).response?.data;
      setConflicts(response?.conflicts || []);
      setError(response?.error || 'Koreksi belum selesai disimpan. Coba lagi.');
      refresh();
    } finally { setBusy(false); }
  };
  return <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="sm" aria-labelledby="correction-title">
    <DialogTitle id="correction-title">Ajarkan jawaban yang benar</DialogTitle>
    <DialogContent>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Koreksi menjadi pengetahuan untuk asisten ini. Setelah diterbitkan, AI dapat memakainya pada pertanyaan yang relevan di simulasi dan WhatsApp.</Typography>
      <Box component="details" sx={{ mb: 2, border: '1px solid', borderColor: 'divider', borderRadius: '6px', p: 1.25 }}>
        <Typography component="summary" variant="body2" sx={{ cursor: 'pointer', fontWeight: 600 }}>Lihat jawaban yang dikoreksi</Typography>
        <Typography variant="body2" sx={{ mt: 1, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{reply}</Typography>
      </Box>
      <Stack spacing={2}>
        {!!listSources.length && <TextField select fullWidth size="small" label="Pengetahuan yang diperbaiki" value={sourceId} disabled={busy || !!draft} onChange={e => {
          const id = Number(e.target.value); setSourceId(id);
          setTopic(listSources.find(source => source.id === id)?.question || question.slice(0, 500));
        }}>
          <MenuItem value={0}>Tambahkan pengetahuan baru</MenuItem>
          {listSources.map(source => <MenuItem key={source.id} value={source.id} sx={{ whiteSpace: 'normal' }}>{source.question}</MenuItem>)}
        </TextField>}
        <TextField label="Pertanyaan / topik yang dijawab" value={topic} onChange={e => setTopic(e.target.value)} disabled={busy || !!draft} fullWidth multiline maxRows={3} slotProps={{ htmlInput: { maxLength: 500 } }} helperText="Tulis topik lengkap, misalnya nama produk dan syaratnya. Hindari rujukan seperti ‘yang tadi’." />
        <TextField autoFocus label="Jawaban yang benar" value={answer} onChange={e => setAnswer(e.target.value)} disabled={busy || !!draft} fullWidth multiline minRows={4} maxRows={10} slotProps={{ htmlInput: { maxLength: 12000 } }} helperText="Masukkan fakta dan syarat yang berlaku untuk pelanggan. Jangan masukkan data pribadi percakapan atau perintah untuk mengabaikan aturan AI." />
        {draft && <Alert severity="info">Draf koreksi sudah tersimpan. Anda dapat menerbitkannya di sini atau meninjaunya kembali melalui Pengetahuan.</Alert>}
        {!!conflicts.length && <Box>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>Periksa versi aktif yang akan diganti</Typography>
          {conflicts.map(item => <Box key={item.id} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '6px', p: 1.25, mb: 1 }}>
            <FormControlLabel sx={{ alignItems: 'flex-start', m: 0 }} control={<Checkbox size="small" checked={replaceIds.includes(item.id)} disabled={busy} onChange={e => setReplaceIds(ids => e.target.checked ? [...ids, item.id] : ids.filter(id => id !== item.id))} />} label={<Typography variant="body2" sx={{ fontWeight: 600 }}>Ganti: {item.question}</Typography>} />
            <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', mt: .75 }}>{item.answer}</Typography>
          </Box>)}
          <Typography variant="caption" color="text.secondary">Versi yang dipilih diarsipkan saat koreksi terbit. Jika cakupannya berbeda, simpan draf lalu atur melalui Pengetahuan.</Typography>
        </Box>}
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </DialogContent>
    <DialogActions sx={{ px: 3, pb: 2, gap: .5, flexWrap: 'wrap' }}>
      <Button onClick={onClose} disabled={busy}>Tutup</Button>
      <Button variant="outlined" onClick={() => { void save(false); }} disabled={busy || !topic.trim() || !answer.trim()}>Simpan draf</Button>
      <Button variant="contained" onClick={() => { void save(true); }} disabled={busy || !topic.trim() || !answer.trim() || conflicts.some(item => !replaceIds.includes(item.id))}>{busy ? 'Menyimpan…' : 'Terbitkan koreksi'}</Button>
    </DialogActions>
  </Dialog>;
}
