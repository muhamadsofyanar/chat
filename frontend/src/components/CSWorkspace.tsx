// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import WorkspaceIllustration from "./common/WorkspaceIllustration";
import { Alert, Box, Button, Chip, CircularProgress, Paper, Stack, Typography } from '@mui/material';
import QrCodeIcon from '@mui/icons-material/QrCode';
import ChatOutlinedIcon from '@mui/icons-material/ChatOutlined';
import CheckIcon from '@mui/icons-material/Check';
import type { Agent } from '../types';
import PageHeader from './PageHeader';

type Props = {
  name: string;
  agent?: Agent;
  loading: boolean;
  error: boolean;
  status: string;
  statusLoading: boolean;
  statusError: boolean;
  canConnect: boolean;
  canManageAI: boolean;
  knowledgeCount: number;
  knowledgeLoading: boolean;
  knowledgeError: boolean;
  unread: number;
  handoffs: number;
  connecting: boolean;
  disconnecting: boolean;
  onRetry: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onInbox: () => void;
  onHandoffs: () => void;
  onPersona: () => void;
  onKnowledge: () => void;
  onTest: () => void;
};

export default function CSWorkspace(p: Props) {
  const connected = p.status === 'connected';
  const linking = ['qr', 'pairing', 'connecting'].includes(p.status);
  const personaReady = Boolean(p.agent?.system_prompt?.trim() && p.agent?.tone);
  const sourceReady = !p.knowledgeLoading && !p.knowledgeError && p.knowledgeCount > 0;
  const steps = [
    {
      title: 'Tautkan WhatsApp',
      text: 'Buka WhatsApp di HP, pilih Perangkat tertaut, lalu scan QR.',
      done: connected,
      action: linking ? 'Lihat QR / kode' : 'Scan QR',
      onClick: p.onConnect,
      disabled: connected || !p.canConnect || p.statusLoading || p.statusError || p.connecting,
    },
    {
      title: 'Siapkan asisten',
      text: 'Atur persona, lalu tambahkan dan terbitkan pengetahuan bisnis.',
      done: personaReady && sourceReady,
      action: personaReady ? 'Isi pengetahuan' : 'Atur persona',
      onClick: personaReady ? p.onKnowledge : p.onPersona,
      disabled: !p.canManageAI,
    },
    {
      title: 'Coba jawaban AI',
      text: 'Periksa jawaban dan sumbernya sebelum mengaktifkan balasan otomatis.',
      done: false,
      action: 'Buka simulasi',
      onClick: p.onTest,
      disabled: !p.canManageAI,
    },
  ];

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title="WhatsApp Saya"
        subtitle={`Halo, ${p.name}. Kelola nomor dan percakapan yang menjadi akses Anda.`}
      />
      {p.loading ? (
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <CircularProgress size={20} />
            <Typography>Memuat ruang kerja…</Typography>
          </Stack>
        </Paper>
      ) : p.error ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={p.onRetry}>
              Coba lagi
            </Button>
          }
        >
          Ruang kerja belum bisa dimuat.
        </Alert>
      ) : !p.agent ? (
        <Paper variant="outlined" sx={{ p: 3, textAlign: 'center' }}>
          <WorkspaceIllustration kind="phone" />
          <Typography sx={{ fontWeight: 500, mt: 1, fontSize: 18 }}>Belum ada nomor yang ditugaskan</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
            Minta admin menambahkan nomor melalui Pengguna CS.
          </Typography>
          <Button variant="outlined" onClick={p.onRetry} sx={{ mt: 2 }}>
            Periksa lagi
          </Button>
        </Paper>
      ) : (
        <>
          <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              sx={{ gap: 2, alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" sx={{ gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{p.agent.name}</Typography>
                  <Chip
                    size="small"
                    variant="outlined"
                    color={p.statusError ? 'error' : connected ? 'success' : 'default'}
                    label={
                      p.statusError
                        ? 'Status belum tersedia'
                        : p.statusLoading
                          ? 'Memeriksa…'
                          : connected
                            ? 'Online'
                            : linking
                              ? 'Menunggu penautan'
                              : 'Belum tersambung'
                    }
                  />
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {p.agent.number ? `+${p.agent.number}` : 'Nomor muncul setelah berhasil ditautkan.'}
                </Typography>
              </Box>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                {p.canConnect && !connected && (
                  <Button
                    variant="contained"
                    startIcon={<QrCodeIcon />}
                    onClick={p.onConnect}
                    disabled={p.connecting || p.statusLoading || p.statusError}
                  >
                    {p.connecting ? 'Menyiapkan…' : linking ? 'Lihat QR / kode' : 'Scan QR'}
                  </Button>
                )}
                <Button
                  variant={connected ? 'contained' : 'outlined'}
                  startIcon={<ChatOutlinedIcon />}
                  onClick={p.onInbox}
                >
                  Buka Inbox
                </Button>
              </Stack>
            </Stack>
            {p.statusError && (
              <Alert
                severity="warning"
                sx={{ mt: 2 }}
                action={
                  <Button color="inherit" onClick={p.onRetry}>
                    Periksa lagi
                  </Button>
                }
              >
                Koneksi belum bisa diperiksa.
              </Alert>
            )}
            {!connected && !p.canConnect && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                Admin mengelola koneksi nomor ini. Hubungi admin untuk menautkan WhatsApp.
              </Typography>
            )}
            <Stack
              direction="row"
              sx={{
                gap: 2.5,
                mt: 2,
                pt: 2,
                borderTop: '1px solid',
                borderColor: 'divider',
                flexWrap: 'wrap',
                alignItems: 'center',
              }}
            >
              <Typography variant="body2">
                <strong>{p.unread}</strong> belum dibaca
              </Typography>
              <Button
                onClick={p.onHandoffs}
                color={p.handoffs ? 'warning' : 'inherit'}
                sx={{ minHeight: 36 }}
              >
                {p.handoffs} butuh CS
              </Button>
              {connected && p.canConnect && (
                <Button
                  color="inherit"
                  onClick={p.onDisconnect}
                  disabled={p.disconnecting}
                  sx={{ ml: { sm: 'auto' }, color: 'text.secondary' }}
                >
                  {p.disconnecting ? 'Memutus…' : 'Putuskan koneksi'}
                </Button>
              )}
            </Stack>
          </Paper>

          {(p.canConnect || p.canManageAI) && (
            <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
              <Typography sx={{ fontWeight: 700, mb: 2 }}>Mulai dari sini</Typography>
              <Stack spacing={2} divider={<Box sx={{ borderBottom: '1px solid', borderColor: 'divider' }} />}>
                {steps
                  .filter((_, i) => (i === 0 ? p.canConnect : p.canManageAI))
                  .map((s, i) => (
                    <Stack key={s.title} direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
                      <Box
                        sx={{
                          width: 30,
                          height: 30,
                          display: 'grid',
                          placeItems: 'center',
                          borderRadius: '6px',
                          border: '1px solid',
                          borderColor: s.done ? 'primary.main' : 'divider',
                          color: s.done ? 'primary.main' : 'text.secondary',
                          bgcolor: s.done ? 'action.selected' : 'background.default',
                          flexShrink: 0,
                          fontWeight: 700,
                        }}
                      >
                        {s.done ? <CheckIcon fontSize="small" /> : i + 1}
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 600 }}>{s.title}</Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                          {s.text}
                        </Typography>
                        <Button
                          variant="outlined"
                          sx={{ mt: 1.25 }}
                          onClick={s.onClick}
                          disabled={s.disabled}
                        >
                          {s.done
                            ? s.title === 'Tautkan WhatsApp'
                              ? 'Sudah tersambung'
                              : 'Periksa pengaturan'
                            : s.action}
                        </Button>
                      </Box>
                    </Stack>
                  ))}
              </Stack>
            </Paper>
          )}
          {p.canManageAI && (
            <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                sx={{ gap: 1.5, alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
              >
                <Box>
                  <Typography sx={{ fontWeight: 700 }}>Asisten untuk nomor ini</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                    {p.agent.ai_enabled ? 'Balasan otomatis aktif.' : 'Balasan otomatis belum aktif.'}{' '}
                    {p.knowledgeLoading
                      ? 'Memuat pengetahuan…'
                      : p.knowledgeError
                        ? 'Pengetahuan belum bisa dimuat.'
                        : `${p.knowledgeCount} pengetahuan aktif.`}
                  </Typography>
                </Box>
                <Button variant="outlined" onClick={p.onKnowledge}>
                  Kelola pengetahuan
                </Button>
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: 'block' }}>
                Persona dan pengetahuan mengikuti nomor ini. Jika dikelola bersama, perubahan berlaku untuk
                semua CS yang mengaksesnya.
              </Typography>
            </Paper>
          )}
        </>
      )}
    </Stack>
  );
}
