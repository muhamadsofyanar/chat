// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import type { ReactNode } from 'react';
import {
  Alert, Box, Button, ButtonBase, Chip, Divider, Paper, Skeleton, Stack,
  Switch, Typography,
} from '@mui/material';
import SectionCard from './common/SectionCard';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined';
import InboxIcon from '@mui/icons-material/InboxOutlined';
import KnowledgeIcon from '@mui/icons-material/MenuBookOutlined';
import QrCodeIcon from '@mui/icons-material/QrCode';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import PhoneIcon from '@mui/icons-material/PhoneAndroidOutlined';
import type { Agent, Handoff } from '../types';
import type { LoadState } from './dashboardState';

type Props = {
  agent?: Agent;
  reminders?: ReactNode;
  states: Record<'agents' | 'connection' | 'unread' | 'knowledge' | 'handoffs' | 'statuses', LoadState>;
  connection: { status: string; label: string; number: string; name: string };
  unreadCount: number;
  knowledgeCount: number;
  connectedCount: number;
  agentCount: number;
  handoffs: Handoff[];
  setupIssues: string[];
  aiEnabled: boolean;
  autoRead: boolean;
  saving: boolean;
  connecting: boolean;
  disconnecting: boolean;
  onAdd: () => void;
  onRetry: () => void;
  onInbox: (sender?: string) => void;
  onHandoffs: () => void;
  onKnowledge: () => void;
  onAssistant: () => void;
  onManage: () => void;
  onSettings: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onToggleAI: (enabled: boolean) => void;
  onToggleAutoRead: (enabled: boolean) => void;
};

const panelSx = { borderRadius: '8px', overflow: 'hidden', boxShadow: 'none', bgcolor: 'background.paper' };

function Panel({ title, description, action, children }: {
  title: string; description?: string; action?: ReactNode; children: ReactNode;
}) {
  return <SectionCard title={title} description={description} action={action} flush><Box sx={{ pt: 2 }}>{children}</Box></SectionCard>;
}

function Metric({ label, value, detail, icon, state, onClick, attention = false }: {
  label: string; value: string; detail: string; icon: ReactNode; state: LoadState; onClick: () => void; attention?: boolean;
}) {
  return (
    <Paper variant="outlined" sx={{ ...panelSx, '&:hover': { borderColor: 'text.secondary' } }}>
      <ButtonBase onClick={onClick} aria-label={`${label}: ${state === 'error' ? 'belum tersedia' : value}`} sx={{ display: 'block', width: '100%', height: '100%', textAlign: 'left', p: { xs: 2, sm: 2.5 }, '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -3 } }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          <Typography component="h2" variant="body2" sx={{ fontWeight: 500 }}>{label}</Typography>
          <Box sx={{ display: 'flex', color: attention ? 'warning.main' : 'text.secondary', '& svg': { fontSize: 18 } }}>{icon}</Box>
        </Stack>
        {state === 'loading' ? <Skeleton width={72} height={42} /> : (
          <Typography sx={{ mt: 2, fontSize: state === 'error' ? 16 : 28, lineHeight: 1.2, fontWeight: 600, fontVariantNumeric: 'tabular-nums', letterSpacing: '-.035em', color: state === 'error' ? 'error.main' : 'text.primary' }}>
            {state === 'error' ? 'Belum tersedia' : value}
          </Typography>
        )}
        <Typography variant="caption" sx={{ display: 'block', mt: .75 }}>{detail}</Typography>
      </ButtonBase>
    </Paper>
  );
}

function receivedAt(value?: string) {
  if (!value) return 'Waktu belum tersedia';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Waktu belum tersedia';
  return date.toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function DashboardOverview(props: Props) {
  const { agent, states, connection, handoffs, setupIssues } = props;
  const connected = states.connection === 'ready' && connection.status === 'connected';
  const connecting = connection.status === 'connecting' || connection.status === 'qr' || connection.status === 'pairing';
  const selectedState = (state: LoadState) => agent ? state : 'loading';
  const number = connection.number || agent?.number;
  const controlDisabled = props.saving || states.agents !== 'ready';
  const hasError = Object.values(states).includes('error');

  if (states.agents === 'loading') {
    return <Box aria-label="Memuat dashboard" role="status"><Skeleton height={130} variant="rounded" /><Skeleton height={280} sx={{ mt: 2 }} variant="rounded" /></Box>;
  }
  if (states.agents === 'error' && !agent) {
    return <Alert severity="error" action={<Button color="inherit" onClick={props.onRetry}>Coba lagi</Button>}>Daftar nomor belum dapat dimuat.</Alert>;
  }
  if (!agent && props.agentCount === 0) {
    return (
      <Paper variant="outlined" sx={{ ...panelSx, px: 3, py: 6, textAlign: 'center' }}>
        <PhoneIcon sx={{ fontSize: 36, color: 'primary.main', mb: 1.5 }} />
        <Typography component="h2" sx={{ fontWeight: 600, fontSize: 20 }}>Mulai dengan nomor WhatsApp pertama</Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 2.5 }}>Tambahkan CS, tautkan WhatsApp, lalu kelola percakapan dari sini.</Typography>
        <Button variant="contained" onClick={props.onAdd}>Tambah nomor</Button>
      </Paper>
    );
  }

  return (
    <Stack spacing={{ xs: 2, md: 2.5 }}>
      {hasError && <Alert severity="warning" action={<Button color="inherit" onClick={props.onRetry}>Coba lagi</Button>}>Sebagian data belum dapat diperbarui. Periksa kembali sebelum mengambil tindakan.</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }, gap: { xs: 1.25, sm: 2 } }}>
        <Metric label="Belum dibaca" value={props.unreadCount.toLocaleString('id-ID')} detail="Pesan · nomor terpilih" icon={<InboxIcon />} state={selectedState(states.unread)} onClick={() => props.onInbox()} />
        <Metric label="Butuh CS" value={handoffs.length.toLocaleString('id-ID')} detail="Percakapan · nomor terpilih" icon={<SupportAgentIcon />} state={selectedState(states.handoffs)} onClick={props.onHandoffs} attention={states.handoffs === 'ready' && handoffs.length > 0} />
        <Metric label="Pengetahuan aktif" value={props.knowledgeCount.toLocaleString('id-ID')} detail="Sumber AI · nomor terpilih" icon={<KnowledgeIcon />} state={selectedState(states.knowledge)} onClick={props.onKnowledge} />
        <Metric label="Nomor tersambung" value={`${props.connectedCount} / ${props.agentCount}`} detail="Seluruh nomor WhatsApp" icon={<PhoneIcon />} state={states.statuses} onClick={props.onManage} />
      </Box>

      {props.reminders}

      {agent && states.connection === 'ready' && !connected && (
        <Alert severity={connecting ? 'info' : 'warning'} icon={<QrCodeIcon fontSize="small" />} action={<Button color="inherit" onClick={props.onConnect} disabled={props.connecting}>{connecting ? 'Lihat koneksi' : 'Tautkan'}</Button>}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{connecting ? 'Koneksi WhatsApp sedang disiapkan' : 'WhatsApp belum tersambung'}</Typography>
          <Typography variant="caption">{connecting ? 'Selesaikan proses penautan untuk mulai menerima pesan.' : 'Tautkan kembali nomor ini agar layanan dapat menerima dan mengirim pesan.'}</Typography>
        </Alert>
      )}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1.65fr) minmax(290px, 1fr)' }, gap: 2, alignItems: 'start' }}>
        <Stack spacing={2} sx={{ minWidth: 0 }}>
          <Panel title="Perlu ditangani" description="Percakapan yang membutuhkan bantuan CS." action={<Chip label={states.handoffs === 'error' ? 'Belum tersedia' : states.handoffs === 'ready' ? `${handoffs.length} antrean` : 'Memeriksa'} color={states.handoffs === 'ready' && handoffs.length > 0 ? 'warning' : 'default'} variant="outlined" sx={{ fontWeight: 500, flexShrink: 0 }} />}>
            {states.handoffs === 'loading' || !agent ? (
              <Box aria-label="Memuat antrean" role="status" sx={{ p: 2 }}>{[0, 1, 2].map(i => <Skeleton key={i} height={62} />)}</Box>
            ) : states.handoffs === 'error' ? (
              <Box sx={{ p: 2 }}><Alert severity="error">Antrean belum dapat dimuat.</Alert></Box>
            ) : handoffs.length === 0 ? (
              <Stack sx={{ px: 3, py: 4, alignItems: 'center', textAlign: 'center' }}>
                <Box sx={{ display: 'grid', placeItems: 'center', width: 56, height: 56, bgcolor: 'action.selected', color: 'primary.main', borderRadius: '8px', mb: 1.5 }}><CheckCircleOutlineIcon /></Box>
                <Typography sx={{ fontWeight: 600 }}>Tidak ada antrean yang perlu ditangani</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1.5 }}>Percakapan yang membutuhkan bantuan akan muncul di sini.</Typography>
                <Button onClick={() => props.onInbox()} endIcon={<ArrowForwardIcon fontSize="small" />} sx={{ borderRadius: '8px' }}>Buka Inbox</Button>
              </Stack>
            ) : (
              <>
                <Stack component="ul" aria-label="Antrean percakapan nomor terpilih" sx={{ p: { xs: 1, sm: 1.5 }, m: 0, listStyle: 'none', gap: 0.75 }}>
                  {handoffs.slice(0, 5).map(handoff => <Box component="li" key={handoff.id}>
                    <ButtonBase onClick={() => props.onInbox(handoff.sender)} aria-label={`Balas ${handoff.sender}`} sx={{ width: '100%', textAlign: 'left', p: 1.25, borderRadius: '6px', display: 'flex', alignItems: 'center', gap: 1.5, '&:hover': { bgcolor: 'action.hover' }, '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' } }}>
                      <Box sx={{ width: 38, height: 38, borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0, bgcolor: 'action.selected', color: 'primary.main', fontWeight: 600 }}>{handoff.sender.slice(-2)}</Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
                          <Typography noWrap sx={{ fontSize: 13, fontWeight: 600 }}>+{handoff.sender.replace(/^\+/, '')}</Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>{receivedAt(handoff.created_at)}</Typography>
                        </Stack>
                        <Typography noWrap variant="body2" color="text.secondary" sx={{ mt: .25 }}>{handoff.last_msg || 'Pesan belum tersedia'}</Typography>
                      </Box>
                      <ArrowForwardIcon sx={{ color: 'primary.main', fontSize: 18, flexShrink: 0 }} />
                    </ButtonBase>
                  </Box>)}
                </Stack>
                <Stack direction="row" sx={{ px: { xs: 2, sm: 3 }, py: 1.5, borderTop: '1px solid', borderColor: 'divider', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                  <Typography variant="caption">{Math.min(handoffs.length, 5)} dari {handoffs.length} percakapan</Typography>
                  <Button onClick={props.onHandoffs} endIcon={<ArrowForwardIcon fontSize="small" />} sx={{ borderRadius: '8px' }}>Lihat antrean</Button>
                </Stack>
              </>
            )}
          </Panel>

          <Panel title="Asisten AI" description="Kelengkapan pengaturan untuk nomor ini.">
            <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ px: { xs: 2, sm: 3 }, pb: 2.5, gap: 2, alignItems: { sm: 'center' }, justifyContent: 'space-between' }}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{states.agents === 'error' ? 'Pengaturan belum dapat diperbarui' : setupIssues.length ? 'Pengaturan belum lengkap' : 'Pengaturan dasar lengkap'}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {setupIssues.length ? `Lengkapi dan simpan ${setupIssues.join(' dan ').toLowerCase()} sebelum mengaktifkan AI.` : 'Persona dan gaya bahasa sudah tersimpan.'}
                </Typography>
              </Box>
              <Button variant="outlined" onClick={props.onAssistant} sx={{ flexShrink: 0, borderRadius: '8px' }}>Kelola Asisten AI</Button>
            </Stack>
            {states.knowledge === 'ready' && props.knowledgeCount === 0 && <Box sx={{ px: 2, pb: 2 }}><Alert severity="info">Tambahkan pengetahuan aktif agar AI memiliki referensi bisnis.</Alert></Box>}
          </Panel>
        </Stack>

        <Panel title="Detail nomor" action={<Chip label={connection.label} variant="outlined" color={states.connection === 'error' ? 'error' : connected ? 'success' : states.connection === 'loading' ? 'default' : 'warning'} sx={{ fontWeight: 500 }} />}>
          <Box component="dl" sx={{ m: 0, px: { xs: 2, sm: 3 }, pb: 2.5, display: 'grid', gridTemplateColumns: '90px minmax(0, 1fr)', gap: 1.5, '& dt': { fontSize: 12, color: 'text.secondary' }, '& dd': { m: 0, fontSize: 13, fontWeight: 600, overflowWrap: 'anywhere' } }}>
            <Box component="dt">Nama CS</Box><Box component="dd">{agent?.name || 'Belum dipilih'}</Box>
            <Box component="dt">WhatsApp</Box><Box component="dd">{states.connection === 'loading' ? <Skeleton width={110} /> : number ? `+${number.replace(/^\+/, '')}` : 'Belum tertaut'}</Box>
            {connection.name && <><Box component="dt">Nama akun</Box><Box component="dd">{connection.name}</Box></>}
            <Box component="dt">Jam layanan</Box><Box component="dd">{agent?.business_hours_enabled ? `${agent.business_start || 'Belum diatur'} – ${agent.business_end || 'Belum diatur'}` : 'Sepanjang hari'}</Box>
          </Box>
          <Divider />
          <Box sx={{ px: { xs: 2, sm: 3 } }}>
            <Stack direction="row" sx={{ py: 1.75, alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
              <Box><Typography component="label" htmlFor="dashboard-ai-toggle" sx={{ fontSize: 13, fontWeight: 600 }}>Balasan AI</Typography><Typography variant="caption" sx={{ display: 'block', mt: 0.25 }}>{props.aiEnabled ? connected ? 'Diaktifkan untuk nomor ini' : 'Diaktifkan · menunggu koneksi' : 'Nonaktif'}</Typography></Box>
              <Switch id="dashboard-ai-toggle" size="small" checked={props.aiEnabled} disabled={controlDisabled || !agent} onChange={event => props.onToggleAI(event.target.checked)} />
            </Stack>
            <Divider />
            <Stack direction="row" sx={{ py: 1.75, alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
              <Box><Typography component="label" htmlFor="dashboard-read-toggle" sx={{ fontSize: 13, fontWeight: 600 }}>Tanda dibaca</Typography><Typography variant="caption" sx={{ display: 'block', mt: 0.25 }}>{props.autoRead ? 'Saat pesan masuk' : 'Saat akan dibalas'}</Typography></Box>
              <Switch id="dashboard-read-toggle" size="small" checked={props.autoRead} disabled={controlDisabled || !agent} onChange={event => props.onToggleAutoRead(event.target.checked)} />
            </Stack>
          </Box>
          <Divider />
          <Stack spacing={1} sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'action.hover' }}>
            <Button variant={connected ? 'outlined' : 'contained'} startIcon={<QrCodeIcon />} onClick={props.onConnect} disabled={!agent || props.connecting || states.connection !== 'ready'} sx={{ borderRadius: '8px' }}>{connected ? 'Sambungkan ulang' : connecting ? 'Lihat koneksi' : 'Tautkan WhatsApp'}</Button>
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
              <Button color="inherit" onClick={props.onSettings}>Pengaturan</Button>
              {connected && <Button color="error" onClick={props.onDisconnect} disabled={props.disconnecting}>Putuskan</Button>}
            </Stack>
          </Stack>
        </Panel>
      </Box>
    </Stack>
  );
}
