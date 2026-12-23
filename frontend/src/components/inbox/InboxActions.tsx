// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useLocationFields } from './useLocationFields';
import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material';
import InboxDialog from './InboxDialog';
import PollIcon from '@mui/icons-material/PollOutlined';
import PlaceIcon from '@mui/icons-material/LocationOnOutlined';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import { useChangeMessage, useSendMessage } from '../../hooks';
import { swalToast } from '../../services/swal';
import type { ChatMsg, Contact, InboxExtra, InboxSendResult } from '../../types';
import type { MessageChange } from './messageTools';
import ForwardTextDialog from './ForwardTextDialog';

function issue(error: unknown) {
  return isAxiosError(error) && error.response?.data?.error || 'Belum terkonfirmasi. Periksa WhatsApp sebelum mencoba lagi.';
}

function report(result: InboxSendResult) {
  if (result.recorded === false || result.warning) swalToast(result.warning || 'WhatsApp menerima pesan. Riwayat belum diperbarui.', 'warning');
}

export function ExtraMessageDialog({ agentId, sender, name, kind, disabled, close }: {
  agentId: number; sender: string; name: string; kind: 'location' | 'poll'; disabled: string; close: () => void;
}) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [multiple, setMultiple] = useState(false);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const sending = useRef(false);
  const send = useSendMessage(agentId);
  const { fields, location, finding } = useLocationFields(send.isPending);
  const cleaned = options.map(o => o.trim());
  const duplicate = new Set(cleaned.filter(Boolean).map(s => s.toLowerCase())).size < cleaned.filter(Boolean).length;
  let payload: InboxExtra | undefined;
  if (kind === 'poll' && question.trim() && !duplicate && cleaned.every(Boolean)) {
    payload = { poll: { question: question.trim(), options: cleaned, multiple } };
  } else if (kind === 'location' && location) {
    payload = { location };
  }
  const submit = async () => {
    if (!payload || disabled || sending.current || uncertain) return;
    sending.current = true; setError('');
    try {
      report(await send.mutateAsync({ to: sender, ...payload }));
      close();
    } catch (err) {
      setError(issue(err));
      setUncertain(!isAxiosError(err) || !err.response || err.response.status >= 500 || err.response.status === 409);
    } finally { sending.current = false; }
  };
  return <InboxDialog title={kind === 'poll' ? 'Buat polling' : 'Kirim lokasi'}
    subtitle={'Kepada ' + name} icon={kind === 'poll' ? <PollIcon /> : <PlaceIcon />} busy={send.isPending} onClose={close}
    actions={<>
      <Button onClick={close} disabled={send.isPending}>{uncertain ? 'Tutup' : 'Batal'}</Button>
      <Button variant="contained" onClick={() => void submit()} disabled={!payload || finding || !!disabled || send.isPending || uncertain}>
        {send.isPending ? 'Mengirim…' : 'Kirim'}
      </Button>
    </>}>
      <Stack spacing={2}>
        {kind === 'poll' ? <>
          <TextField autoFocus multiline maxRows={4} label="Pertanyaan" placeholder="Tulis pertanyaan" value={question} onChange={e => setQuestion(e.target.value)} slotProps={{ htmlInput: { maxLength: 255 } }} />
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography sx={{ fontWeight: 500, fontSize: 14 }}>Pilihan jawaban</Typography>
            <Typography variant="caption" color="text.secondary">{options.length}/12</Typography>
          </Stack>
          {options.map((option, i) => <Stack direction="row" key={i} sx={{ alignItems: 'center', gap: .5 }}>
            <TextField fullWidth size="small" label={'Pilihan ' + (i + 1)} value={option} slotProps={{ htmlInput: { maxLength: 100 } }}
              onChange={e => setOptions(options.map((o, n) => n === i ? e.target.value : o))} />
            {options.length > 2 && <IconButton aria-label={'Hapus pilihan ' + (i + 1)} onClick={() => setOptions(options.filter((_, n) => n !== i))}><CloseIcon fontSize="small" /></IconButton>}
          </Stack>)}
          {duplicate && <Typography color="error" variant="body2">Setiap pilihan harus berbeda.</Typography>}
          {options.length < 12 && <Button sx={{ alignSelf: 'flex-start', pl: 1, pr: 1.5, borderRadius: '24px' }} startIcon={<AddIcon />} onClick={() => setOptions([...options, ''])}>Tambah pilihan</Button>}
          <FormControlLabel sx={{ m: 0, pr: 1, py: .5, borderRadius: '14px', bgcolor: 'var(--workspace-search)', '& .MuiFormControlLabel-label': { fontSize: 14 } }}
            control={<Checkbox checked={multiple} onChange={(_, value) => setMultiple(value)} />} label="Izinkan beberapa pilihan" />
        </> : <>
          {fields}
          <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Hanya titik ini yang dibagikan saat Anda menekan Kirim.</Typography>
        </>}
        {(disabled || error) && <Alert severity="warning">{disabled || error}</Alert>}
      </Stack>
  </InboxDialog>;
}

export function ChangeMessageDialog({ agentId, sender, request, close, onEdited, disabled }: {
  agentId: number; sender: string; request: MessageChange; close: () => void; onEdited: (text: string, at: string) => void; disabled: string;
}) {
  const { message, action } = request;
  const [text, setText] = useState(message.reply);
  const [days, setDays] = useState(7);
  const change = useChangeMessage(agentId);
  const title = action === 'edit' ? 'Edit pesan' : action === 'pin' ? 'Sematkan pesan' : 'Lepas sematan';
  const submit = async () => {
    if (disabled || !message.wa_msg_id || change.isPending) return;
    const target = { id: message.wa_msg_id, to: sender };
    try {
      const result = await change.mutateAsync(action === 'edit' ? { ...target, action, original: message.reply, text: text.trim() }
        : { ...target, action: 'pin', days: action === 'pin' ? days : 0 });
      if (action === 'edit' && result.edited_at) onEdited(text.trim(), result.edited_at);
      close();
    } catch { /* Keep the failure and original text visible until dismissed. */ }
  };
  return <Dialog open sx={{ '& .MuiDialog-paper': { m: { xs: 1.5, sm: 4 }, width: { xs: 'calc(100% - 24px)', sm: 'calc(100% - 64px)' } } }} fullWidth maxWidth="xs" onClose={change.isPending ? undefined : close} aria-labelledby="change-title">
    <DialogTitle id="change-title">{title}</DialogTitle>
    <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
      {action === 'edit' ? <TextField label="Pesan" multiline autoFocus minRows={2} maxRows={10} value={text} slotProps={{ htmlInput: { maxLength: 65536 } }}
        onChange={e => setText(e.target.value)} /> : <>
        <Typography variant="body2" noWrap>{message.message || message.reply || message.file_name || 'Lampiran'}</Typography>
        {action === 'pin' && <TextField select label="Durasi" value={days} onChange={e => setDays(Number(e.target.value))}>
          <MenuItem value={1}>24 jam</MenuItem><MenuItem value={7}>7 hari</MenuItem><MenuItem value={30}>30 hari</MenuItem>
        </TextField>}
        <Typography variant="body2" color="text.secondary">Perubahan sematan terlihat oleh semua peserta chat.</Typography>
      </>}
      {(disabled || change.isError) && <Alert severity="warning">{disabled || issue(change.error)}</Alert>}
    </Stack></DialogContent>
    <DialogActions><Button disabled={change.isPending} onClick={close}>Batal</Button>
      <Button variant="contained" disabled={!!disabled || change.isPending || change.isError || (action === 'edit' && (!text.trim() || text.trim() === message.reply))}
        onClick={() => void submit()}>{action === 'edit' ? 'Simpan' : action === 'pin' ? 'Sematkan' : 'Lepas'}</Button></DialogActions>
  </Dialog>;
}

export function RelayDialog({ agentId, sender, messages, contacts, unavailable, close }: {
  agentId: number; sender: string; messages: ChatMsg[]; contacts: Contact[]; unavailable: string; close: (sent: number) => void;
}) {
  const [target, setTarget] = useState<Contact>();
  const [done, setDone] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const submitting = useRef(false);
  const send = useSendMessage(agentId);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  if (!target) return <ForwardTextDialog contacts={contacts} drafts={new Map()} sender={sender} nativeCount={messages.length} onSelect={setTarget} onClose={() => close(0)} />;
  const blocked = unavailable || (!contacts.some(c => c.sender === target.sender && !c.read_only) ? 'Chat tujuan tidak tersedia.' : '');
  const confirm = async () => {
    if (submitting.current || error || blocked) return;
    submitting.current = true;
    setBusy(true);
    try {
      for (const [i, m] of messages.entries()) {
        if (!alive.current) return;
        const result = await send.mutateAsync({ to: target.sender, forward: { sender, message_id: m.wa_msg_id || '', edited_at: m.edited_at } });
        report(result);
        setDone(i + 1);
      }
      if (alive.current) { swalToast('Pesan diteruskan', 'success'); close(messages.length); }
    } catch (err) { setError(issue(err)); }
    finally { setBusy(false); }
  };
  return <Dialog open sx={{ '& .MuiDialog-paper': { m: { xs: 1.5, sm: 4 }, width: { xs: 'calc(100% - 24px)', sm: 'calc(100% - 64px)' } } }} fullWidth maxWidth="xs" onClose={busy ? undefined : () => close(done)} aria-labelledby="relay-title">
    <DialogTitle id="relay-title">Teruskan {messages.length} pesan?</DialogTitle>
    <DialogContent>
      <Typography sx={{ fontWeight: 600 }}>{target.name || target.sender}</Typography>
      <Typography variant="body2" color="text.secondary">{target.is_group ? 'Semua anggota grup akan menerima pesan ini.' : '+' + target.sender}</Typography>
      <Stack sx={{ my: 2, maxHeight: '34dvh', overflowY: 'auto' }} spacing={.75}>
        {messages.map(m => <Typography key={m.id} variant="body2" noWrap sx={{ p: 1, bgcolor: 'action.hover', borderRadius: 1 }}>
          {m.file_name || m.message || m.reply || m.media_type}
        </Typography>)}
      </Stack>
      {(busy || error) && <Typography role="status" variant="body2">{done} dari {messages.length} pesan terkonfirmasi.</Typography>}
      {(error || blocked) && <Alert severity="warning">{error || blocked}</Alert>}
    </DialogContent>
    <DialogActions>
      <Button disabled={busy} onClick={() => close(done)}>{error ? 'Tutup' : 'Batal'}</Button>
      <Button disabled={busy || !!error || !!blocked} onClick={() => void confirm()} variant="contained">Teruskan</Button>
    </DialogActions>
  </Dialog>;
}
