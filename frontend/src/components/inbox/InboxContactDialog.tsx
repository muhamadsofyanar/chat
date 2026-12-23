// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useRef, useState } from 'react';
import { Alert, Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { useCrmContacts } from '../../hooks';
import { isValidPhone, normalizePhone } from '../../services/phone';

export type ContactCard = { name: string; number: string };

export default function InboxContactDialog({ agentId, destination, sendUnavailable, onSend, onClose }: {
  agentId: number;
  destination: string;
  sendUnavailable: string;
  onSend: (card: ContactCard) => Promise<void>;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [sending, setSending] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');
  const contacts = useCrmContacts(agentId, search, '', '', 1);
  const digits = normalizePhone(number);
  const valid = !!name.trim() && isValidPhone(digits);
  const send = async () => {
    if (pending.current || sendUnavailable || !valid) return;
    pending.current = true;
    setSending(true);
    setError('');
    try {
      await onSend({ name: name.trim(), number: digits });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Konfirmasi pengiriman belum tersedia. Periksa percakapan sebelum mencoba lagi.');
    } finally { pending.current = false; setSending(false); }
  };
  return <Dialog open fullWidth maxWidth="xs" aria-labelledby="share-contact-title" onClose={sending ? undefined : onClose}>
    <DialogTitle id="share-contact-title">Kirim kartu kontak</DialogTitle>
    <DialogContent><Stack spacing={2} sx={{ pt: 0.75 }}>
      <Typography variant="body2" color="text.secondary">Kirim ke {destination}</Typography>
      <Autocomplete options={contacts.searchPending ? [] : contacts.data?.data || []} filterOptions={options => options}
        getOptionKey={option => option.id} getOptionLabel={option => [option.name, option.number].filter(Boolean).join(' · ')}
        isOptionEqualToValue={(a, b) => a.id === b.id} disabled={sending}
        onInputChange={(_, value, reason) => { if (reason === 'input' || reason === 'clear') setSearch(value); }}
        onChange={(_, value) => { setName(value?.name || ''); setNumber(value?.number || ''); setError(''); }}
        loading={contacts.isFetching || contacts.searchPending} loadingText="Mencari kontak…" noOptionsText="Kontak tidak ditemukan"
        renderInput={params => <TextField {...params} autoFocus label="Cari kontak tersimpan" placeholder="Nama atau nomor" />} />
      {contacts.isError && <Alert severity="warning">Daftar kontak belum bisa dimuat. Anda dapat mengisi kartu secara manual.</Alert>}
      <TextField label="Nama pada kartu" value={name} onChange={e => setName(e.target.value)} disabled={sending} slotProps={{ htmlInput: { maxLength: 128 } }} />
      <TextField label="Nomor pada kartu" type="tel" value={number} onChange={e => setNumber(e.target.value)} disabled={sending}
        error={!!number && !isValidPhone(digits)} helperText={isValidPhone(digits) ? 'Nomor yang dibagikan +' + digits : 'Gunakan kode negara, misalnya +62.'} />
      {sendUnavailable && <Alert severity="warning">{sendUnavailable}</Alert>}
      {error && <Alert severity="warning">{error}</Alert>}
    </Stack></DialogContent>
    <DialogActions><Button disabled={sending} onClick={onClose}>Batal</Button>
      <Button variant="contained" disabled={!valid || !!sendUnavailable || sending} onClick={() => void send()}>{sending ? 'Mengirim…' : 'Kirim kontak'}</Button>
    </DialogActions>
  </Dialog>;
}
