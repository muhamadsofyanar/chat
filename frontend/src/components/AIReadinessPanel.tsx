// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Stack, Typography } from '@mui/material';
import api from '../services/api';

export type AIReadiness = { ready: boolean; checks: { code: string; label: string; ready: boolean; required: boolean; detail: string }[] };
type Props = {
  agentId: number; dirty?: boolean;
  onProfile?: () => void; onKnowledge?: () => void; onTest?: () => void; onModel?: () => void;
};

export default function AIReadinessPanel({ agentId, dirty, onProfile, onKnowledge, onTest, onModel }: Props) {
  const query = useQuery({ queryKey: ['agent', agentId, 'ai-readiness'], queryFn: async () => (await api.get<AIReadiness>(`/agents/${agentId}/ai-readiness`)).data, enabled: !!agentId, refetchInterval: 30000, staleTime: 0, refetchOnMount: 'always' });
  const actions: Record<string, { label: string; onClick?: () => void }> = {
    persona: { label: 'Simpan profil dan gaya bahasa', onClick: onProfile },
    provider: { label: onModel ? 'Hubungkan penyedia AI' : 'Minta admin menghubungkan penyedia AI', onClick: onModel },
    knowledge: { label: 'Terbitkan pengetahuan bisnis', onClick: onKnowledge },
    index: { label: 'Siapkan pencarian pengetahuan', onClick: onKnowledge },
    answer_test: { label: 'Uji pertanyaan tentang bisnis', onClick: onTest },
    handoff_test: { label: 'Uji permintaan berbicara dengan CS', onClick: onTest },
  };
  const missing = Array.isArray(query.data?.checks) ? query.data.checks.filter(check => check.required && !check.ready) : [];
  return <Stack spacing={1.5}>
    <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}><Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Sebelum diaktifkan</Typography><Button size="small" disabled={query.isFetching} onClick={() => void query.refetch()}>Periksa ulang</Button></Stack>
    {query.isPending ? <Typography variant="body2" color="text.secondary">Memeriksa persiapanâ€¦</Typography>
      : query.isError || !Array.isArray(query.data?.checks) ? <Alert severity="error" action={<Button color="inherit" disabled={query.isFetching} onClick={() => void query.refetch()}>Coba lagi</Button>}>Status belum bisa dimuat.</Alert>
      : dirty ? <Typography variant="body2" color="text.secondary">Simpan perubahan profil, lalu uji ulang percakapan.</Typography>
      : query.data.ready ? <Alert severity="success">Persiapan lengkap. Pastikan hasil simulasi sudah sesuai.</Alert>
      : <Stack spacing={1}>{missing.map(check => {
        const action = actions[check.code] || { label: check.label };
        return <Stack key={check.code} spacing={.25}><Typography variant="body2" color="error.main">{check.label}</Typography><Typography variant="caption" color="text.secondary">{check.detail}</Typography>{action.onClick
          ? <Button key={check.code} variant="text" size="small" onClick={action.onClick} sx={{ justifyContent: 'flex-start', textAlign: 'left', alignSelf: 'flex-start' }}>{action.label}</Button>
          : <Typography key={check.code} variant="body2" color="text.secondary">{action.label}</Typography>}</Stack>;
      })}</Stack>}
    <Typography variant="caption" color="text.secondary">Simulasi tidak mengirim pesan WhatsApp.</Typography>
  </Stack>;
}

