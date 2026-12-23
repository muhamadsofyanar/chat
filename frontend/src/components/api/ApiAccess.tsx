// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Box, Button, Chip, IconButton, Paper, Stack, TextField, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import CopyIcon from '@mui/icons-material/ContentCopyOutlined';
import SendIcon from '@mui/icons-material/SendOutlined';
import LinkIcon from '@mui/icons-material/LinkRounded';
import RefreshIcon from '@mui/icons-material/RefreshRounded';
import CheckIcon from '@mui/icons-material/CheckCircleOutlined';
import { isAxiosError } from 'axios';
import { useRevokeApiKey, useRotateApiKey, useTestApiMessage } from '../../hooks';
import { isValidPhone, normalizePhone } from '../../services/phone';
import { swalToast } from '../../services/swal';
import type { ApiSettings } from '../../types';
import WorkspaceIllustration from '../common/WorkspaceIllustration';
import { ApiExamples, CodeBlock } from './ApiExamples';
import IntegrationSection from './IntegrationSection';
import { confirmAction, copyValue } from './actions';
import { getApiBase } from './reference';

const apiBase = getApiBase();
const sample = 'Ini pesan uji dari ChatLoop.';

function TestMessage({ agentId, settings, busy }: { agentId: number; settings: ApiSettings; busy: boolean }) {
  const [number, setNumber] = useState('');
  const [text, setText] = useState(sample);
  const [details, setDetails] = useState(false);
  const test = useTestApiMessage(agentId);
  const ready = settings.connected && settings.has_key;
  const to = normalizePhone(number);
  const valid = isValidPhone(to);
  const error = isAxiosError(test.error) ? test.error.response?.data : undefined;
  const sent = test.data?.status === 'sent';
  const reset = () => { test.reset(); setDetails(false); };

  const send = async () => {
    if (!ready || !valid || !text.trim() || test.isPending || busy) return;
    if (!await confirmAction('Kirim pesan uji?', 'Pesan WhatsApp akan dikirim ke +' + to + '.', 'Kirim')) return;
    reset();
    test.mutate({ to, text: text.trim() }, {
      onSuccess: result => {
        if (result.status === 'sent') {
          setNumber('');
          setText(sample);
        }
      },
    });
  };

  return <IntegrationSection id="api-test" key={String(ready)} icon={<SendIcon />} title="Uji kirim pesan" open={ready}
    disabled={!ready} hint={!settings.connected ? 'Hubungkan WhatsApp untuk mengirim.' : !settings.has_key ? 'Tersedia setelah kunci dibuat.' : undefined}>
    <Stack spacing={1.5}>
      <Box sx={{ display: 'grid', gap: 1.5, alignItems: 'start',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(155px, 1fr) minmax(0, 1.7fr) auto' } }}>
        <TextField size="small" fullWidth type="tel" label="Nomor tujuan" placeholder="Contoh 081234567890" autoComplete="off"
          value={number} disabled={busy || test.isPending} onChange={e => { setNumber(e.target.value); reset(); }}
          error={!!number.trim() && !valid} helperText={number.trim() && !valid ? 'Masukkan 7–15 digit dengan kode negara.' : 'Gunakan nomor Anda sendiri.'} />
        <TextField size="small" fullWidth multiline maxRows={4} sx={{ '& .MuiOutlinedInput-multiline, & .MuiInputBase-multiline': { py: '9px' } }} label="Pesan uji" value={text}
          disabled={busy || test.isPending} onChange={e => { setText(e.target.value); reset(); }} />
        <Button variant="contained" onClick={send} disabled={!valid || !text.trim() || busy || test.isPending}
          sx={{ minHeight: 40 }}>{test.isPending ? 'Mengirim…' : 'Kirim pesan uji'}</Button>
      </Box>
      {(test.isSuccess || test.isError) && <Box>
        <Stack direction="row" sx={{ alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          {sent && <CheckIcon fontSize="small" color="success" />}
          <Typography role="status" variant="body2" color={sent ? 'success.main' : 'error.main'}>
            {sent ? 'Pesan uji terkirim ke +' + test.data?.to + '.' : error?.error || 'Hasil belum pasti. Periksa WhatsApp sebelum mengirim lagi.'}
          </Typography>
          {(test.data || error) && <Button size="small" onClick={() => setDetails(!details)} aria-expanded={details}>
            {details ? 'Tutup detail' : 'Lihat detail'}
          </Button>}
        </Stack>
        {details && <CodeBlock value={JSON.stringify(test.data || error, null, 2)} />}
      </Box>}
    </Stack>
  </IntegrationSection>;
}

export default function ApiAccess({ agentId, settings, onCreated }: {
  agentId: number; settings: ApiSettings; onCreated: (value: string) => void;
}) {
  const rotate = useRotateApiKey(agentId, onCreated);
  const revoke = useRevokeApiKey(agentId);
  const active = settings.has_key;
  const busy = rotate.isPending || revoke.isPending;

  const createKey = async () => {
    if (busy || (active && !await confirmAction('Ganti kunci API?', 'Kunci lama langsung berhenti berfungsi.', 'Ganti kunci'))) return;
    rotate.mutate(!active, {
      onError: error => swalToast(isAxiosError(error) && error.response?.status === 412
        ? 'Kunci sudah dibuat. Periksa kembali.' : 'Kunci API belum bisa dibuat.', 'error'),
    });
  };

  const removeKey = async () => {
    if (busy || !await confirmAction('Cabut kunci API?', 'Aplikasi yang memakai kunci ini akan kehilangan akses.', 'Cabut kunci')) return;
    revoke.mutate(undefined, {
      onSuccess: () => swalToast('Kunci API dicabut.'),
      onError: () => swalToast('Kunci API belum bisa dicabut.', 'error'),
    });
  };

  return <Stack spacing={2} useFlexGap>
    <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1,
        p: { xs: 2, sm: 3 }, bgcolor: 'var(--color-surface-muted)' }}>
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
            <Typography component="h2" sx={{ fontSize: { xs: 20, sm: 22 }, lineHeight: 1.3 }}>Kunci API</Typography>
            {active && <Chip color="success" label="Aktif" />}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: .75, overflowWrap: 'anywhere',
            fontFamily: active ? 'var(--font-mono)' : undefined }}>
            {active ? settings.key_hint || '•••• ••••' : 'Hubungkan aplikasi Anda ke nomor WhatsApp ini.'}
          </Typography>
          <Stack direction="row" sx={{ mt: 2, alignItems: 'center', flexWrap: 'wrap', gap: .5,
            '& .MuiButton-root': { px: { xs: 1.75, sm: 2.5 } } }}>
            <Button variant={active ? 'outlined' : 'contained'} startIcon={active ? <RefreshIcon /> : <AddIcon />}
              onClick={createKey} disabled={busy} aria-haspopup="dialog">
              {rotate.isPending ? 'Membuat…' : active ? 'Ganti kunci' : 'Buat kunci API'}
            </Button>
            {active && <Button color="error" onClick={removeKey} disabled={busy}>{revoke.isPending ? 'Mencabut…' : 'Cabut'}</Button>}
          </Stack>
        </Box>
        <Box sx={{ width: { xs: 98, sm: 195 }, mr: { sm: 1 }, flexShrink: 0, lineHeight: 0,
          '@media (max-width: 359px)': { display: 'none' }, ...(active && { display: { xs: 'none', sm: 'block' } }) }}>
          <WorkspaceIllustration kind="api" size={195} />
        </Box>
      </Stack>
      <Stack direction="row" sx={{ px: { xs: 2, sm: 3 }, py: 2, gap: 1.5, alignItems: 'center' }}>
        <LinkIcon sx={{ color: 'text.secondary', display: { xs: 'none', sm: 'block' } }} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography component="h3" variant="body2" sx={{ fontWeight: 500 }}>Base URL</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ fontFamily: 'var(--font-mono)', fontSize: { xs: 12, sm: 13 }, userSelect: 'all', overflowWrap: 'anywhere' }}>
            {apiBase}
          </Typography>
        </Box>
        <Tooltip title="Salin Base URL">
          <IconButton aria-label="Salin Base URL" onClick={() => copyValue(apiBase, 'Base URL disalin.')}><CopyIcon fontSize="small" /></IconButton>
        </Tooltip>
      </Stack>
    </Paper>
    <TestMessage key={active ? settings.key_hint : 'no-key'} agentId={agentId} settings={settings} busy={busy} />
    <ApiExamples />
  </Stack>;
}
