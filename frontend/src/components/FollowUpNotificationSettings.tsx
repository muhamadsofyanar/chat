// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Collapse, FormControlLabel, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import NotificationsIcon from '@mui/icons-material/NotificationsActiveOutlined';
import api from '../services/api';
import { swalToast } from '../services/swal';
import { followUpError } from '../followUpTasks';
type Settings = { enabled: boolean; number: string; dashboard_url: string };
type Payload = { settings: Settings; latest: { status: string; sent_at?: string } | null };
export default function FollowUpNotificationSettings({ agentId }: { agentId: number }) {
 const query = useQuery({ queryKey: ['follow-up-notifications', agentId], queryFn: async () => (await api.get(`/agents/${agentId}/follow-up-notifications`)).data as Payload, enabled: agentId > 0, refetchInterval: 30000 });
 if (query.isError) return <Alert severity="warning" sx={{ mb: 2 }} action={<Button onClick={() => void query.refetch()}>Coba lagi</Button>}>Pengaturan notifikasi WhatsApp belum bisa dimuat.</Alert>;
 if (!query.data?.settings) return null;
 return <Editor key={agentId} agentId={agentId} data={query.data} />;
}
function Editor({ agentId, data }: { agentId: number; data: Payload }) {
 const [open, setOpen] = useState(false);
 const [draft, setDraft] = useState(data.settings);
 const qc = useQueryClient();
 const save = useMutation({ mutationFn: async () => (await api.put(`/agents/${agentId}/follow-up-notifications`, draft)).data as Payload,
  onSuccess: result => { setDraft(result.settings); void qc.invalidateQueries({ queryKey: ['follow-up-notifications', agentId] }); void qc.invalidateQueries({ queryKey: ['conversation', agentId] }); swalToast('Pengaturan tersimpan. Berlaku untuk jadwal berikutnya.'); },
  onError: error => swalToast(followUpError(error, 'Pengaturan belum tersimpan.'), 'error'),
 });
 return <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: '6px' }}>
  <Stack direction="row" sx={{ alignItems: 'center', gap: 1.5 }}>
   <NotificationsIcon color="primary" />
   <Box sx={{ flex: 1, minWidth: 0 }}><Typography sx={{ fontWeight: 600 }}>Notifikasi WhatsApp tim CS</Typography><Typography variant="body2" color="text.secondary">{data.settings.enabled ? `Aktif · +${data.settings.number}` : 'Opsional, agar tim tahu saat dashboard ditutup.'}</Typography></Box>
   <Button variant="outlined" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Tutup' : 'Atur notifikasi'}</Button>
  </Stack>
  {data.settings.enabled && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>AI tidak membalas otomatis ke nomor penerima notifikasi ini. Gunakan nomor lain saat menguji chatbot lewat WhatsApp.</Typography>}
  {data.latest && <Typography variant="caption" color={['uncertain','sending'].includes(data.latest.status) ? 'warning.main' : 'text.secondary'} sx={{ display: 'block', mt: 1 }}>
   {data.latest.status === 'sent' ? 'Ringkasan terakhir terkirim ke CS.' : data.latest.status === 'cancelled' ? 'Notifikasi terakhir dibatalkan karena tugas atau pengaturan berubah.' : 'Status pengiriman terakhir belum pasti. Periksa WhatsApp CS; aplikasi tidak mengirim ulang otomatis.'}
  </Typography>}
  <Collapse in={open}>
   <Stack component="form" onSubmit={event => { event.preventDefault(); save.mutate(); }} spacing={2} sx={{ mt: 2 }}>
    <FormControlLabel control={<Switch checked={draft.enabled} disabled={save.isPending} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} />} label="Kirim pengingat ke WhatsApp CS" />
    <Typography variant="body2" color="text.secondary">Jika belum ditangani 5 menit setelah jadwal, tim menerima satu ringkasan. Tidak mengirim pesan ke pelanggan.</Typography>
    <TextField label="Nomor WhatsApp khusus tim CS" value={draft.number || ''} required={draft.enabled} disabled={save.isPending} onChange={event => setDraft({ ...draft, number: event.target.value })} placeholder="+65 8123 4567 atau +62 812…" helperText="Sertakan kode negara untuk nomor luar. Nomor pribadi tim, berbeda dari nomor asisten dan nomor untuk menguji chatbot. AI tidak membalas otomatis ke nomor penerima notifikasi aktif." slotProps={{ htmlInput: { maxLength: 32, inputMode: 'tel' } }} />
    <TextField label="Alamat dashboard (opsional)" value={draft.dashboard_url || ''} disabled={save.isPending} onChange={event => setDraft({ ...draft, dashboard_url: event.target.value })} placeholder="https://chat.contoh.id/app" helperText="Gunakan alamat yang dapat dibuka dari HP. Kosongkan jika hanya memakai localhost." slotProps={{ htmlInput: { maxLength: 450 } }} />
    <Typography variant="caption" color="text.secondary">Berlaku untuk waktu pengingat setelah pengaturan disimpan. Nomor layanan harus tersambung. Pengingat di dashboard tetap aktif tanpa pengaturan ini.</Typography>
    <Button type="submit" variant="contained" disabled={save.isPending} sx={{ minHeight: 44, alignSelf: 'flex-start' }}>{save.isPending ? 'Menyimpan...' : 'Simpan notifikasi'}</Button>
   </Stack>
  </Collapse>
 </Paper>;
}
