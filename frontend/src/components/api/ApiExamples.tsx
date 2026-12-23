// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Box, Chip, Divider, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material';
import CodeIcon from '@mui/icons-material/CodeRounded';
import CopyIcon from '@mui/icons-material/ContentCopyOutlined';
import IntegrationSection from './IntegrationSection';
import { copyValue } from './actions';
import { getApiBase, ENDPOINTS, IDEMPOTENT_OPERATIONS, LANGS, type Endpoint, type Language } from './reference';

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

app.listen(3000, '127.0.0.1');`;

const WEBHOOK_NODE_EXAMPLE = `import crypto from 'node:crypto';
import express from 'express';

const secret = process.env.CHATLOOP_WEBHOOK_SECRET;
if (!secret) throw new Error('Isi CHATLOOP_WEBHOOK_SECRET');
const app = express();
app.post('/webhooks/whatsapp', express.raw({ type: 'application/json' }), (req, res) => {
  const rawBody = req.body;
  const received = Buffer.from(req.header('x-signature') || '');
  const expected = 'sha256=' + crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  if (received.length !== expected.length || !crypto.timingSafeEqual(received, Buffer.from(expected))) {
    return res.sendStatus(401);
  }
  const event = JSON.parse(rawBody.toString('utf8'));
  if (event.event === 'message.received') console.log('Pesan baru');
  if (event.event === 'image.analyzed') console.log('Analisis selesai');
  res.sendStatus(200);
});

app.listen(3000);`;

const WEBHOOK_PHP_EXAMPLE = `<?php
$rawBody = file_get_contents('php://input');
$received = $_SERVER['HTTP_X_SIGNATURE'] ?? '';
$secret = getenv('CHATLOOP_WEBHOOK_SECRET');
if (!$secret) { http_response_code(500); exit; }
$expected = 'sha256=' . hash_hmac('sha256', $rawBody, $secret);

if (!hash_equals($expected, $received)) {
  http_response_code(401);
  exit('Signature tidak valid');
}
$event = json_decode($rawBody, true);
if (($event['event'] ?? '') === 'message.received') {
  error_log('Pesan baru');
}
if (($event['event'] ?? '') === 'image.analyzed') {
  error_log('Analisis selesai');
}
http_response_code(200);
echo 'OK';`;

export function CodeBlock({ value, label }: { value: string; label?: string }) {
  return (
    <Box>
      {label && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5, fontWeight: 500 }}>{label}</Typography>}
      <Box sx={{ position: 'relative', bgcolor: '#202124', color: '#f1f3f4', borderRadius: 1, overflow: 'hidden' }}>
        <Box component="pre" sx={{ m: 0, p: 1.5, pr: 5, overflowX: 'auto', fontSize: 12, lineHeight: 1.65, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{value}</Box>
        <IconButton onClick={() => copyValue(value)} aria-label={label ? "Salin " + label : "Salin kode"} sx={{ position: 'absolute', top: 6, right: 6, color: '#e9f2eb', bgcolor: 'rgba(255,255,255,0.08)' }}>
          <CopyIcon fontSize="small" />
        </IconButton>
      </Box>
    </Box>
  );
}

function buildSnippet(endpoint: Endpoint, lang: Language) {
  const url = API_BASE + (endpoint.samplePath || endpoint.path);
  const keyed = IDEMPOTENT_OPERATIONS.has(endpoint.id);
  const json = endpoint.body ? JSON.stringify(endpoint.body, null, 2) : '';
  if (lang === 'Node.js') {
    const readResult = endpoint.responseType === 'binary'
      ? `const file = await response.blob();\n// Simpan file atau tampilkan dengan URL.createObjectURL(file)`
      : `const result = await response.json();\nif (!response.ok) throw new Error(result.error || 'Request gagal');`;
    return `const response = await fetch('${url}', {\n  method: '${endpoint.method}',\n  headers: {\n    Authorization: 'Bearer <API_KEY>',\n    ${keyed ? "'Idempotency-Key': '<ID_TRANSAKSI>',\n    " : ''}'Content-Type': 'application/json'\n  }${json ? `,\n  body: JSON.stringify(${json})` : ''}\n});\n\n${readResult}`;
  }
  if (lang === 'PHP') {
    const phpBody = endpoint.body ? JSON.stringify(endpoint.body).replace(/'/g, "\\'") : '';
    return `<?php\n$ch = curl_init('${url}');\ncurl_setopt_array($ch, [\n  CURLOPT_CUSTOMREQUEST => '${endpoint.method}',\n  CURLOPT_HTTPHEADER => [\n    'Authorization: Bearer <API_KEY>',\n    ${keyed ? "'Idempotency-Key: <ID_TRANSAKSI>',\n    " : ''}'Content-Type: application/json'\n  ],${phpBody ? `\n  CURLOPT_POSTFIELDS => '${phpBody}',` : ''}\n  CURLOPT_RETURNTRANSFER => true,\n]);\necho curl_exec($ch);`;
  }
  if (lang === 'Python') {
    const method = endpoint.method.toLowerCase();
    const output = endpoint.responseType === 'binary'
      ? `response.raise_for_status()\nwith open('media.bin', 'wb') as file:\n    file.write(response.content)`
      : `result = response.json()\nprint(result)\nresponse.raise_for_status()`;
    return `import requests\n\nresponse = requests.${method}(\n    '${url}',\n    headers={'Authorization': 'Bearer <API_KEY>'${keyed ? ", 'Idempotency-Key': '<ID_TRANSAKSI>'" : ''}}${json ? `,\n    json=${json}` : ''}\n)\n${output}`;
  }
  const headers = [`-H 'Authorization: Bearer <API_KEY>'`];
  if (keyed) headers.push("-H 'Idempotency-Key: <ID_TRANSAKSI>'");
  if (json) {
    headers.push(`-H 'Content-Type: application/json'`);
    headers.push(`-d '${JSON.stringify(endpoint.body)}'`);
  }
  if (endpoint.responseType === 'binary') headers.push(`--output media.bin`);
  return `curl -X ${endpoint.method} '${url}' \\\n  ${headers.join(' \\\n  ')}`;
}

const errors = [
  [400, 'Periksa data yang dikirim.'],
  [401, 'Periksa kunci API di header Authorization.'],
  [409, 'Cek status pesan sebelum mengirim ulang. Gunakan ID transaksi semula.'],
  [429, 'Tunggu sesuai Retry-After. Untuk OTP, tunggu 60 detik per nomor.'],
  [502, 'WhatsApp menolak pengiriman.'],
  [503, 'Pencatatan tertunda. Periksa ID pesan jika tersedia.'],
] as const;

export function ApiExamples() {
  const [example, setExample] = useState('Kirim pesan');
  const [language, setLanguage] = useState<Language>('cURL');
  return <IntegrationSection id="api-examples" icon={<CodeIcon />} title="Contoh kode" hint="cURL, Node.js, PHP, Python">
    <Stack spacing={1.5}>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1.5 }}>
        <TextField select label="Contoh" size="small" value={example} onChange={e => setExample(e.target.value)} sx={{ minWidth: 150 }}>
          {['Kirim pesan', 'Formulir web', 'Kode respons'].map(name => <MenuItem key={name} value={name}>{name}</MenuItem>)}
        </TextField>
        {example === 'Kirim pesan' && <TextField select size="small" label="Bahasa" value={language}
          onChange={e => setLanguage(e.target.value as Language)} sx={{ minWidth: 112 }}>
          {LANGS.map(name => <MenuItem key={name} value={name}>{name}</MenuItem>)}
        </TextField>}
      </Stack>
      {example === 'Kirim pesan' && <>
        <Typography variant="body2" color="text.secondary">Gunakan kunci API di server. Pakai ID yang sama saat mengulang transaksi.</Typography>
        <CodeBlock value={buildSnippet(ENDPOINTS[0], language)} />
        {language === 'cURL' && <CodeBlock label="Unggah PDF langsung" value={`curl -X POST '${API_BASE}/messages' \\\n  -H 'Authorization: Bearer <API_KEY>' \\\n  -H 'Idempotency-Key: <ID_TRANSAKSI_PDF>' \\\n  -F 'to=6281234567890' -F 'type=document' \\\n  -F 'file=@kwitansi.pdf' -F 'caption=Kwitansi pesanan Anda'`} />}
      </>}
      {example === 'Formulir web' && <>
        <Typography variant="body2">Contoh lokal. Simpan CHATLOOP_API_KEY di server dan batasi akses kirim sebelum dipublikasikan.</Typography>
        <CodeBlock label="public/index.html" value={HTML_FORM_EXAMPLE} />
        <CodeBlock label="server.js" value={BACKEND_PROXY_EXAMPLE} />
      </>}
      {example === 'Kode respons' && <Stack divider={<Divider />}>
        {errors.map(([code, text]) => <Stack key={code} direction="row" spacing={2} sx={{ py: 1.25 }}>
          <Chip label={code} /><Typography variant="body2">{text}</Typography>
        </Stack>)}
        <Typography variant="caption" sx={{ pt: 1 }}>Batas bawaan per nomor 60 permintaan per menit, maksimal 20 sekaligus.</Typography>
      </Stack>}
    </Stack>
  </IntegrationSection>;
}

export function WebhookExamples() {
  const [example, setExample] = useState('Node.js');
  return <IntegrationSection id="api-webhook-examples" icon={<CodeIcon />} title="Contoh kode dan data">
    <Stack spacing={1.5}>
      <TextField select size="small" label="Contoh" value={example} onChange={e => setExample(e.target.value)} sx={{ width: 'fit-content', minWidth: 160 }}>
        {['Node.js', 'PHP', 'Data notifikasi'].map(name => <MenuItem key={name} value={name}>{name}</MenuItem>)}
      </TextField>
      <Typography variant="body2" color="text.secondary">
        Verifikasi X-Signature, simpan X-ChatLoop-Delivery untuk mencegah duplikasi, lalu balas HTTP 2xx.
        Jika gagal, ChatLoop mencoba lagi setelah 2 dan 5 detik.
      </Typography>
      {example === 'Data notifikasi' ? <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' } }}>
      <CodeBlock label="message.received" value={JSON.stringify({ event: 'message.received', agent_id: 1, number: '628111111111', from: '6281234567890', chat_jid: '6281234567890@s.whatsapp.net', name: 'Budi', type: 'text', text: 'Halo', media_type: '', message_id: '3EB0...', reply_to: '3EB0PREV', ad_referral: { source_app: 'instagram', source_id: 'ad_123' }, timestamp: 1783645200 }, null, 2)} />
      <CodeBlock label="group.message" value={JSON.stringify({ event: 'group.message', agent_id: 1, number: '628111111111', from: '120363000000@g.us', is_group: true, participant: '6281234567890', participant_name: 'Budi', type: 'text', text: 'Halo grup', message_id: '3EB0...', mentions_everyone: false, timestamp: 1783645210 }, null, 2)} />
      <CodeBlock label="message.reaction" value={JSON.stringify({ event: 'message.reaction', agent_id: 1, number: '628111111111', chat: '6281234567890', message_id: '3EB0...', reactor: '6281234567890', emoji: '👍', timestamp: 1783645220 }, null, 2)} />
      <CodeBlock label="call.offer" value={JSON.stringify({ event: 'call.offer', agent_id: 1, number: '628111111111', call_id: 'CALL123456', from: '6281234567890', media: 'voice', timestamp: 1783645225 }, null, 2)} />
      <CodeBlock label="image.analyzed" value={JSON.stringify({ event: 'image.analyzed', agent_id: 1, number: '628111111111', from: '6281234567890', message_id: '3EB0...', status: 'completed', analysis: 'Terlihat sofa abu-abu.', answer: 'Sofa abu-abu', product_id: 12, confidence: 0.91, needs_human: false, model: 'openai/gpt-4.1-mini', timestamp: 1783645230 }, null, 2)} />
      <CodeBlock label="message.status" value={JSON.stringify({ event: 'message.status', agent_id: 1, number: '628111111111', to: '6281234567890', status: 'read', message_ids: ['3EB0...'], timestamp: 1783645260 }, null, 2)} />
      <CodeBlock label="group.participants" value={JSON.stringify({ event: 'group.participants', agent_id: 1, number: '628111111111', group_jid: '120363000000@g.us', changes: [{ action: 'join', participants: ['6281234567890@s.whatsapp.net'] }], timestamp: 1783645280 }, null, 2)} />
      <CodeBlock label="device.reachout_timelock" value={JSON.stringify({ event: 'device.reachout_timelock', agent_id: 1, number: '628111111111', timestamp: 1791590400, health: { reachout_limited: true, reachout_until: '2026-10-11T08:00:00Z' } }, null, 2)} />
      </Box> : <CodeBlock value={example === 'Node.js' ? WEBHOOK_NODE_EXAMPLE : WEBHOOK_PHP_EXAMPLE} />}
    </Stack>
  </IntegrationSection>;
}
