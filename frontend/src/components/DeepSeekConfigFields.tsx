// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Alert, Link, Stack, TextField } from '@mui/material';
import AIModelSelect from './AIModelSelect';
import { usesDeepSeekVision } from './aiModelNames';

export default function DeepSeekConfigFields({ apiKey, model, onKey, onModel }: { apiKey: string; model: string; onKey: (value: string) => void; onModel: (value: string) => void }) {
  return <Stack spacing={2.5}>
    <TextField label="API key DeepSeek" type="password" fullWidth autoComplete="new-password" value={apiKey} onChange={event => onKey(event.target.value)} placeholder="sk-…"
      helperText={apiKey.includes('*') ? 'Key sudah tersimpan dan disamarkan.' : <>Dapatkan key di <Link href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener noreferrer">akun DeepSeek</Link>, lalu muat model.</>} />
    <AIModelSelect label="Model DeepSeek" provider="deepseek" apiKey={apiKey} model={model} onModel={onModel} enabled={!!apiKey.trim()}
      helperText="Model ini digunakan untuk membalas chat, memeriksa jawaban, dan menyusun pengetahuan." />
    {usesDeepSeekVision('deepseek', model) && <Alert severity="info">Model DeepSeek Flash membaca gambar secara native. Setelah disimpan, gambar pelanggan otomatis dibaca melalui DeepSeek dengan key yang sama. Tidak perlu model gambar tambahan.</Alert>}
  </Stack>;
}
