// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Alert, Button, Divider, FormControlLabel, LinearProgress, Radio, RadioGroup, Stack, Switch, TextField, Typography } from '@mui/material';
import TimerIcon from '@mui/icons-material/TimerOutlined';
import PhoneIcon from '@mui/icons-material/PhoneOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import { swalToast } from '../../services/swal';
import type { ChatMsg } from '../../types';
import InboxDialog from './InboxDialog';
import { useInboxCommand, useInboxInfo } from './useInboxTools';
import { inboxPrivacyError } from './useInboxPeer';

type DialogProps = { agentId: number; close: () => void };
type Rule = { ai_missed?: boolean; reject: boolean; reply_missed: boolean; reply_rejected: boolean; missed_text: string; rejected_text: string };

export function CallRulesDialog({ agentId, close }: DialogProps) {
  const config = useInboxInfo<Rule>(agentId, 'calls', {});
  const save = useInboxCommand<Rule>(agentId, 'calls');
  const [edit, setEdit] = useState<Rule>();
  const rule = edit || config.data;
  const busy = save.isPending;
  const change = (changes: Partial<Rule>) => { if (rule) setEdit({ ...rule, ...changes }); };
  const toggle = (key: 'ai_missed' | 'reject' | 'reply_missed' | 'reply_rejected', label: string) =>
    <FormControlLabel label={label} labelPlacement="start" sx={{ mx: 0, justifyContent: 'space-between', '& .MuiFormControlLabel-label': { fontSize: 14 } }}
      control={<Switch checked={!!rule?.[key]} disabled={busy} onChange={(_, enabled) => {
        if (key === 'ai_missed') change({ ai_missed: enabled });
        if (key === 'reject') change({ reject: enabled, reply_rejected: enabled && !!rule?.reply_rejected });
        if (key === 'reply_missed') change({ reply_missed: enabled, ai_missed: enabled && !!rule?.ai_missed, missed_text: rule?.missed_text || 'Maaf, tadi kami belum sempat menjawab. Ada yang bisa kami bantu lewat chat?' });
        if (key === 'reply_rejected') change({ reply_rejected: enabled, rejected_text: rule?.rejected_text || 'Saat ini kami melayani lewat chat. Silakan tulis pertanyaan Anda di sini.' });
      }} />} />;
  const invalid = !edit || (edit.reply_missed && !edit.missed_text.trim()) || (edit.reply_rejected && !edit.rejected_text.trim());
  return <InboxDialog title="Panggilan WhatsApp" subtitle="Khusus panggilan pribadi di nomor ini" icon={<PhoneIcon />} busy={busy} onClose={close}
    actions={<><Button disabled={busy} onClick={close}>Batal</Button>
      <Button variant="contained" disabled={busy || invalid} onClick={() => edit && save.mutate(edit, { onSuccess: () => { close(); swalToast('Pengaturan panggilan disimpan'); } })}>Simpan</Button></>}>
    <Stack spacing={1.5}>
      {config.isLoading ? <LinearProgress /> : config.isError || !rule ? <Alert severity="warning" action={<Button onClick={() => void config.refetch()}>Coba lagi</Button>}>
        {inboxPrivacyError(config.error, 'Pengaturan tidak tersedia.')}</Alert> : <>
        {toggle('reply_missed', 'Balas panggilan tak terjawab')}
        {rule.reply_missed && <>
          {toggle('ai_missed', 'Sesuaikan dengan chat terakhir lewat AI')}
          {rule.ai_missed && <Typography variant="body2" color="text.secondary">
            Saat jam layanan, AI memilih pertanyaan tentang produk, pesanan, atau kendala. Jika AI nonaktif atau topiknya belum jelas, ChatLoop mengirim pesan di bawah.
          </Typography>}
        <TextField multiline minRows={2} label={rule.ai_missed ? 'Pesan cadangan' : 'Pesan saat tak terjawab'} value={rule.missed_text}
          disabled={busy} onChange={e => change({ missed_text: e.target.value })} slotProps={{ htmlInput: { maxLength: 600 } }} /></>}
        <Divider />
        {toggle('reject', 'Tolak panggilan masuk otomatis')}
        {rule.reject && <>
          <Alert severity="warning">Panggilan pribadi akan langsung ditolak saat ChatLoop terhubung.</Alert>
          {toggle('reply_rejected', 'Kirim pesan setelah ditolak')}
          {rule.reply_rejected && <TextField multiline minRows={2} label="Pesan setelah ditolak" value={rule.rejected_text}
            disabled={busy} onChange={e => change({ rejected_text: e.target.value })} slotProps={{ htmlInput: { maxLength: 600 } }} />}
        </>}
        <Typography variant="body2" color="text.secondary">Maksimal satu balasan panggilan per kontak dalam 24 jam.</Typography>
        {save.isError && <Alert severity="error">{inboxPrivacyError(save.error, 'Pengaturan belum tersimpan.')}</Alert>}
      </>}
    </Stack>
  </InboxDialog>;
}

export function ExpiryDialog({ agentId, sender, name, close }: DialogProps & { sender: string; name: string }) {
  const update = useInboxCommand(agentId, 'expiry');
  const current = useInboxInfo<{ days?: number }>(agentId, 'expiry', { sender });
  const [days, setDays] = useState('');
  return <InboxDialog title="Pesan sementara" subtitle={name} icon={<TimerIcon />} busy={update.isPending} onClose={close}
    actions={<><Button disabled={update.isPending} onClick={close}>Batal</Button>
      <Button variant="contained" disabled={!days || update.isPending} onClick={() => update.mutate({ sender, days: Number(days) },
        { onSuccess: () => { close(); swalToast('Durasi pesan WhatsApp diperbarui'); } })}>Terapkan</Button></>}>
    <Typography variant="body2" color="text.secondary">Atur durasi pesan baru di WhatsApp. Salinan riwayat di ChatLoop disimpan terpisah dan tidak ikut terhapus otomatis.</Typography>
    {current.data?.days !== undefined && <Typography role="status" variant="body2" sx={{ mt: 1 }}>
      Terakhir tersinkron · {current.data.days === 0 ? 'Nonaktif' : current.data.days === 1 ? '24 jam' : current.data.days + ' hari'}
    </Typography>}
    <RadioGroup value={days} onChange={e => setDays(e.target.value)} aria-label="Durasi baru" sx={{ mt: 1 }}>
      {[[1, '24 jam'], [7, '7 hari'], [90, '90 hari'], [0, 'Nonaktif']].map(([value, label]) =>
        <FormControlLabel key={value} value={String(value)} control={<Radio />} label={label} disabled={update.isPending} />)}
    </RadioGroup>
    {update.isError && <Alert severity="error">{inboxPrivacyError(update.error, 'Perubahan belum dikonfirmasi.')}</Alert>}
  </InboxDialog>;
}

export function ForgetDialog({ agentId, message, close, onForgotten }: DialogProps & { message: ChatMsg; onForgotten: () => void }) {
  const del = useInboxCommand(agentId, 'delete-for-me');
  return <InboxDialog title="Hapus untuk saya?" subtitle="Berlaku untuk nomor bersama ini" icon={<DeleteIcon />} busy={del.isPending} onClose={close}
    actions={<><Button disabled={del.isPending} onClick={close}>Batal</Button>
      <Button variant="contained" color="error" disabled={del.isPending} onClick={() => del.mutate({ sender: message.sender, message_id: message.wa_msg_id },
        { onSuccess: () => { onForgotten(); close(); swalToast('Pesan dihapus untuk saya'); } })}>Hapus untuk saya</Button></>}>
    <Typography variant="body2">Pesan hilang dari WhatsApp nomor ini dan Inbox semua CS yang menggunakannya. Lawan chat tetap memiliki salinannya.</Typography>
    {del.isError && <Alert severity="error" sx={{ mt: 1 }}>{inboxPrivacyError(del.error, 'Penghapusan belum dikonfirmasi. Periksa kembali chat.')}</Alert>}
  </InboxDialog>;
}
