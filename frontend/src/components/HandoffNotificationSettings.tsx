// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Chip, CircularProgress, Collapse, FormControlLabel, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import api from '../services/api';

type Settings = { enabled: boolean; number: string; dashboard_url: string };
type Notice = { status: string; attempts: number; last_error?: string; sent_at?: string; next_attempt_at?: string };
type Payload = { settings: Settings; latest: Notice | null };

const statusLabels: Record<string, string> = {
  pending: 'Menunggu pengiriman', sending: 'Sedang dikirim', sent: 'Terkirim ke WhatsApp',
  failed: 'Belum berhasil dikirim', cancelled: 'Pengiriman dihentikan',
};

export default function HandoffNotificationSettings({ agentId }: { agentId: number }) {
  const query = useQuery({
    queryKey: ['handoff-notifications', agentId],
    queryFn: async () => (await api.get(`/agents/${agentId}/handoff-notifications`)).data as Payload,
    enabled: agentId > 0,
    refetchInterval: 15000,
  });
  if (query.isError) return <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => void query.refetch()}>Coba lagi</Button>}>Pengaturan notifikasi CS belum bisa dimuat.</Alert>;
  if (!query.data) return <Box sx={{ mb: 2 }}><CircularProgress size={20} aria-label="Memuat notifikasi CS" /></Box>;
  return <SettingsEditor key={agentId} agentId={agentId} data={query.data} />;
}

function SettingsEditor({ agentId, data }: { agentId: number; data: Payload }) {
  const [draft, setDraft] = useState(data.settings);
  const [expanded, setExpanded] = useState(!data.settings.enabled);
  const [saved, setSaved] = useState(false);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: async () => (await api.put(`/agents/${agentId}/handoff-notifications`, draft)).data as { settings: Settings },
    onSuccess: (result) => {
      setDraft(result.settings);
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: ['handoff-notifications', agentId] });
      void queryClient.invalidateQueries({ queryKey: ['conversation', agentId] });
    },
  });
  const change = (patch: Partial<Settings>) => { setDraft(d => ({ ...d, ...patch })); setSaved(false); save.reset(); };
  const error = (save.error as { response?: { data?: { error?: string } } } | null)?.response?.data?.error;
  const notice = data.latest;
  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, mb: 2 }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
          <WhatsAppIcon color="success" />
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Notifikasi WhatsApp CS</Typography>
            <Typography variant="body2" color="text.secondary">Beri tahu CS meskipun dashboard sedang ditutup.</Typography>
          </Box>
        </Stack>
        <Button variant="outlined" onClick={() => setExpanded(v => !v)} aria-expanded={expanded} aria-controls="cs-notification-fields">{expanded ? 'Tutup' : 'Atur'}</Button>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ mt: 1.5, flexWrap: 'wrap', rowGap: 1, alignItems: 'center' }}>
        <Chip size="small" variant="outlined" color={data.settings.enabled ? 'success' : 'default'} label={data.settings.enabled ? `Aktif · +${data.settings.number}` : 'Belum aktif'} />
        {notice && <Typography variant="body2" color={notice.status === 'failed' ? 'error.main' : 'text.secondary'}>
          Terakhir: {statusLabels[notice.status] || 'Status belum tersedia'}{notice.sent_at ? ` · ${new Date(notice.sent_at).toLocaleString('id-ID')}` : ''}
        </Typography>}
      </Stack>
      {data.settings.enabled && <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>AI tidak membalas otomatis ke nomor penerima notifikasi ini. Gunakan nomor lain saat menguji chatbot lewat WhatsApp.</Typography>}
      {notice?.status === 'failed' && <Alert severity="warning" sx={{ mt: 1.5 }}>Notifikasi belum terkirim setelah {notice.attempts} percobaan. Periksa koneksi nomor layanan dan nomor CS. Percakapan tetap tersedia di Butuh CS.</Alert>}
      <Collapse in={expanded}>
        <Stack id="cs-notification-fields" component="form" onSubmit={e => { e.preventDefault(); save.mutate(); }} spacing={2} sx={{ mt: 2.5 }}>
          <FormControlLabel control={<Switch checked={draft.enabled} onChange={e => change({ enabled: e.target.checked })} disabled={save.isPending} />} label="Kirim WhatsApp saat ada pengalihan baru ke CS" />
          <TextField label="Nomor WhatsApp khusus CS" placeholder="+65 8123 4567 atau +62 812…" value={draft.number} onChange={e => change({ number: e.target.value })}
            disabled={save.isPending} required={draft.enabled} slotProps={{ htmlInput: { inputMode: 'tel', maxLength: 32 } }}
            helperText="Sertakan kode negara untuk nomor luar. Gunakan nomor pribadi tim CS, berbeda dari nomor asisten dan nomor untuk menguji chatbot. AI tidak membalas otomatis ke nomor penerima notifikasi aktif." />
          <TextField label="Alamat dashboard untuk tautan Inbox (opsional)" placeholder="https://chat.contoh.id/app" value={draft.dashboard_url} onChange={e => change({ dashboard_url: e.target.value })}
            disabled={save.isPending} slotProps={{ htmlInput: { maxLength: 450 } }}
            helperText="Pakai alamat yang bisa dibuka dari HP CS. Localhost tidak bisa dipakai di HP lain. Kosongkan jika belum tersedia." />
          <Box sx={{ p: 2, bgcolor: 'background.default', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
            <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Yang diterima CS</Typography>
            <Typography variant="body2" color="text.secondary">Nomor pelanggan, pesan terakhir, dan tautan percakapan jika diisi. CS membuka Inbox, lalu mengambil percakapannya. Riwayat dan data layanan tetap tersedia.</Typography>
          </Box>
          <Typography variant="body2" color="text.secondary">Satu notifikasi untuk setiap pengalihan baru. Pengiriman gagal dicoba kembali hingga 6 kali; antrean dihentikan jika percakapan sudah ditangani. Nomor layanan harus terhubung ke WhatsApp.</Typography>
          <Typography variant="body2" color="text.secondary">Menyimpan pengaturan berlaku untuk pengalihan berikutnya. Uji di Simulasi AI tidak mengirim WhatsApp ke CS.</Typography>
          {save.isError && <Alert severity="error">{error || 'Pengaturan belum tersimpan. Coba lagi.'}</Alert>}
          {saved && <Alert severity="success">Pengaturan tersimpan. {draft.enabled ? 'Pengalihan baru akan diberitahukan ke nomor CS ini.' : 'Notifikasi WhatsApp dinonaktifkan.'}</Alert>}
          <Button type="submit" variant="contained" disabled={save.isPending} sx={{ minHeight: 44, alignSelf: { xs: 'stretch', sm: 'flex-start' } }}>{save.isPending ? 'Menyimpan...' : 'Simpan notifikasi'}</Button>
        </Stack>
      </Collapse>
    </Paper>
  );
}
