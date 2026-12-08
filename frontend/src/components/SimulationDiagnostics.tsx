// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import DownloadIcon from '@mui/icons-material/DownloadOutlined';
import { downloadSimulationLog, simulationEventLabel, simulationIssueLabels, useSimulationLog } from './simulationLog';
import AnswerEvidence from './AnswerEvidence';
import type { TestChatResponse } from '../hooks';

export default function SimulationDiagnostics({ agentId, turnId, live = false, logSaved, result, correctionAction }: { agentId: number; turnId?: string; live?: boolean; logSaved?: boolean; result?: TestChatResponse; correctionAction?: ReactNode }) {
  const log = useSimulationLog(agentId, turnId, live);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const wasLive = useRef(live);
  const terminal = !!log.data && log.data.status !== 'running';
  useEffect(() => {
    if (((wasLive.current && !live) || (live && terminal)) && detailsRef.current) detailsRef.current.open = false;
    wasLive.current = live;
  }, [live, terminal]);
  if (!turnId) return null;
  const events = log.data?.events || [];
  const progress = events.filter(e => e.stage !== 'feedback');
  const last = progress[progress.length - 1];
  const download = async () => {
    setError(''); setDownloading(true);
    try { await downloadSimulationLog(agentId, turnId); }
    catch { setError('Log belum dapat diunduh. Coba lagi.'); }
    finally { setDownloading(false); }
  };
  return <Box sx={{ mt: 1, minWidth: 0 }} data-testid="simulation-diagnostics">
    {live && <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: .5 }}>
      <CircularProgress size={13} />
      <Typography variant="caption">{last ? simulationEventLabel(last) : 'Menunggu log dari server…'}</Typography>
    </Stack>}
    {logSaved === false && <Alert severity="warning" sx={{ mt: 1 }}>Log pengujian belum berhasil disimpan di server.</Alert>}
    {log.isError && <Typography variant="caption" color="warning.main">Log realtime belum dapat dimuat. Jawaban akan tetap ditampilkan saat tersedia.</Typography>}
    <Box component="details" ref={detailsRef} sx={{ mt: .25 }}>
      <Typography component="summary" variant="caption" sx={{ cursor: 'pointer', minHeight: 44, alignContent: 'center', overflowWrap: 'anywhere' }}>
        {live ? 'Lihat proses langsung' : 'Lihat proses & durasi'}{last ? ` · ${(last.elapsed_ms / 1000).toFixed(1)} dtk` : ''}
      </Typography>
      <Stack spacing={1} sx={{ p: 1.5, maxHeight: { xs: 280, sm: 400 }, overflowY: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: '6px', bgcolor: 'background.paper' }}>
        <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>ID uji: {turnId}</Typography>
        {live && <Typography variant="caption" color="text.secondary">{log.streaming ? 'Terhubung langsung · kejadian dikirim saat proses berjalan.' : 'Menyinkronkan progres server setiap detik.'} Panel menutup setelah jawaban selesai.</Typography>}
        {!events.length && <Typography variant="caption">{live ? 'Proses belum mengirim log.' : 'Log belum tersedia atau sudah kedaluwarsa.'}</Typography>}
        {events.map(event => <Box key={event.seq} sx={{ display: 'grid', gridTemplateColumns: '42px minmax(0, 1fr)', gap: 1 }}>
          <Typography variant="caption" color="text.secondary">{(event.elapsed_ms / 1000).toFixed(1)}s</Typography>
          <Box>
            <Typography variant="caption" sx={{ display: 'block' }} color={event.status === 'error' ? 'error.main' : event.status === 'rejected' ? 'warning.main' : 'text.primary'}>{simulationEventLabel(event)}</Typography>
            {event.name && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontFamily: 'monospace', overflowWrap: 'anywhere' }}>{event.name}{event.data?.duration_ms != null ? ` · ${event.data.duration_ms} ms` : ''}</Typography>}
            {event.data?.input_tokens != null && <Typography variant="caption" color="text.secondary">{event.data.input_tokens} token masuk · {event.data.output_tokens ?? 0} token keluar</Typography>}
            {(event.data?.issue || event.data?.error_code) && <Typography variant="caption" color="text.secondary">{simulationIssueLabels[event.data.issue || event.data.error_code || ''] || event.data.issue || event.data.error_code}</Typography>}
          </Box>
        </Box>)}
        {log.data?.status === 'interrupted' && <Alert severity="warning">Log terhenti sebelum hasil akhir tercatat. Periksa koneksi atau proses backend.</Alert>}
        {result && <AnswerEvidence result={result} embedded />}
        {terminal && <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={() => { void download(); }} disabled={downloading}>Unduh log uji</Button>}
        <Typography variant="caption" color="text.secondary">{log.data?.content_mode === 'debug' ? 'Mode diagnostik isi aktif: log juga memuat percakapan uji dan hasil pemeriksaan. Periksa data sensitif sebelum membagikan.' : log.data?.content_mode === 'metadata' ? 'Log menyimpan tahapan, durasi, dan pemakaian token. Isi percakapan dan hasil tool tidak disimpan dalam mode standar.' : 'Detail log mengikuti pengaturan server. Periksa isinya sebelum membagikan.'} Disimpan maksimal 7 hari atau 200 pengujian terakhir per asisten.</Typography>
      </Stack>
    </Box>
    {!live && terminal && !!correctionAction && <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: .75 }}>
      {correctionAction}
    </Stack>}
    {error && <Alert severity="error">{error}</Alert>}
  </Box>;
}
