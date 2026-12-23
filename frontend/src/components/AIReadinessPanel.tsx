// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useAIReadiness } from '../hooks';
import { Alert, Button, Stack, Typography } from '@mui/material';
type Props = {
  agentId: number; dirty?: boolean;
  onSource?: () => void; onProfile?: () => void; onKnowledge?: () => void; onTest?: () => void; onModel?: () => void;
};

export default function AIReadinessPanel({ agentId, dirty, onSource, onProfile, onKnowledge, onTest, onModel }: Props) {
  const query = useAIReadiness(agentId);
  const actions: Record<string, { label: string; onClick?: () => void }> = {
    persona: { label: 'Simpan profil dan gaya bahasa', onClick: onProfile },
    provider: { label: onModel ? 'Hubungkan penyedia AI' : 'Minta admin menghubungkan penyedia AI', onClick: onModel },
    knowledge: { label: onSource ? 'Siapkan produk atau pengetahuan' : 'Terbitkan pengetahuan bisnis', onClick: onSource || onKnowledge },
    index: { label: 'Siapkan pencarian pengetahuan', onClick: onKnowledge },
    answer_test: { label: 'Uji pertanyaan tentang bisnis', onClick: onTest },
    handoff_test: { label: 'Uji permintaan berbicara dengan CS', onClick: onTest },
  };
  const missing = Array.isArray(query.data?.checks) ? query.data.checks.filter(check => check.required && !check.ready) : [];
  return <Stack spacing={1.5}>
    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Sebelum diaktifkan</Typography>
    {query.isPending ? <Typography variant="body2" color="text.secondary">Memeriksa persiapan…</Typography>
      : query.isError || !Array.isArray(query.data?.checks) ? <Alert severity="error" action={<Button color="inherit" disabled={query.isFetching} onClick={() => void query.refetch()}>Coba lagi</Button>}>Status belum bisa dimuat.</Alert>
      : dirty ? <Typography variant="body2" color="text.secondary">Simpan perubahan profil, lalu uji ulang percakapan.</Typography>
      : query.data.ready ? <Alert severity="success">Persiapan lengkap. Pastikan hasil simulasi sudah sesuai.</Alert>
      : <Stack spacing={.5}>{missing.map(check => {
        const action = actions[check.code] || { label: check.label };
        return action.onClick
          ? <Button key={check.code} variant="text" size="small" onClick={action.onClick} sx={{ justifyContent: 'flex-start', textAlign: 'left', alignSelf: 'flex-start' }}>{action.label}</Button>
          : <Typography key={check.code} variant="body2" color="text.secondary">{action.label}</Typography>;
      })}</Stack>}
    <Typography variant="caption" color="text.secondary">Simulasi tidak mengirim pesan WhatsApp.</Typography>
  </Stack>;
}
