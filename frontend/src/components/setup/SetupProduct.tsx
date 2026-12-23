// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { isAxiosError } from 'axios';
import { Alert, Box, Button, Checkbox, FormControlLabel, Stack, Switch, TextField, Typography } from '@mui/material';
import ChatIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import { useSaveProduct } from '../../hooks';
import type { Product } from '../../types';
import { productQuestion, setupDetails, setupKindsInfo, setupProductData, type SetupKind, type SetupProductDraft } from '../products/productConfig';

type Props = {
  kind: SetupKind;
  agentId: number;
  draft: SetupProductDraft;
  products: Product[];
  onChange: (draft: SetupProductDraft) => void;
  onBack: () => void;
  onSaved: () => void;
  onEdit: (product: Product) => void;
};

export default function SetupProduct({ kind, agentId, draft, products, onChange, onBack, onSaved, onEdit }: Props) {
  const info = setupKindsInfo[kind];
  const save = useSaveProduct(agentId);
  const [error, setError] = useState('');
  const update = (values: Partial<SetupProductDraft>) => { onChange({ ...draft, ...values }); setError(''); };
  const name = draft.name.trim();
  const details = setupDetails(kind, draft);
  const hasFacts = !!(draft.price.trim() || draft.description.trim() || details.length);
  const duplicate = name && products.find(p => p.name.trim().toLowerCase() === name.toLowerCase());
  const ready = !!name && hasFacts && !duplicate;
  const pickup = kind === 'physical' && draft.pickup;
  const question = productQuestion({ product_type: kind, name: name || info.name, price: hasFacts ? draft.price : info.price,
    details_json: JSON.stringify(details) });
  const submit = async () => {
    if (!ready || save.isPending) return;
    setError('');
    try {
      await save.mutateAsync({ fd: setupProductData(kind, draft) });
      onSaved();
    } catch (e) {
      setError((isAxiosError(e) && e.response?.data?.error) || 'Produk belum tersimpan. Coba lagi.');
    }
  };
  return <Stack sx={{ gap: { xs: 1.75, sm: 2.5 }, minWidth: 0 }}>
    <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
      <Typography component="h2" sx={{ fontWeight: 500, fontSize: 20 }}>{info.label}</Typography>
      <Button onClick={onBack} disabled={save.isPending}>Ganti pilihan</Button>
    </Stack>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1.55fr) minmax(260px,1fr)' }, gap: { xs: 2, md: 3 }, alignItems: 'start' }}>
      <Stack sx={{ minWidth: 0, gap: { xs: 2, sm: 2.5 } }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0,1.5fr) minmax(0,1fr)' }, gap: 2 }}>
          <TextField label={kind === 'service' ? 'Nama jasa' : 'Nama produk'} required fullWidth placeholder={info.name}
            autoComplete="off" disabled={save.isPending} value={draft.name} slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 255 } }}
            onChange={e => update({ name: e.target.value })} error={!!duplicate} />
          <TextField label="Harga" fullWidth disabled={save.isPending} placeholder={info.price} value={draft.price}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 64 } }} onChange={e => update({ price: e.target.value })} />
        </Box>
        {duplicate && <Alert severity="warning" action={<Button color="inherit" onClick={() => onEdit(duplicate)}>Edit produk</Button>}>Nama ini sudah ada di katalog.</Alert>}
        <TextField label={info.description} fullWidth multiline minRows={2} maxRows={6} disabled={save.isPending} placeholder={info.example}
          value={draft.description} slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 4000 } }} onChange={e => update({ description: e.target.value })} />
        <Box sx={{ minWidth: 0 }}>
          {kind === 'physical' && <FormControlLabel sx={{ mb: 1 }}
            control={<Checkbox size="small" disabled={save.isPending} checked={draft.pickup} onChange={e => update({ pickup: e.target.checked })} />}
            label={<Typography variant="body2">Hanya ambil di tempat</Typography>} />}
          <TextField label={pickup ? 'Lokasi pengambilan' : info.detail} fullWidth multiline maxRows={5} disabled={save.isPending}
            placeholder={pickup ? 'Cabang Dago, Bandung' : info.detailExample}
            value={pickup ? draft.pickupLocation : draft.detail} slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 2000 } }}
            onChange={e => update(pickup ? { pickupLocation: e.target.value } : { detail: e.target.value })} />
        </Box>
        <Box>
          <FormControlLabel labelPlacement="start" sx={{ m: 0, width: '100%', justifyContent: 'space-between', gap: 1 }}
            label={<Typography sx={{ fontWeight: 500, fontSize: 15 }}>Terima pesanan lewat chat</Typography>}
            control={<Switch checked={draft.checkout} disabled={save.isPending} onChange={e => update({ checkout: e.target.checked })} />} />
          <Typography variant="body2" color="text.secondary" aria-live="polite">
            {draft.checkout ? (pickup ? 'AI meminta jumlah dan nama untuk pengambilan.' : 'AI meminta ' + info.orderFields.toLowerCase() + '.')
              : 'AI hanya menjawab pertanyaan.'}
          </Typography>
        </Box>
      </Stack>
      <Box sx={{ p: { xs: 1.5, sm: 2.5 }, borderRadius: '18px', bgcolor: 'var(--color-surface-muted)', minWidth: 0 }}>
        <Stack direction="row" sx={{ alignItems: 'center', gap: 1 }}>
          <ChatIcon fontSize="small" color="primary" />
          <Typography variant="subtitle2">Contoh pertanyaan</Typography>
        </Stack>
        <Typography component="p" sx={{ px: 1.5, py: 1.25, my: { xs: 1, md: 1.75 }, fontSize: 15, bgcolor: 'background.paper', borderRadius: '4px 16px 16px 16px', overflowWrap: 'anywhere' }}>{question}</Typography>
        <Typography variant="body2" color="text.secondary">{hasFacts ? 'AI memakai data dari katalog produk.' : 'Isi harga atau minimal satu detail.'}</Typography>
        {draft.checkout && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Pesanan masuk ke CS setelah pelanggan setuju.
        </Typography>}
      </Box>
    </Box>
    {error && <Alert severity="error">{error}</Alert>}
    <Stack sx={{ alignItems: { xs: 'stretch', sm: 'flex-end' } }}>
      <Button variant="contained" disabled={!ready || save.isPending} onClick={() => void submit()}>{save.isPending ? 'Menyimpan…' : 'Simpan produk'}</Button>
    </Stack>
  </Stack>;
}
