// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { Alert, Box, Button, Checkbox, Chip, FormControlLabel, LinearProgress, ListItemButton, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import TapIcon from '@mui/icons-material/TouchAppOutlined';
import { useSendMessage } from '../../hooks';
import { useDebouncedValue } from '../../useDebouncedValue';
import { swalToast } from '../../services/swal';
import InboxDialog from './InboxDialog';
import { useInboxInfo } from './useInboxTools';
import { inboxPrivacyError } from './useInboxPeer';

type Option = { id: number; title: string; price?: string; revision: string };
const kinds = {
  buttons: ['Tombol jawaban', 'Apa yang ingin Anda tanyakan?'],
  list: ['Daftar produk', 'Produk mana yang ingin Anda lihat?'],
  location: ['Minta lokasi', 'Boleh bagikan titik lokasi pengiriman?'],
};
type Kind = keyof typeof kinds;

export default function InboxInteractiveDialog({ agentId, sender, name, disabled, close }: {
  agentId: number; sender: string; name: string; disabled: string; close: () => void;
}) {
  const [kind, setKind] = useState<Kind>('buttons');
  const [texts, setTexts] = useState<Partial<Record<Kind, string>>>({});
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<Option[]>([]);
  const [textOnly, setTextOnly] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const sending = useRef(false);
  const term = useDebouncedValue(search.trim(), 260);
  const options = useInboxInfo<Option[]>(agentId, 'interactive', { kind, q: term }, kind !== 'location');
  const send = useSendMessage(agentId);
  const busy = send.isPending;
  const limit = kind === 'buttons' ? 3 : 10;
  const body = texts[kind] ?? kinds[kind][1];
  const ready = !!body.trim() && (kind === 'location' || !!chosen.length) && !disabled && !uncertain;
  const toggle = (item: Option) => {
    const rows = chosen.filter(row => row.id !== item.id);
    if (rows.length !== chosen.length) setChosen(rows);
    else if (chosen.length < limit) setChosen([...chosen, item]);
  };
  const submit = async () => {
    if (!ready || sending.current) return;
    sending.current = true;
    try {
      const result = await send.mutateAsync({ to: sender, interactive: { kind, body: body.trim(), text_only: textOnly,
        options: chosen.map(({ id, revision }) => ({ id, revision })) } });
      if (result.warning || result.recorded === false) swalToast(result.warning || 'Periksa riwayat di WhatsApp.', 'warning');
      close();
    } catch (error) {
      setUncertain(!isAxiosError(error) || !error.response || error.response.status >= 500 || error.response.status === 409);
    } finally { sending.current = false; }
  };
  return <InboxDialog title="Pesan interaktif" icon={<TapIcon />} subtitle={'Kepada ' + name} busy={busy} onClose={close}
    actions={<><Button onClick={close} disabled={busy}>{uncertain ? 'Tutup' : 'Batal'}</Button>
      <Button variant="contained" onClick={() => void submit()} disabled={!ready || busy}>{busy ? 'Mengirim…' : 'Kirim'}</Button></>}>
    <Stack spacing={1.75}>
      <TextField select label="Jenis pesan" value={kind} disabled={busy || uncertain} onChange={e => {
        setKind(e.target.value as Kind); setChosen([]); setSearch(''); send.reset();
      }}>
        {Object.entries(kinds).map(([key, item]) => <MenuItem key={key} value={key}>{item[0]}</MenuItem>)}
      </TextField>
      <TextField label="Pesan" multiline maxRows={4} value={body} disabled={busy}
        slotProps={{ htmlInput: { maxLength: 500 } }} onChange={e => setTexts({ ...texts, [kind]: e.target.value })} />
      {kind !== 'location' && <>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="subtitle2">{kind === 'list' ? 'Produk' : 'Pertanyaan terverifikasi'}</Typography>
          <Typography variant="caption" color="text.secondary">{chosen.length} / {limit}</Typography>
        </Stack>
        {!!chosen.length && <Stack direction="row" sx={{ flexWrap: 'wrap', gap: .5 }}>
          {chosen.map((item, i) => <Chip key={item.id} color="primary" variant="outlined" size="small" disabled={busy}
            label={(i + 1) + '. ' + item.title} onDelete={() => toggle(item)} />)}
        </Stack>}
        <TextField size="small" label={kind === 'list' ? 'Cari produk' : 'Cari pertanyaan'} disabled={busy}
          value={search} slotProps={{ htmlInput: { maxLength: 100 } }} onChange={e => setSearch(e.target.value)} />
        <Box sx={{ maxHeight: 200, overflowY: 'auto', overscrollBehavior: 'contain' }}>
          {options.isFetching || term !== search.trim() ? <LinearProgress /> : options.isError ?
            <Alert severity="warning" action={<Button onClick={() => void options.refetch()}>Coba lagi</Button>}>Daftar belum tersedia.</Alert> :
            !options.data?.length ? <Typography variant="body2" color="text.secondary">
              {term ? 'Tidak ada hasil.' : kind === 'list' ? 'Tambahkan produk di menu Produk.' : 'Verifikasi tanya jawab umum di Pengetahuan terlebih dahulu.'}
            </Typography> : options.data.map(row => {
              const active = chosen.some(item => item.id === row.id);
              return <ListItemButton key={row.id} role="checkbox" aria-checked={active} selected={active} onClick={() => toggle(row)}
                disabled={busy || (!active && chosen.length >= limit)} sx={{ p: .75, borderRadius: 3 }}>
                <Checkbox tabIndex={-1} checked={active} disableRipple size="small" sx={{ p: .75, mr: .5, pointerEvents: 'none' }} />
                <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}><Typography variant="body2">{row.title}</Typography>
                  {row.price && <Typography variant="caption" color="text.secondary">{row.price}</Typography>}</Box>
              </ListItemButton>;
            })}
        </Box>
        <Typography variant="caption" color="text.secondary">Pelanggan bisa membalas “Pilihan 1”. Selama CS menangani chat, AI tetap dijeda.</Typography>
      </>}
      <FormControlLabel control={<Switch size="small" checked={textOnly} disabled={busy} onChange={e => setTextOnly(e.target.checked)} />}
        label={kind === 'location' ? 'Kirim permintaan sebagai teks' : 'Kirim sebagai teks bernomor'} />
      {(disabled || send.isError) && <Alert severity="warning">{disabled || inboxPrivacyError(send.error, 'Belum terkonfirmasi. Periksa WhatsApp sebelum mencoba lagi.')}</Alert>}
    </Stack>
  </InboxDialog>;
}
