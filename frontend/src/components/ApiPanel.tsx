// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Chip,
  CircularProgress, Divider, IconButton, Paper, Stack, Tab, Tabs, TextField,
  ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import KeyIcon from '@mui/icons-material/VpnKeyOutlined';
import WebhookIcon from '@mui/icons-material/WebhookOutlined';
import CopyIcon from '@mui/icons-material/ContentCopyOutlined';
import RefreshIcon from '@mui/icons-material/RefreshOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import TerminalIcon from '@mui/icons-material/TerminalOutlined';
import CheckIcon from '@mui/icons-material/CheckCircleRounded';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import SendIcon from '@mui/icons-material/SendOutlined';
import LinkIcon from '@mui/icons-material/LinkOutlined';
import ShieldIcon from '@mui/icons-material/ShieldOutlined';
import {
  useApiSettings, useRevokeApiKey, useRotateApiKey, useRotateWebhookSecret,
  useSaveWebhook, useTestApiMessage, useTestWebhook,
} from '../hooks';
import PageHeader from './PageHeader';
import ScalarReference from './api/ScalarReference';
import { getApiBase, ENDPOINTS, LANGS, type Endpoint, type Language } from './api/reference';
import { swalConfirm, swalToast } from '../services/swal';

const API_BASE = getApiBase();

const HTML_FORM_EXAMPLE = `<!doctype html>
<html lang="id">
<body>
  <form id="wa-form">
    <input id="nomor" placeholder="628123456789" required>
    <textarea id="pesan" placeholder="Tulis pesan" required></textarea>
    <button type="submit">Kirim WhatsApp</button>
  </form>
  <p id="hasil"></p>

  <script>
    document.querySelector('#wa-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const response = await fetch('/api/kirim-whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: document.querySelector('#nomor').value,
          text: document.querySelector('#pesan').value
        })
      });
      const result = await response.json();
      document.querySelector('#hasil').textContent = response.ok
        ? 'Pesan berhasil dikirim'
        : 'Gagal: ' + (result.error || 'Terjadi kesalahan');
    });
  </script>
</body>
</html>`;

const BACKEND_PROXY_EXAMPLE = `import express from 'express';

const app = express();
app.use(express.json());
app.use(express.static('public'));

app.post('/api/kirim-whatsapp', async (req, res) => {
  const response = await fetch('${API_BASE}/messages', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + process.env.CHATLOOP_API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ to: req.body.to, type: 'text', text: req.body.text })
  });
  res.status(response.status).json(await response.json());
});

app.listen(3000);`;

const WEBHOOK_NODE_EXAMPLE = `import crypto from 'node:crypto';
import express from 'express';

const app = express();
app.post('/webhooks/whatsapp', express.raw({ type: 'application/json' }), (req, res) => {
  const rawBody = req.body;
  const received = req.header('x-signature') || '';
  const expected = 'sha256=' + crypto
    .createHmac('sha256', process.env.CHATLOOP_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');

  if (received.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected))) {
    return res.sendStatus(401);
  }
  const event = JSON.parse(rawBody.toString('utf8'));
  if (event.event === 'message.received') console.log('Pesan baru:', event.from, event.text);
  if (event.event === 'image.analyzed') console.log('Hasil gambar:', event.analysis, event.product_id);
  res.sendStatus(200);
});

app.listen(3000);`;

const WEBHOOK_PHP_EXAMPLE = `<?php
$rawBody = file_get_contents('php://input');
$received = $_SERVER['HTTP_X_SIGNATURE'] ?? '';
$expected = 'sha256=' . hash_hmac('sha256', $rawBody, getenv('CHATLOOP_WEBHOOK_SECRET'));

if (!hash_equals($expected, $received)) {
  http_response_code(401);
  exit('Signature tidak valid');
}
$event = json_decode($rawBody, true);
if (($event['event'] ?? '') === 'message.received') {
  error_log('Pesan baru: ' . $event['from'] . ' - ' . $event['text']);
}
if (($event['event'] ?? '') === 'image.analyzed') {
  error_log('Hasil gambar: ' . $event['analysis']);
}
http_response_code(200);
echo 'OK';`;

function copy(text: string) {
  if (!navigator.clipboard) { swalToast('Penyalinan membutuhkan koneksi HTTPS atau localhost.', 'error'); return; }
  navigator.clipboard.writeText(text).then(() => swalToast('Berhasil disalin.'), () => swalToast('Belum bisa menyalin.', 'error'));
}

function CodeBlock({ value, label }: { value: string; label?: string }) {
  return (
    <Box>
      {label && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5, fontWeight: 700 }}>{label}</Typography>}
      <Box sx={{ position: 'relative', bgcolor: '#17211c', color: '#e9f2eb', borderRadius: 1, overflow: 'hidden' }}>
        <Box component="pre" sx={{ m: 0, p: 1.5, pr: 5, overflowX: 'auto', fontSize: 12, lineHeight: 1.65, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{value}</Box>
        <IconButton onClick={() => copy(value)} aria-label="Salin" sx={{ position: 'absolute', top: 6, right: 6, color: '#e9f2eb', bgcolor: 'rgba(255,255,255,0.08)' }}>
          <CopyIcon fontSize="small" />
        </IconButton>
      </Box>
    </Box>
  );
}

function InlineCode({ value }: { value: string }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', bgcolor: 'action.hover', border: '1px solid', borderColor: 'divider', borderRadius: 1, px: 1.25, py: 0.65, minWidth: 0 }}>
      <Box component="code" sx={{ flex: 1, minWidth: 0, overflowX: 'auto', whiteSpace: 'nowrap', fontSize: 12.5 }}>{value}</Box>
      <IconButton onClick={() => copy(value)} aria-label="Salin"><CopyIcon fontSize="small" /></IconButton>
    </Stack>
  );
}

function StatusItem({ ready, label, value }: { ready: boolean; label: string; value: string }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0, flex: 1 }}>
      {ready ? <CheckIcon color="success" fontSize="small" /> : <Box sx={{ width: 8, height: 8, m: 0.75, borderRadius: '50%', bgcolor: 'text.disabled' }} />}
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{label}</Typography>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>{value}</Typography>
      </Box>
    </Stack>
  );
}

function buildSnippet(endpoint: Endpoint, lang: Language) {
  const url = API_BASE + (endpoint.samplePath || endpoint.path);
  const json = endpoint.body ? JSON.stringify(endpoint.body, null, 2) : '';
  if (lang === 'Node.js') {
    const readResult = endpoint.responseType === 'binary'
      ? `const file = await response.blob();\n// Simpan file atau tampilkan dengan URL.createObjectURL(file)`
      : `const result = await response.json();\nif (!response.ok) throw new Error(result.error || 'Request gagal');`;
    return `const response = await fetch('${url}', {\n  method: '${endpoint.method}',\n  headers: {\n    Authorization: 'Bearer <API_KEY>',\n    'Content-Type': 'application/json'\n  }${json ? `,\n  body: JSON.stringify(${json})` : ''}\n});\n\n${readResult}`;
  }
  if (lang === 'PHP') {
    const phpBody = endpoint.body ? JSON.stringify(endpoint.body).replace(/'/g, "\\'") : '';
    return `<?php\n$ch = curl_init('${url}');\ncurl_setopt_array($ch, [\n  CURLOPT_CUSTOMREQUEST => '${endpoint.method}',\n  CURLOPT_HTTPHEADER => [\n    'Authorization: Bearer <API_KEY>',\n    'Content-Type: application/json'\n  ],${phpBody ? `\n  CURLOPT_POSTFIELDS => '${phpBody}',` : ''}\n  CURLOPT_RETURNTRANSFER => true,\n]);\necho curl_exec($ch);`;
  }
  if (lang === 'Python') {
    const method = endpoint.method.toLowerCase();
    const output = endpoint.responseType === 'binary'
      ? `response.raise_for_status()\nwith open('media.bin', 'wb') as file:\n    file.write(response.content)`
      : `result = response.json()\nprint(result)\nresponse.raise_for_status()`;
    return `import requests\n\nresponse = requests.${method}(\n    '${url}',\n    headers={'Authorization': 'Bearer <API_KEY>'}${json ? `,\n    json=${json}` : ''}\n)\n${output}`;
  }
  const headers = [`-H 'Authorization: Bearer <API_KEY>'`];
  if (json) {
    headers.push(`-H 'Content-Type: application/json'`);
    headers.push(`-d '${JSON.stringify(endpoint.body)}'`);
  }
  if (endpoint.responseType === 'binary') headers.push(`--output media.bin`);
  return `curl -X ${endpoint.method} '${url}' \\\n  ${headers.join(' \\\n  ')}`;
}

function LanguageToggle({ value, onChange }: { value: Language; onChange: (value: Language) => void }) {
  return (
    <ToggleButtonGroup size="small" exclusive value={value} onChange={(_, next) => next && onChange(next)} sx={{ flexWrap: 'wrap' }}>
      {LANGS.map(item => <ToggleButton key={item} value={item} sx={{ px: 1.5, py: 0.35 }}>{item}</ToggleButton>)}
    </ToggleButtonGroup>
  );
}

function SecretReveal({ label, value, onClose }: { label: string; value: string; onClose: () => void }) {
  return (
    <Alert severity="success" onClose={onClose} sx={{ mt: 1.5 }}>
      <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.75 }}>{label} hanya ditampilkan sekali. Simpan di pengaturan server Anda.</Typography>
      <InlineCode value={value} />
    </Alert>
  );
}

const ERROR_EXAMPLES: { code: number; title: string; body: Record<string, string>; note?: string }[] = [
  { code: 400, title: 'Input salah', body: { error: "Field 'text' wajib diisi untuk pesan teks." } },
  { code: 401, title: 'API key salah/hilang', body: { error: "API key tidak ada. Sertakan header 'Authorization: Bearer <token>'." } },
  { code: 409, title: 'WhatsApp belum siap', body: { error: 'Nomor WhatsApp sedang tidak tersambung.' } },
  { code: 429, title: 'Terlalu banyak request', body: { error: 'Terlalu banyak permintaan. Coba lagi sebentar.' }, note: 'Header Retry-After: detik tunggu' },
  { code: 502, title: 'Gagal ke WhatsApp/media', body: { error: 'Gagal mengirim: connection closed' } },
];

function ApiPanelContent({ agentId, onOpenDashboard }: { agentId: number; onOpenDashboard?: () => void }) {
  const { data: settings, isLoading, isError, refetch } = useApiSettings(agentId);
  const rotateKey = useRotateApiKey(agentId);
  const revokeKey = useRevokeApiKey(agentId);
  const saveWebhook = useSaveWebhook(agentId);
  const rotateSecret = useRotateWebhookSecret(agentId);
  const testWebhook = useTestWebhook(agentId);
  const testMessage = useTestApiMessage(agentId);
  const [tab, setTab] = useState(0);
  const [language, setLanguage] = useState<Language>('cURL');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [urlDirty, setUrlDirty] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newSecret, setNewSecret] = useState('');
  const [webhookExample, setWebhookExample] = useState<'Node.js' | 'PHP'>('Node.js');
  const [testTo, setTestTo] = useState('');
  const [testText, setTestText] = useState('Uji REST API ChatLoop — pesan dari dashboard.');
  const [testResult, setTestResult] = useState<string>('');
  const urlValue = urlDirty ? webhookUrl : (settings?.webhook_url ?? '');
  const apiReady = !!settings?.has_key && !!settings?.connected;
  const testSentOk = /"status"\s*:\s*"sent"/.test(testResult);
  const createKey = async () => {
    if (settings?.has_key && !await swalConfirm('Ganti API key?', 'API key lama langsung berhenti berfungsi.')) return;
    try {
      const result = await rotateKey.mutateAsync();
      setNewKey(result.api_key);
    } catch {
      swalToast('API key belum bisa dibuat.', 'error');
    }
  };

  const removeKey = async () => {
    if (!await swalConfirm('Cabut API key?', 'Semua integrasi yang memakai key ini akan ditolak.')) return;
    try {
      await revokeKey.mutateAsync();
      setNewKey('');
      swalToast('API key dicabut.');
    } catch {
      swalToast('API key belum bisa dicabut.', 'error');
    }
  };

  const storeWebhook = async () => {
    try {
      const result = await saveWebhook.mutateAsync(urlValue.trim());
      setUrlDirty(false);
      if (result.webhook_secret) setNewSecret(result.webhook_secret);
      swalToast(urlValue.trim() ? 'Webhook tersimpan.' : 'Webhook dinonaktifkan.');
    } catch (error) {
      const detail = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      swalToast(detail || 'Webhook belum bisa disimpan.', 'error');
    }
  };

  const renewSecret = async () => {
    if (!await swalConfirm('Ganti webhook secret?', 'Verifikasi signature harus memakai secret baru.')) return;
    try {
      const result = await rotateSecret.mutateAsync();
      setNewSecret(result.webhook_secret);
    } catch {
      swalToast('Secret belum bisa diperbarui.', 'error');
    }
  };

  const sendWebhookTest = async () => {
    try {
      const result = await testWebhook.mutateAsync();
      swalToast(`Event uji diterima endpoint (HTTP ${result.http_status}).`);
    } catch (error) {
      const detail = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      swalToast(detail || 'Event uji belum berhasil dikirim.', 'error');
    }
  };

  const sendTestMessage = async () => {
    const to = testTo.trim();
    if (!to) {
      swalToast('Isi nomor tujuan dengan kode negara, misalnya +65…, +81…, atau +62….', 'error');
      return;
    }
    setTestResult('');
    try {
      const result = await testMessage.mutateAsync({ to, text: testText.trim() || undefined });
      setTestResult(JSON.stringify(result, null, 2));
      swalToast(`Pesan uji terkirim ke ${result.to}.`);
    } catch (error) {
      const detail = (error as { response?: { data?: { error?: string }; status?: number } })?.response?.data?.error;
      const status = (error as { response?: { status?: number } })?.response?.status;
      setTestResult(JSON.stringify({ error: detail || 'Gagal mengirim uji', status }, null, 2));
      swalToast(detail || 'Pesan uji belum berhasil dikirim.', 'error');
    }
  };

  if (isLoading) return <Stack spacing={1.5} sx={{ py: 6, alignItems: 'center' }}><CircularProgress size={26} /><Typography color="text.secondary">Memuat pengaturan integrasi API…</Typography></Stack>;
  if (isError || !settings) return <Alert severity="error" action={<Button color="inherit" onClick={() => refetch()}>Coba lagi</Button>}>Pengaturan integrasi API belum bisa dimuat.</Alert>;
  if (settings && !settings.allowed) {
    return <Box sx={{ maxWidth: 1160 }}><PageHeader title="Integrasi API" /><Alert severity="info">REST API belum tersedia untuk akun ini.</Alert></Box>;
  }

  return (
    <Box sx={{ maxWidth: 1280, mx: 'auto', minWidth: 0,
      '@keyframes apiPanelEnter': { from: { opacity: 0, transform: 'translateY(4px)' }, to: { opacity: 1, transform: 'translateY(0)' } },
      '& [role="tabpanel"]': { animation: 'apiPanelEnter 160ms ease-out' },
      '@media (prefers-reduced-motion: reduce)': { '& [role="tabpanel"]': { animation: 'none' }, '& *': { transitionDuration: '0ms !important' } }, '& .MuiPaper-outlined': { boxShadow: 'none', borderRadius: '6px' }, '& .MuiButton-root': { borderRadius: '4px' } }}>
      <PageHeader dense
        title="Integrasi API"
        subtitle="Hubungkan WhatsApp ke website, toko online, atau aplikasi Anda."
        action={<Chip size="small" variant="outlined" icon={apiReady ? <CheckIcon /> : <KeyIcon />} color={apiReady ? 'success' : 'default'} label={apiReady ? 'Siap digunakan' : 'Perlu pengaturan'} />}
      />

      <Paper variant="outlined" sx={{ mb: 2, overflow: 'hidden' }}>
        <Box sx={{ px: 2, py: 1.5, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' }, gap: 1.5 }}>
          <StatusItem ready={settings.connected} label="Koneksi WhatsApp" value={settings.connected ? 'Tersambung' : 'Belum tersambung'} />
          <StatusItem ready={settings.has_key} label="API key nomor ini" value={settings.has_key ? 'Aktif' : 'Belum dibuat'} />
          <StatusItem ready={!!settings.webhook_url} label="Webhook (opsional)" value={settings.webhook_url ? 'URL tersimpan' : 'Belum diatur'} />
        </Box>
        <Box sx={{ px: 2, py: 1.25, bgcolor: 'background.default', borderTop: '1px solid', borderColor: 'divider' }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: { sm: 'center' } }}>
            <Typography variant="caption" sx={{ fontWeight: 700, flexShrink: 0 }}>Base URL</Typography>
            <Box sx={{ flex: 1, minWidth: 0 }}><InlineCode value={API_BASE} /></Box>
            <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>v1 · JSON · Bearer token</Typography>
          </Stack>
        </Box>
      </Paper>

      <Box sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile aria-label="Pengaturan integrasi API"
          sx={{ minHeight: 44, '& .MuiTab-root': { minHeight: 44, px: 2, borderRadius: '4px 4px 0 0' }, '& .Mui-selected': { bgcolor: 'action.selected', fontWeight: 700 } }}>
          <Tab id="rest-api-tab-0" aria-controls="rest-api-panel-0" icon={<KeyIcon fontSize="small" />} iconPosition="start" label="Mulai integrasi" />
          <Tab id="rest-api-tab-1" aria-controls="rest-api-panel-1" icon={<TerminalIcon fontSize="small" />} iconPosition="start" label="Dokumentasi API" />
          <Tab id="rest-api-tab-2" aria-controls="rest-api-panel-2" icon={<WebhookIcon fontSize="small" />} iconPosition="start" label="Webhook" />
        </Tabs>
      </Box>

      {tab === 0 && (
        <Stack spacing={2} role="tabpanel" id="rest-api-panel-0" aria-labelledby="rest-api-tab-0">
          <Box component="ol" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 2, listStyle: 'none', m: 0, p: 0 }}>
            {[
              { title: 'Hubungkan WhatsApp', detail: settings.connected ? 'Nomor CS sudah tersambung.' : 'Tautkan nomor CS melalui Dashboard.', ready: settings.connected },
              { title: 'Simpan API key', detail: settings.has_key ? 'Gunakan key di server aplikasi Anda.' : 'Buat key pada bagian di bawah.', ready: settings.has_key },
              { title: 'Uji pengiriman', detail: testSentOk ? 'Pesan uji berhasil dikirim.' : 'Coba kirim ke nomor Anda sendiri.', ready: testSentOk },
            ].map((step, index) => <Box component="li" key={step.title} sx={{ display: 'flex', gap: 1.5, p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, bgcolor: 'background.paper' }}>
              <Box sx={{ width: 30, height: 30, flexShrink: 0, borderRadius: 1, display: 'grid', placeItems: 'center', bgcolor: step.ready ? 'action.selected' : 'action.hover', color: step.ready ? 'success.main' : 'text.secondary', fontSize: 13, fontWeight: 600 }}>
                {step.ready ? <CheckIcon sx={{ fontSize: 18 }} /> : index + 1}
              </Box>
              <Box><Typography variant="body2" sx={{ fontWeight: 600 }}>{step.title}</Typography><Typography variant="caption" color="text.secondary">{step.detail}</Typography>
                {index === 0 && !step.ready && <Button size="small" onClick={() => onOpenDashboard?.()} sx={{ display: 'block', px: 0 }}>Buka Dashboard</Button>}
              </Box>
            </Box>)}
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
            <Stack spacing={2} sx={{ minWidth: 0 }}>
              <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
                <Stack direction="row" spacing={1} sx={{ px: 2, py: 1.25, bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider', alignItems: 'center' }}>
                  <KeyIcon fontSize="small" color="action" />
                  <Typography variant="body2" sx={{ fontWeight: 700, flex: 1 }}>API key</Typography>
                  <Chip size="small" color={settings.has_key ? 'success' : 'default'} variant="outlined" label={settings.has_key ? 'Aktif' : 'Belum dibuat'} />
                </Stack>
                <Box sx={{ p: 2 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Kunci akses untuk nomor CS yang dipilih. Satu API key hanya berlaku untuk satu nomor WhatsApp.</Typography>
                  <Box sx={{ p: 1.5, mb: 1.5, border: '1px solid', borderColor: 'divider', bgcolor: 'background.default', borderRadius: '4px' }}>
                    <Typography variant="caption" sx={{ display: 'block', mb: 0.5 }}>API key nomor ini</Typography>
                    <Typography component="code" sx={{ fontSize: 14, overflowWrap: 'anywhere', fontFamily: 'monospace' }}>{settings.has_key ? settings.key_hint || 'API key aktif' : 'Belum ada API key'}</Typography>
                  </Box>
                  <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
                    <Button size="small" variant={settings.has_key ? 'outlined' : 'contained'} startIcon={settings.has_key ? <RefreshIcon /> : <KeyIcon />} onClick={createKey} disabled={rotateKey.isPending || revokeKey.isPending}>
                      {rotateKey.isPending ? 'Membuat…' : settings.has_key ? 'Ganti API key' : 'Buat API key'}
                    </Button>
                    {settings.has_key && <Button size="small" color="error" variant="text" startIcon={<DeleteIcon />} onClick={removeKey} disabled={rotateKey.isPending || revokeKey.isPending}>{revokeKey.isPending ? 'Mencabut…' : 'Cabut API key'}</Button>}
                  </Stack>
                  {newKey && <SecretReveal label="API key baru" value={newKey} onClose={() => setNewKey('')} />}
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>Key lengkap hanya ditampilkan saat dibuat. Mengganti key akan menonaktifkan key sebelumnya.</Typography>
                </Box>
              </Paper>

            </Stack>

            <Stack spacing={2} sx={{ minWidth: 0 }}>
              <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
                <Stack direction="row" spacing={1} sx={{ px: 2, py: 1.25, bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider', alignItems: 'center' }}>
                  <SendIcon fontSize="small" color="action" />
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>Uji kirim pesan</Typography>
                </Stack>
                <Stack spacing={1.5} sx={{ p: 2 }}>
                  <Typography variant="body2" color="text.secondary">Pesan benar-benar dikirim melalui nomor CS yang dipilih. Gunakan nomor tujuan milik Anda untuk percobaan pertama.</Typography>
                  {!apiReady && <Alert severity="info">{!settings.connected ? 'Hubungkan WhatsApp terlebih dahulu untuk mencoba pengiriman.' : 'Buat API key terlebih dahulu untuk mencoba pengiriman.'}</Alert>}
                  <TextField size="small" fullWidth label="Nomor tujuan" placeholder="6281234567890" value={testTo} onChange={e => setTestTo(e.target.value)} disabled={!apiReady || testMessage.isPending} slotProps={{ htmlInput: { inputMode: 'tel' } }} />
                  <TextField size="small" fullWidth multiline minRows={3} label="Pesan uji" value={testText} onChange={e => setTestText(e.target.value)} disabled={!apiReady || testMessage.isPending} />
                  <Box><Button size="small" variant="contained" startIcon={testMessage.isPending ? <CircularProgress size={16} color="inherit" /> : <SendIcon />} onClick={sendTestMessage} disabled={!apiReady || !testTo.trim() || testMessage.isPending}>
                    {testMessage.isPending ? 'Mengirim…' : 'Kirim pesan uji'}
                  </Button></Box>
                  {testResult && <CodeBlock label="Hasil pengiriman" value={testResult} />}
                </Stack>
              </Paper>

              <Paper variant="outlined" sx={{ p: 2 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.75 }}><TerminalIcon fontSize="small" color="action" /><Typography variant="body2" sx={{ fontWeight: 700 }}>Dokumentasi interaktif</Typography></Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{ENDPOINTS.length} endpoint untuk pesan, kontak, percakapan, broadcast, OTP, grup, dan status nomor. Lengkap dengan parameter, respons, dan contoh kode.</Typography>
                <Button size="small" variant="outlined" onClick={() => setTab(1)}>Buka dokumentasi API</Button>
              </Paper>
            </Stack>
          </Box>

          <Accordion disableGutters elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '6px !important', '&:before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}><LinkIcon fontSize="small" color="action" /><Typography variant="body2" sx={{ fontWeight: 600 }}>Contoh cepat: kirim pesan dari aplikasi Anda</Typography></Stack>
            </AccordionSummary>
            <AccordionDetails>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ justifyContent: 'space-between', mb: 1 }}>
                <Typography variant="body2">POST /messages · kirim teks</Typography>
                <LanguageToggle value={language} onChange={setLanguage} />
              </Stack>
              <CodeBlock value={buildSnippet(ENDPOINTS[0], language)} />
              <Typography variant="caption" sx={{ display: 'block', mt: 1 }}>Ganti <code>&lt;API_KEY&gt;</code> dengan key Anda. Jalankan contoh ini dari server aplikasi Anda.</Typography>
            </AccordionDetails>
          </Accordion>
          <Accordion disableGutters elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '8px !important', '&:before': { display: 'none' }, overflow: 'hidden' }}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>Contoh website HTML + backend proxy</Typography>
                <Typography variant="caption" color="text.secondary">
                  Path <code>/api/kirim-whatsapp</code> ada di <b>server Anda</b>, bukan di ChatLoop. Server itulah yang memanggil ChatLoop dengan API key.
                </Typography>
              </Box>
            </AccordionSummary>
            <AccordionDetails sx={{ pt: 0 }}>
              <Alert severity="warning" sx={{ mb: 1.5 }}>
                Jangan menaruh API key di HTML/JavaScript browser. Pengunjung bisa menyalin dan menyalahgunakannya.
              </Alert>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
                <Box sx={{ flex: 1, minWidth: 0 }}><CodeBlock label="1. public/index.html (frontend Anda)" value={HTML_FORM_EXAMPLE} /></Box>
                <Box sx={{ flex: 1, minWidth: 0 }}><CodeBlock label="2. server.js (backend Anda → ChatLoop)" value={BACKEND_PROXY_EXAMPLE} /></Box>
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                Simpan key sebagai <code>CHATLOOP_API_KEY</code>, jalankan server, buka HTML.
              </Typography>
            </AccordionDetails>
          </Accordion>
          <Accordion disableGutters elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '6px !important', '&:before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography variant="body2" sx={{ fontWeight: 600 }}>Jika permintaan gagal</Typography></AccordionSummary>
            <AccordionDetails>
              <Stack divider={<Divider />}>
                {ERROR_EXAMPLES.map(item => <Stack key={item.code} direction="row" spacing={1.5} sx={{ py: 1, alignItems: 'flex-start' }}>
                  <Chip size="small" variant="outlined" label={item.code} />
                  <Box><Typography variant="body2" sx={{ fontWeight: 600 }}>{item.title}</Typography><Typography variant="caption" color="text.secondary">{item.body.error}{item.note ? ` ${item.note}.` : ''}</Typography></Box>
                </Stack>)}
              </Stack>
              <Typography variant="caption" sx={{ display: 'block', mt: 1 }}>Batas default mengisi ulang 60 request/menit dengan burst 20 per nomor. Jika mendapat 429, tunggu sesuai Retry-After; permintaan OTP juga memiliki jeda 60 detik per tujuan tanpa header tersebut.</Typography>
            </AccordionDetails>
          </Accordion>
        </Stack>
      )}

      {tab === 1 && (
        <Box role="tabpanel" id="rest-api-panel-1" aria-labelledby="rest-api-tab-1">
          <ScalarReference agentId={agentId} onManageKey={() => setTab(0)} />
        </Box>
      )}

      {tab === 2 && (
        <Stack spacing={1.5} role="tabpanel" id="rest-api-panel-2" aria-labelledby="rest-api-tab-2">
          <Box sx={{ mb: 0.5 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>Terima notifikasi di aplikasi Anda</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, maxWidth: 760 }}>Webhook bersifat opsional. Siapkan URL penerima, simpan di bawah, lalu kirim uji. ChatLoop akan memberi tahu aplikasi Anda saat ada pesan atau perubahan status.</Typography>
          </Box>

          <Paper variant="outlined" sx={{ p: 2 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.75 }}>
              <WebhookIcon color="primary" />
              <Typography sx={{ fontWeight: 600, flex: 1 }}>Endpoint webhook</Typography>
              <Chip size="small" color={settings?.webhook_url ? 'success' : 'default'} label={settings?.webhook_url ? 'Aktif' : 'Nonaktif'} />
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              ChatLoop mengirim event pesan masuk, hasil analisis gambar, dan status pengiriman ke URL HTTP/HTTPS publik milik Anda. Kosongkan URL untuk menonaktifkan.
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField fullWidth size="small" label="URL webhook" placeholder="https://app.example.com/webhooks/whatsapp" value={urlValue} disabled={saveWebhook.isPending} onChange={event => { setWebhookUrl(event.target.value); setUrlDirty(true); }} />
              <Button variant="contained" sx={{ flexShrink: 0 }} onClick={storeWebhook} disabled={saveWebhook.isPending}>{saveWebhook.isPending ? 'Menyimpan…' : 'Simpan URL'}</Button>
              <Button variant="outlined" sx={{ flexShrink: 0 }} startIcon={<SendIcon />} onClick={sendWebhookTest} disabled={!settings?.webhook_url || urlDirty || saveWebhook.isPending || testWebhook.isPending}>{testWebhook.isPending ? 'Mengirim…' : 'Kirim uji'}</Button>
            </Stack>
            {settings?.has_webhook_secret && (
              <Stack direction="row" spacing={1} sx={{ mt: 1.25, alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                <Chip size="small" color="success" variant="outlined" label={`Secret ${settings.webhook_secret_hint}`} />
                <Button startIcon={<RefreshIcon />} onClick={renewSecret} disabled={rotateSecret.isPending}>Ganti secret</Button>
              </Stack>
            )}
            {newSecret && <SecretReveal label="Webhook secret baru" value={newSecret} onClose={() => setNewSecret('')} />}
          </Paper>

          <Accordion disableGutters elevation={0} sx={{ border: '1px solid', borderColor: 'divider', '&:before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography variant="body2" sx={{ fontWeight: 600 }}>Contoh kode penerima webhook</Typography></AccordionSummary>
            <AccordionDetails>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ justifyContent: 'space-between', alignItems: { sm: 'center' }, mb: 1.25 }}>
              <Box>
                <Typography sx={{ fontWeight: 600 }}>Contoh endpoint penerima</Typography>
                <Typography variant="caption" color="text.secondary">Salin sesuai backend Anda, lalu simpan URL publiknya pada kolom webhook.</Typography>
              </Box>
              <ToggleButtonGroup size="small" exclusive value={webhookExample} onChange={(_, next) => next && setWebhookExample(next)}>
                <ToggleButton value="Node.js">Node.js</ToggleButton>
                <ToggleButton value="PHP">PHP</ToggleButton>
              </ToggleButtonGroup>
            </Stack>
            <CodeBlock value={webhookExample === 'Node.js' ? WEBHOOK_NODE_EXAMPLE : WEBHOOK_PHP_EXAMPLE} />
            </AccordionDetails>
          </Accordion>

          <Accordion disableGutters elevation={0} sx={{ border: '1px solid', borderColor: 'divider', '&:before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography variant="body2" sx={{ fontWeight: 600 }}>Jenis notifikasi dan contoh data</Typography></AccordionSummary>
            <AccordionDetails>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, minmax(0, 1fr))' }, gap: 1.5 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <CodeBlock label="message.received" value={JSON.stringify({ event: 'message.received', agent_id: 1, number: '628111111111', from: '6281234567890', name: 'Budi', type: 'text', text: 'Halo', media_type: '', message_id: '3EB0...', timestamp: 1783645200 }, null, 2)} />
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <CodeBlock label="image.analyzed" value={JSON.stringify({ event: 'image.analyzed', agent_id: 1, number: '628111111111', from: '6281234567890', message_id: '3EB0...', status: 'completed', analysis: 'Terlihat sofa abu-abu.', answer: 'Sofa abu-abu', product_id: 12, confidence: 0.91, needs_human: false, model: 'openai/gpt-4.1-mini', timestamp: 1783645230 }, null, 2)} />
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <CodeBlock label="message.status" value={JSON.stringify({ event: 'message.status', agent_id: 1, number: '628111111111', to: '6281234567890', status: 'read', message_ids: ['3EB0...'], timestamp: 1783645260 }, null, 2)} />
              </Box>
            </Box>
            </AccordionDetails>
          </Accordion>

          <Alert severity="info" icon={<ShieldIcon fontSize="inherit" />}>
            Contoh endpoint di atas sudah memverifikasi header X-Signature. Balas HTTP 2xx setelah event diterima; ChatLoop mencoba ulang setelah 2 dan 5 detik bila endpoint gagal.
          </Alert>
        </Stack>
      )}
    </Box>
  );
}

// A number switch must discard revealed credentials, draft URLs and test results.
export default function ApiPanel(props: { agentId: number; onOpenDashboard?: () => void }) {
  return <ApiPanelContent key={props.agentId} {...props} />;
}
