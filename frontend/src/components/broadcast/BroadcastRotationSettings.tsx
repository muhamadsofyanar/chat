// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Checkbox,
  CircularProgress, Stack, Typography,
} from '@mui/material';
import SyncAltIcon from '@mui/icons-material/SyncAltOutlined';
import FactCheckIcon from '@mui/icons-material/FactCheckOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import RefreshIcon from '@mui/icons-material/Refresh';
import { useTestBroadcastRotation, type BroadcastRotationTestResult } from '../../hooks';
import type { Agent } from '../../types';
import type { useBroadcastRotation } from './useBroadcastRotation';

type Rotation = ReturnType<typeof useBroadcastRotation>;

function RotationSimulation({ rotation }: { rotation: Rotation }) {
  const mutation = useTestBroadcastRotation(rotation.agentId);
  const [result, setResult] = useState<BroadcastRotationTestResult | null>(null);
  const [error, setError] = useState('');
  const run = async () => {
    setResult(null);
    setError('');
    try {
      setResult(await mutation.mutateAsync(rotation.pool));
    } catch (cause) {
      setError((cause as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Simulasi belum berhasil. Coba lagi.');
    }
  };

  return (
    <Stack spacing={1.5}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' } }}>
        <Button variant="outlined" onClick={() => { void run(); }} disabled={!!rotation.problem || mutation.isPending}
          startIcon={mutation.isPending ? <CircularProgress size={18} /> : <FactCheckIcon />} sx={{ flexShrink: 0 }}>
          {mutation.isPending ? 'Menjalankan simulasi…' : 'Simulasikan peralihan'}
        </Button>
        <Typography variant="caption" color="text.secondary">
          Menggunakan penerima contoh. Tidak mengirim pesan WhatsApp.
        </Typography>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {result && (
        <Box role="status" aria-label="Hasil simulasi peralihan" sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
          <Box sx={{ p: 2, bgcolor: 'action.hover' }}>
            <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5 }}>Pembagian antrean berhasil disimulasikan</Typography>
            <Typography variant="body2" color="text.secondary">
              Jika nomor utama berhenti mengirim, {result.reassigned} dari {result.sample_size} antrean contoh dialihkan ke nomor tambahan.
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
              Hasil ini memeriksa pembagian antrean, bukan keberhasilan pengiriman ke WhatsApp.
            </Typography>
          </Box>
          <Accordion disableGutters elevation={0} sx={{ border: 0, '&::before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>Lihat rincian simulasi</Typography>
            </AccordionSummary>
            <AccordionDetails sx={{ pt: 0 }}>
              {result.agents.map(agent => (
                <Stack key={agent.id} direction={{ xs: 'column', sm: 'row' }} spacing={0.5}
                  sx={{ py: 1.25, borderTop: '1px solid', borderColor: 'divider', justifyContent: 'space-between' }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{agent.name || `Nomor ${agent.id}`}</Typography>
                    <Typography variant="caption" color="text.secondary">{agent.simulated_failed ? 'Disimulasikan berhenti' : 'Tetap mengirim'}</Typography>
                  </Box>
                  <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
                    {agent.initial_count} awal → {agent.after_failover_count} setelah dialihkan
                  </Typography>
                </Stack>
              ))}
            </AccordionDetails>
          </Accordion>
        </Box>
      )}
    </Stack>
  );
}

export default function BroadcastRotationSettings({ rotation }: { rotation: Rotation }) {
  const { agents, agentId, statuses, ids, checking, failed, problem } = rotation;
  const primary: Agent = agents.find(agent => agent.id === agentId) ?? { id: agentId };
  // Keep disconnected or removed selections visible so they can be deselected.
  const additional: Agent[] = [
    ...agents.filter(agent => agent.id !== agentId),
    ...ids.filter(id => !agents.some(agent => agent.id === id)).map(id => ({ id, name: `Nomor ${id} tidak tersedia` })),
  ];
  return (
    <Stack component="section" aria-label="Rotasi & cadangan nomor" spacing={2}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
        <Box sx={{ display: 'grid', placeItems: 'center', width: 36, height: 36, borderRadius: 1, bgcolor: 'action.hover', color: 'primary.main', flexShrink: 0 }}>
          <SyncAltIcon fontSize="small" />
        </Box>
        <Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Rotasi & cadangan nomor</Typography>
          <Typography variant="body2" color="text.secondary">Pilih nomor yang ikut mengirim Blast ini.</Typography>
        </Box>
      </Stack>

      <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
        {[primary, ...additional].map(agent => {
          const isPrimary = agent.id === agentId;
          const selected = isPrimary || ids.includes(agent.id);
          const known = agents.some(a => a.id === agent.id);
          const connected = !checking && !failed && known && statuses[agent.id] === 'connected';
          const statusLabel = checking ? 'Memeriksa…' : failed ? 'Belum diketahui' : !known ? 'Tidak tersedia' : ({
            connected: 'Terhubung', disconnected: 'Terputus', connecting: 'Menyambungkan',
            qr: 'Perlu pindai QR', pairing: 'Perlu ditautkan',
          }[statuses[agent.id]] ?? 'Belum terhubung');
          const name = agent.name || `Nomor ${agent.id}`;
          const disabled = isPrimary || (!selected && !connected);
          return (
            <Box key={agent.id} component="label" data-testid={`rotation-sender-${agent.id}`}
              sx={{ display: 'flex', alignItems: 'center', gap: 1, pr: 2, pl: 1, py: 1.25,
                borderTop: isPrimary ? 0 : '1px solid', borderColor: 'divider',
                bgcolor: selected ? 'action.selected' : 'background.paper', cursor: disabled ? 'default' : 'pointer',
                '&:hover': { bgcolor: disabled ? undefined : 'action.hover' } }}>
              <Checkbox checked={selected} disabled={disabled} slotProps={{ input: { 'aria-label': isPrimary ? `Nomor utama ${name}` : `Pilih ${name}` } }}
                onChange={event => rotation.setIds(event.target.checked ? [...ids, agent.id] : ids.filter(id => id !== agent.id))} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{name}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {agent.number ? `+${agent.number.replace(/^\+/, '')}` : 'Nomor belum tersedia'}
                </Typography>
              </Box>
              <Box sx={{ flexShrink: 0, textAlign: 'right', maxWidth: 104 }}>
                <Typography variant="caption" sx={{ display: 'block', color: checking || failed ? 'text.secondary' : connected ? 'success.main' : 'warning.main' }}>{statusLabel}</Typography>
                <Typography variant="caption" color="text.secondary">{isPrimary ? 'Utama' : 'Tambahan'}</Typography>
              </Box>
            </Box>
          );
        })}
        {additional.length === 0 && !checking && (
          <Box sx={{ p: 2, borderTop: '1px solid', borderColor: 'divider' }}>
            <Typography variant="body2" color="text.secondary">Belum ada nomor tambahan. Anda tetap bisa mengirim dengan nomor utama.</Typography>
          </Box>
        )}
      </Box>

      <Box>
        <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
          {ids.length ? `${ids.length + 1} nomor dipilih untuk berbagi pengiriman` : 'Mengirim dengan nomor utama saja'}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {ids.length ? 'Nomor tambahan ikut mengirim sejak awal. Jika salah satu berhenti, antrean yang masih menunggu dialihkan ke nomor yang tersedia.' : 'Pilih nomor tambahan jika ingin membagi pengiriman dan menyediakan pengganti saat ada gangguan.'}
        </Typography>
        {ids.length > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>Jika tidak ada nomor yang siap, Blast berhenti dengan sisa antrean tetap tersimpan.</Typography>}
      </Box>
      {problem && <Alert severity={checking ? 'info' : 'warning'} action={failed ? <Button color="inherit" onClick={rotation.refresh} startIcon={<RefreshIcon />}>Periksa kembali</Button> : undefined}>{problem}</Alert>}
      {ids.length > 0 && <RotationSimulation key={rotation.simulationKey} rotation={rotation} />}
    </Stack>
  );
}
