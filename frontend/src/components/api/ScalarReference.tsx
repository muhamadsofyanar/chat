// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, LinearProgress, Paper, Stack, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import DownloadIcon from '@mui/icons-material/DownloadOutlined';
import KeyIcon from '@mui/icons-material/VpnKeyOutlined';
import RefreshIcon from '@mui/icons-material/RefreshOutlined';
import { getApiBase, ENDPOINTS } from './reference';
import { buildOpenApiDocument } from './openapi';
import { buildReferenceFrame } from './referenceFrame';
import ApiReferenceFallback from './ApiReferenceFallback';

const document = buildOpenApiDocument(getApiBase());
type LoadState = 'loading' | 'ready' | 'failed';

function downloadDocument() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' }));
  const link = window.document.createElement('a');
  link.href = url;
  link.download = 'chatloop-openapi.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ScalarReference({ agentId, onManageKey }: { agentId: number; onManageKey: () => void }) {
  const theme = useTheme();
  const instanceId = useId();
  const frame = useRef<HTMLIFrameElement>(null);
  const [attempt, setAttempt] = useState(0);
  const frameId = `${instanceId}:${agentId}:${attempt}:${theme.palette.mode}`;
  const [load, setLoad] = useState<{ id: string; status: LoadState }>({ id: '', status: 'loading' });
  const status = load.id === frameId ? load.status : 'loading';
  const html = useMemo(() => {
    const scriptUrl = new URL(`${import.meta.env.BASE_URL}vendor/scalar-1.59.3.js`, window.location.origin);
    // A previous server may have cached index.html at this URL. Each view/retry
    // must be able to fetch the corrected asset instead of reusing that response.
    scriptUrl.searchParams.set('view', frameId);
    return buildReferenceFrame({ id: frameId, document, parentOrigin: window.location.origin,
      scriptUrl: scriptUrl.href, mode: theme.palette.mode,
      colors: { background: theme.palette.background.paper, surface: theme.palette.background.default,
        text: theme.palette.text.primary, muted: theme.palette.text.secondary, accent: theme.palette.primary.main, border: theme.palette.divider },
    });
  }, [frameId, theme]);

  useEffect(() => {
    // Parent timeout also handles a blocked inline script or an unresponsive frame.
    const timeout = window.setTimeout(() => setLoad({ id: frameId, status: 'failed' }), 15000);
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== window.location.origin
        || event.data?.type !== 'chatloop-api-reference' || event.data.id !== frameId
        || !['ready', 'failed'].includes(event.data.status)) return;
      window.clearTimeout(timeout);
      setLoad({ id: frameId, status: event.data.status });
    };
    window.addEventListener('message', receive);
    return () => { window.clearTimeout(timeout); window.removeEventListener('message', receive); };
  }, [frameId]);

  return <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ p: { xs: 2, sm: 2.5 }, alignItems: { sm: 'center' }, justifyContent: 'space-between', borderBottom: '1px solid', borderColor: 'divider' }}>
      <Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>Referensi API</Typography>
        <Typography variant="body2" color="text.secondary">{ENDPOINTS.length} endpoint · Cari panduan dan salin contoh sesuai aplikasi Anda.</Typography>
      </Box>
      <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', flexShrink: 0 }}>
        <Button size="small" color="inherit" startIcon={<KeyIcon />} onClick={onManageKey}>Kelola API key</Button>
        <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={downloadDocument}>Unduh OpenAPI</Button>
      </Stack>
    </Stack>
    {status === 'loading' && <LinearProgress aria-label="Memuat dokumentasi API" />}
    {status === 'failed' ? <>
      <Alert severity="info" sx={{ m: 2 }} action={<Button color="inherit" size="small" startIcon={<RefreshIcon />} onClick={() => setAttempt(value => value + 1)}>Muat ulang</Button>}>
        Tampilan interaktif belum bisa dimuat. Anda tetap dapat membaca referensi di bawah atau mengunduh OpenAPI.
      </Alert>
      <ApiReferenceFallback />
    </> : <Box component="iframe" ref={frame} key={frameId} title="Dokumentasi interaktif REST API ChatLoop" srcDoc={html}
      sx={{ display: 'block', width: '100%', height: 'min(900px, 80vh)', minHeight: { xs: 480, sm: 640 }, border: 0, bgcolor: 'background.paper' }} />}
  </Paper>;
}
