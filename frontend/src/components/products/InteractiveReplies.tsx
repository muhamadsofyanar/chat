// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Alert, Autocomplete, Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel, IconButton, MenuItem, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/EditOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import api from '../../services/api';
import { swalConfirm, swalToast } from '../../services/swal';
import type { Product } from '../../types';

const kinds = {
  choices: ['Daftar pilihan', 'Pilih layanan', ''],
  list: ['Daftar produk', 'Pilih produk', ''],
  catalog: ['Carousel produk', '', ''],
  url: ['Buka tautan', 'Buka situs', 'Tautan HTTPS'],
  call: ['Telepon', 'Hubungi kami', 'Nomor telepon'],
  copy: ['Salin kode', 'Salin kode', 'Kode publik'],
  location: ['Minta lokasi', '', ''],
} as const;
type Kind = keyof typeof kinds;
type Choice = { title: string; reply: string };
type Rule = { choices?: Choice[]; kind: Kind; keyword: string; body: string; label: string; value: string; latest: boolean; product_ids: number[] | null };
type Settings = { enabled: boolean; rules: Rule[] };
const blank: Rule = { kind: 'list', keyword: '', body: '', label: kinds.list[1], value: '', latest: true, product_ids: [] };

function RuleEditor({ initial, products, pending, error, close, save }: {
  initial: Rule; products: Product[]; pending: boolean; error?: string; close: () => void; save: (rule: Rule) => void;
}) {
  const [rule, setRule] = useState(initial);
  const change = (values: Partial<Rule>) => setRule(current => ({ ...current, ...values }));
  const carousel = rule.kind === 'catalog';
  const catalog = carousel || rule.kind === 'list';
  const eligible = products.filter(product => !carousel || product.image_url || product.image_path);
  const selected = (rule.product_ids || []).flatMap(id => eligible.filter(p => p.id === id));
  const visible = rule.latest ? eligible.slice(0, 10) : selected;
  const [, label, field] = kinds[rule.kind];
  const choices = rule.choices || [];
  const ready = (rule.kind !== 'choices' || choices.length >= 2 && choices.every(c => c.title.trim() && c.reply.trim()))
    && !!rule.keyword.trim() && !!rule.body.trim() && (!label || !!rule.label.trim()) && (!field || !!rule.value.trim())
    && (!catalog || visible.length >= (carousel ? 2 : 1));
  return <Dialog open fullWidth maxWidth="sm" sx={{ '& .MuiDialog-paper': { m: { xs: 1.5, sm: 4 }, width: { xs: 'calc(100% - 24px)', sm: 'calc(100% - 64px)' } } }} onClose={pending ? undefined : close} aria-labelledby="rule-editor-title">
    <DialogTitle id="rule-editor-title">{initial.keyword ? 'Edit aturan' : 'Tambah aturan'}</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 1 }}>
        <TextField autoFocus label="Kata kunci" value={rule.keyword} onChange={e => change({ keyword: e.target.value })}
          placeholder="Misalnya, lihat katalog" helperText="Cocok persis. Huruf besar dan kecil dianggap sama." slotProps={{ htmlInput: { maxLength: 80 } }} />
        <TextField select label="Jenis balasan" value={rule.kind} onChange={e => {
          const kind = e.target.value as Kind;
          change({ kind, label: kinds[kind][1], value: '', latest: true, product_ids: [],
            choices: kind === 'choices' ? [{ title: '', reply: '' }, { title: '', reply: '' }] : undefined });
        }}>{Object.entries(kinds).map(([key, [name]]) => <MenuItem key={key} value={key}>{name}</MenuItem>)}</TextField>
        <TextField multiline minRows={2} maxRows={5} label="Pesan" value={rule.body} onChange={e => change({ body: e.target.value })}
          slotProps={{ htmlInput: { maxLength: 800 } }} placeholder={catalog ? 'Pilih produk untuk melihat detailnya.' : 'Tulis pesan singkat.'} />
        {label && <TextField label="Nama tombol" value={rule.label} onChange={e => change({ label: e.target.value })} slotProps={{ htmlInput: { maxLength: 20 } }} />}
        {field && <TextField label={field} value={rule.value} onChange={e => change({ value: e.target.value })}
          helperText={rule.kind === 'copy' ? 'Jangan gunakan kata sandi, OTP, atau kode pribadi.' : undefined} />}
        {rule.kind === 'choices' && <>
          {choices.map((item, i) => <Stack key={i} spacing={1.5}>
            <Stack direction="row" sx={{ alignItems: 'center', gap: 1 }}>
              <TextField fullWidth size="small" label={'Pilihan ' + (i + 1)} value={item.title} slotProps={{ htmlInput: { maxLength: 24 } }}
                onChange={e => change({ choices: choices.map((c, n) => n === i ? { ...c, title: e.target.value } : c) })} />
              {choices.length > 2 && <IconButton aria-label={'Hapus pilihan ' + (i + 1)} onClick={() => change({ choices: choices.filter((_, n) => n !== i) })}><DeleteIcon /></IconButton>}
            </Stack>
            <TextField fullWidth size="small" multiline maxRows={5} label={'Jawaban ' + (i + 1)} value={item.reply} slotProps={{ htmlInput: { maxLength: 800 } }}
              onChange={e => change({ choices: choices.map((c, n) => n === i ? { ...c, reply: e.target.value } : c) })} />
          </Stack>)}
          {choices.length < 10 && <Button startIcon={<AddIcon />} onClick={() => change({ choices: [...choices, { title: '', reply: '' }] })}>Tambah pilihan</Button>}
        </>}
        {catalog && <Box>
          <FormControlLabel control={<Checkbox checked={rule.latest} onChange={(_, latest) => change({ latest })} />} label="Otomatis gunakan 10 produk terbaru" />
          {!rule.latest && <Autocomplete multiple options={eligible} value={selected} getOptionLabel={p => p.name} filterSelectedOptions
            getOptionDisabled={() => selected.length >= 10} noOptionsText="Tidak ada produk lain"
            onChange={(_, items) => change({ product_ids: items.map(p => p.id) })}
            renderInput={params => <TextField {...params} label="Pilih produk" />} sx={{ my: 1 }} />}
          <Typography variant="body2" color="text.secondary">{carousel ? 'Pilih 2–10 produk berfoto. Jika foto gagal dimuat, katalog dikirim sebagai teks.' : 'Pilih 1–10 produk. Pelanggan bisa meminta detail produk.'}</Typography>
          <Stack direction="row" spacing={1} sx={{ overflowX: 'auto', pt: 1.5 }}>
            {visible.map(product => <Paper variant="outlined" key={product.id} sx={{ width: 138, flexShrink: 0, p: 1.25, borderRadius: 2 }}>
              {carousel && product.image_url && <Box component="img" alt="" src={product.image_url} sx={{ width: '100%', height: 82, objectFit: 'contain' }} />}
              <Typography noWrap variant="body2" sx={{ fontWeight: 600 }}>{product.name}</Typography>
              <Typography noWrap variant="body2" color="text.secondary">{product.price}</Typography>
            </Paper>)}
          </Stack>
        </Box>}
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </DialogContent>
    <DialogActions><Button disabled={pending} onClick={close}>Batal</Button><Button variant="contained" disabled={!ready || pending}
      onClick={() => save({ ...rule, product_ids: rule.latest ? [] : selected.map(p => p.id) })}>Simpan aturan</Button></DialogActions>
  </Dialog>;
}

export default function InteractiveReplies({ agentId, products }: { agentId: number; products: Product[] }) {
  const [editing, setEditing] = useState<number | null>(null);
  const queryKey = ['interactive-replies', agentId];
  const path = '/agents/' + agentId + '/interactive-replies';
  const client = useQueryClient();
  const query = useQuery({ queryKey, queryFn: async ({ signal }) => (await api.get<{ data: Settings }>(path, { signal })).data.data });
  const mutation = useMutation({
    mutationFn: async (body: Settings) => (await api.put<{ data: Settings }>(path, body)).data.data,
    onSuccess: data => { client.setQueryData(queryKey, data); setEditing(null); swalToast('Aturan tersimpan', 'success'); },
  });
  if (query.isLoading) return <CircularProgress size={24} />;
  if (!query.data) return <Alert severity="error" action={<Button onClick={() => void query.refetch()}>Coba lagi</Button>}>Aturan belum bisa dimuat.</Alert>;
  const { rules, enabled } = query.data;
  const error = mutation.isError ? (isAxiosError(mutation.error) && mutation.error.response?.data?.error) || 'Aturan gagal disimpan.' : '';
  const edit = (index: number | null) => { mutation.reset(); setEditing(index); };
  const remove = async (index: number) => {
    if (await swalConfirm('Hapus aturan “' + rules[index].keyword + '”?')) {
      mutation.mutate({ enabled: enabled && rules.length > 1, rules: rules.filter((_, i) => i !== index) });
    }
  };
  return <Stack spacing={2} sx={{ maxWidth: 920 }}>
    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
      <Stack direction="row" sx={{ alignItems: 'center', gap: 2 }}>
        <Box sx={{ flex: 1 }}><Typography variant="h6">Balasan interaktif</Typography>
          <Typography variant="body2" color="text.secondary">Berlaku saat AI aktif dan chat tidak sedang ditangani CS. Alur dan balasan otomatis yang cocok didahulukan.</Typography>
        </Box>
        <Switch checked={enabled} slotProps={{ input: { 'aria-label': 'Aktifkan balasan interaktif' } }} disabled={mutation.isPending || !rules.length}
          onChange={(_, value) => mutation.mutate({ enabled: value, rules })} />
      </Stack>
      <Divider sx={{ my: 2 }} />
      {!rules.length && <Typography variant="body2" sx={{ mb: 2 }}>Tambahkan aturan pertama, lalu aktifkan balasan di atas.</Typography>}
      {rules.map((rule, i) => <Stack key={rule.keyword} direction="row" sx={{ gap: 1, alignItems: 'center', mb: 2 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}><Typography sx={{ fontWeight: 600 }} noWrap>{rule.keyword}</Typography>
          <Typography variant="body2" color="text.secondary" noWrap>{rule.body}</Typography>
          <Chip size="small" sx={{ mt: .5 }} label={kinds[rule.kind][0]} />
        </Box>
        <IconButton disabled={mutation.isPending} aria-label={'Edit ' + rule.keyword} onClick={() => edit(i)}><EditIcon /></IconButton>
        <IconButton disabled={mutation.isPending} aria-label={'Hapus ' + rule.keyword} onClick={() => void remove(i)}><DeleteIcon /></IconButton>
      </Stack>)}
      <Button startIcon={<AddIcon />} variant="outlined" disabled={mutation.isPending || rules.length >= 20} onClick={() => edit(rules.length)}>Tambah aturan</Button>
    </Paper>
    <Typography variant="body2" color="text.secondary">Coba kata kunci di simulasi AI untuk melihat versi teks. Dukungan tombol dan carousel bergantung pada WhatsApp penerima.</Typography>
    {editing === null && error && <Alert severity="error">{error}</Alert>}
    {editing !== null && <RuleEditor products={products} initial={rules[editing] || blank} pending={mutation.isPending} error={error} close={() => edit(null)}
      save={rule => { const next = [...rules]; next[editing] = rule; mutation.mutate({ enabled, rules: next }); }} />}
  </Stack>;
}
