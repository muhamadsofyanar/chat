// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Box, Button, Checkbox, Chip, Divider, FormControlLabel, Paper, Stack, TextField, Typography } from '@mui/material';
import LockIcon from '@mui/icons-material/LockOutlined';
import SendIcon from '@mui/icons-material/SendOutlined';
import ExpandIcon from '@mui/icons-material/ExpandMoreRounded';
import { isAxiosError } from 'axios';
import { useRotateWebhookSecret, useSaveWebhook, useTestWebhook } from '../../hooks';
import { swalToast } from '../../services/swal';
import type { ApiSettings } from '../../types';
import { confirmAction } from './actions';
import { WebhookExamples } from './ApiExamples';

const events = [
  ['message.received', 'Pesan masuk pribadi'],
  ['message.status', 'Status pesan'],
  ['image.analyzed', 'Hasil analisis gambar'],
  ['group.message', 'Pesan masuk grup'],
  ['message.reaction', 'Reaksi emoji pesan'],
  ['message.edited', 'Pesan diedit'],
  ['message.revoked', 'Pesan ditarik'],
  ['poll.vote', 'Suara polling masuk'],
  ['call.offer', 'Panggilan masuk'],
  ['group.participants', 'Perubahan anggota grup'],
  ['device.connected', 'Nomor tersambung'],
  ['device.disconnected', 'Koneksi terputus'],
  ['device.logged_out', 'Perangkat keluar'],
  ['device.temporary_ban', 'Akun dibatasi sementara'],
  ['device.reachout_timelock', 'Batas chat baru berubah'],
] as const;

const defaults = ['message.received', 'message.status', 'image.analyzed'];

// The server also checks the resolved addresses before saving and at delivery.
function webhookHost(value: string) {
  try {
    const url = new URL(value);
    if (!/^https:\/\//i.test(value) || url.username || url.password || value.includes('#')
      || /^(localhost$|127\.|\[::1\]|0\.0\.0\.0$)/i.test(url.hostname)) return '';
    return url.host;
  } catch {
    return '';
  }
}

function report(error: unknown, fallback: string) {
  swalToast(isAxiosError(error) && error.response?.data?.error || fallback, 'error');
}

export default function WebhookSettings({ agentId, settings, onCreated }: {
  agentId: number; settings: ApiSettings; onCreated: (value: string) => void;
}) {
  const save = useSaveWebhook(agentId, onCreated);
  const rotate = useRotateWebhookSecret(agentId, onCreated);
  const test = useTestWebhook(agentId);
  const [draftUrl, setDraftUrl] = useState<string>();
  const [draftEvents, setDraftEvents] = useState<string[]>();
  const [expanded, setExpanded] = useState(false);
  const url = settings.webhook_url || '';
  const target = (draftUrl ?? url).trim();
  const host = webhookHost(target);
  const editing = draftUrl !== undefined;
  const saved = settings.webhook_events ?? defaults;
  const selected = draftEvents ?? saved;
  const extraCount = selected.filter(event => !defaults.includes(event)).length;
  const dirty = target !== url || selected.length !== saved.length || selected.some(event => !saved.includes(event));
  const busy = save.isPending || rotate.isPending || test.isPending;
  const reset = () => { setDraftUrl(undefined); setDraftEvents(undefined); setExpanded(false); };

  const store = async (disable = false) => {
    if (busy || (!disable && (!dirty || !host || !selected.length))) return;
    if (disable) {
      if (!await confirmAction('Nonaktifkan webhook?', 'Notifikasi ke aplikasi Anda akan berhenti.', 'Nonaktifkan')) return;
    } else if (url !== target && !await confirmAction(url ? 'Ganti tujuan webhook?' : 'Aktifkan webhook?',
      'Notifikasi yang dipilih akan dikirim ke ' + host + '.', url ? 'Ganti tujuan' : 'Aktifkan')) return;
    try {
      const newSecret = await save.mutateAsync({ webhook_url: disable ? '' : target, webhook_events: disable ? saved : selected });
      reset();
      if (!newSecret) swalToast(disable ? 'Webhook dinonaktifkan.' : 'Webhook tersimpan.');
    } catch (error) {
      report(error, 'Webhook belum bisa disimpan.');
    } finally {
      save.reset();
    }
  };

  const renew = async () => {
    if (!await confirmAction('Ganti secret webhook?', 'Perbarui secret di server penerima setelah menggantinya.', 'Ganti secret')) return;
    rotate.mutate(undefined, { onError: () => swalToast('Secret belum bisa diganti.', 'error') });
  };

  const sendTest = async () => {
    if (busy || !host || dirty || editing) return;
    if (!await confirmAction('Kirim uji webhook?', 'Data uji dan nomor WhatsApp akan dikirim ke ' + host + '.', 'Kirim')) return;
    test.mutate(undefined, {
      onSuccess: result => swalToast('Uji webhook diterima (HTTP ' + result.http_status + ').'),
      onError: error => report(error, 'Uji webhook gagal. Periksa Aktivitas.'),
    });
  };

  return <Stack spacing={2} useFlexGap>
    <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
      <Stack spacing={2.5} sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack direction="row" sx={{ alignItems: 'center', gap: 1.5, justifyContent: 'space-between' }}>
          <Typography component="h2" sx={{ fontSize: { xs: 18, sm: 20 }, lineHeight: 1.3 }}>Notifikasi webhook</Typography>
          <Chip color={url ? 'success' : 'default'} label={url ? 'Aktif' : 'Nonaktif'} />
        </Stack>
        {url && !editing ? (
          <Stack direction="row" sx={{ gap: 1, alignItems: 'center', p: 1, pl: 2, borderRadius: '12px', bgcolor: 'var(--color-surface-muted)' }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="caption">URL webhook</Typography>
              <Typography variant="body2" color={host ? 'text.primary' : 'warning.main'} sx={{ overflowWrap: 'anywhere' }}>
                {host ? 'https://' + host + '/••••' : 'Perbarui ke URL HTTPS publik.'}
              </Typography>
            </Box>
            <Button onClick={() => setDraftUrl(url)} disabled={busy}>Edit URL</Button>
          </Stack>
        ) : <TextField fullWidth type="url" size="small" label="URL webhook" autoComplete="off"
          placeholder="https://contoh.com/webhook" value={draftUrl ?? url} disabled={busy}
          error={!!target && !host} onChange={e => setDraftUrl(e.target.value)}
          helperText={target && !host ? 'Gunakan URL HTTPS publik tanpa kredensial atau fragmen.' : 'Alamat HTTPS publik penerima notifikasi.'} />}
        <Box component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
          <Typography component="legend" variant="body2" sx={{ fontWeight: 500, mb: .75, p: 0 }}>Jenis notifikasi</Typography>
          <Box id="api-events" sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }, columnGap: 2 }}>
            {events.filter(([event]) => expanded || defaults.includes(event)).map(([event, label]) => <FormControlLabel key={event} title={event}
              sx={{ m: 0, ml: -1, minHeight: 42, width: 'fit-content', pr: 1.5, borderRadius: 1, '&:hover': { bgcolor: 'action.hover' } }}
              control={<Checkbox size="small" disabled={busy} checked={selected.includes(event)}
                onChange={(_, checked) => setDraftEvents(checked ? [...selected, event] : selected.filter(item => item !== event))} />}
              label={label} />)}
          </Box>
          <Button size="small" aria-expanded={expanded} aria-controls="api-events" onClick={() => setExpanded(!expanded)}
            sx={{ ml: -1.5, mt: .5, minHeight: 40 }} endIcon={<ExpandIcon sx={{ transform: expanded ? 'rotate(180deg)' : undefined }} />}>
            {expanded ? 'Tampilkan lebih sedikit' : extraCount ? 'Notifikasi lainnya (' + extraCount + ' dipilih)' : 'Notifikasi lainnya'}
          </Button>
          {!selected.length && <Typography role="alert" variant="caption" color="error" sx={{ display: 'block' }}>Pilih minimal satu notifikasi.</Typography>}
        </Box>
        {url && settings.has_webhook_secret && <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <LockIcon color="action" fontSize="small" />
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>Secret {settings.webhook_secret_hint}</Typography>
          <Button size="small" onClick={renew} disabled={busy || dirty || editing || !host}>{rotate.isPending ? 'Mengganti…' : 'Ganti secret'}</Button>
        </Stack>}
      </Stack>
      <Divider />
      <Stack direction="row" sx={{ px: { xs: 1.5, sm: 3 }, py: 1.5, flexWrap: 'wrap', alignItems: 'center', gap: 1,
        justifyContent: 'flex-end', '& .MuiButton-root': { px: { xs: 1.5, sm: 2 } } }}>
        {url && !dirty && !editing &&
          <Button color="error" disabled={busy} onClick={() => store(true)} sx={{ mr: 'auto' }}>Nonaktifkan</Button>}
        {(editing || dirty) && <Button onClick={reset} disabled={busy}>Batal</Button>}
        {url && !dirty && !editing ?
          <Button variant="outlined" startIcon={<SendIcon />} onClick={sendTest} disabled={busy || !host}>
            {test.isPending ? 'Mengirim…' : 'Kirim uji'}
          </Button> :
          <Button variant="contained" onClick={() => store()} disabled={!dirty || busy || !host || !selected.length}>
            {save.isPending ? 'Menyimpan…' : 'Simpan webhook'}
          </Button>}
      </Stack>
    </Paper>
    <WebhookExamples />
  </Stack>;
}
