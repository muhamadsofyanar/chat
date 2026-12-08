// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';
import {
  Box, Typography, Button, Stack, Chip, Switch, IconButton,
  Dialog, DialogTitle, DialogContent, DialogActions, TextField, Select, MenuItem, FormControl, InputLabel,
  CircularProgress, Alert, Tooltip,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import RuleIcon from '@mui/icons-material/RuleOutlined';
import { useAutoReplies, useSaveAutoReply, useDeleteAutoReply } from '../hooks';
import type { AutoReply } from '../types';
import { swalConfirm } from '../services/swal';
import PageHeader from './PageHeader';
import PageToolbar from './common/PageToolbar';
import DataTable from './common/DataTable';
import EmptyState from './common/EmptyState';

const MATCH_LABEL: Record<string, string> = {
  contains: 'Mengandung kata', exact: 'Sama persis', prefix: 'Diawali',
};
const EMPTY: Partial<AutoReply> = { keywords: '', match_type: 'contains', reply: '', enabled: true };

export default function AutoReplyPanel({ agentId }: { agentId: number }) {
  const { data: rules, isLoading, isError, refetch } = useAutoReplies(agentId);
  const save = useSaveAutoReply(agentId);
  const del = useDeleteAutoReply(agentId);
  const [search, setSearch] = useState('');
  const filtered = (rules || []).filter(rule => `${rule.keywords} ${rule.reply}`.toLowerCase().includes(search.toLowerCase()));
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Partial<AutoReply>>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const openNew = () => { setForm(EMPTY); setErrors({}); setOpen(true); };
  const openEdit = (r: AutoReply) => { setForm(r); setErrors({}); setOpen(true); };
  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.keywords?.trim()) e.keywords = 'Wajib diisi';
    if (!form.reply?.trim()) e.reply = 'Wajib diisi';
    setErrors(e);
    return Object.keys(e).length === 0;
  };
  const submit = async () => {
    if (!validate()) return;
    await save.mutateAsync(form);
    setOpen(false);
  };
  const toggle = (r: AutoReply) => save.mutate({ id: r.id, enabled: !r.enabled });
  const remove = async (r: AutoReply) => { if (await swalConfirm('Hapus aturan ini?')) del.mutate(r.id); };

  if (isLoading) return <Box sx={{ display: 'flex', justifyContent: 'center', mt: 8 }}><CircularProgress /></Box>;

  return (
    <Box>
      <PageHeader title="Auto-Reply"
        subtitle="Atur balasan tetap berdasarkan kata kunci. Aturan ini diperiksa sebelum balasan AI."
        action={<Button variant="contained" startIcon={<AddIcon />} onClick={openNew}>Tambah Aturan</Button>} />

      {isError ? <Alert severity="error" action={<Button color="inherit" onClick={() => void refetch()}>Coba lagi</Button>}>Aturan belum dapat dimuat.</Alert> : !rules?.length ? (
        <EmptyState icon={<RuleIcon sx={{ fontSize: 36 }} />} title="Belum ada aturan" description="Tentukan kata kunci dan balasannya, misalnya jam buka atau daftar harga." actionLabel="Tambah Aturan" onAction={openNew} />
      ) : <>
        <PageToolbar search={search} onSearch={setSearch} placeholder="Cari kata kunci atau balasan" count={`${filtered.length} aturan`} />
        <DataTable rows={filtered} rowKey={rule => rule.id} label="Daftar aturan auto-reply" emptyText="Aturan tidak ditemukan. Coba kata lain."
          columns={[
            { id: 'rule', label: 'Kata kunci & balasan', render: rule => <Box>
              <Stack direction="row" useFlexGap spacing={.5} sx={{ flexWrap: 'wrap', mb: .75 }}>{rule.keywords.split(',').map(k => k.trim()).filter(Boolean).map((keyword, i) => <Chip key={i} variant="outlined" label={keyword} />)}</Stack>
              <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{rule.reply}</Typography>
              <Typography variant="caption" sx={{ display: 'block', mt: .75 }}>{MATCH_LABEL[rule.match_type] || rule.match_type} · {rule.enabled ? 'Aktif' : 'Nonaktif'}</Typography>
            </Box> },
            { id: 'actions', label: 'Tindakan', width: 128, align: 'right', render: rule => <Stack sx={{ alignItems: 'flex-end' }}>
              <Switch checked={rule.enabled} onChange={() => toggle(rule)} size="small" disabled={save.isPending} slotProps={{ input: { 'aria-label': `Aktifkan aturan ${rule.keywords}` } }} />
              <Stack direction="row"><Tooltip title="Edit aturan"><IconButton aria-label={`Edit aturan ${rule.keywords}`} onClick={() => openEdit(rule)}><EditIcon fontSize="small" /></IconButton></Tooltip>
              <Tooltip title="Hapus aturan"><IconButton color="error" aria-label={`Hapus aturan ${rule.keywords}`} onClick={() => remove(rule)}><DeleteIcon fontSize="small" /></IconButton></Tooltip></Stack>
            </Stack> },
          ]} />
      </>}

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{form.id ? 'Edit Aturan' : 'Aturan Baru'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Kata kunci (pisah dengan koma)" value={form.keywords ?? ''}
              onChange={e => { setForm({ ...form, keywords: e.target.value }); if (errors.keywords) setErrors(p => ({ ...p, keywords: '' })); }} size="small"
              placeholder="harga, price, berapa" error={!!errors.keywords} helperText={errors.keywords || 'Cocok kalau salah satu kata kunci ditemukan.'} />
            <FormControl size="small" fullWidth>
              <InputLabel>Tipe pencocokan</InputLabel>
              <Select label="Tipe pencocokan" value={form.match_type ?? 'contains'}
                onChange={e => setForm({ ...form, match_type: e.target.value })}>
                <MenuItem value="contains">Mengandung kata (paling umum)</MenuItem>
                <MenuItem value="exact">Sama persis</MenuItem>
                <MenuItem value="prefix">Diawali kata</MenuItem>
              </Select>
            </FormControl>
            <TextField label="Balasan" value={form.reply ?? ''} onChange={e => { setForm({ ...form, reply: e.target.value }); if (errors.reply) setErrors(p => ({ ...p, reply: '' })); }}
              size="small" multiline rows={4} placeholder="Halo kak! Berikut daftar harga kami: ..." error={!!errors.reply} helperText={errors.reply} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Batal</Button>
          <Button variant="contained" onClick={submit} disabled={save.isPending}>Simpan</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
