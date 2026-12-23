// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState, type ReactNode } from 'react';
import {
  Alert, Box, Button, ButtonBase, Collapse, Divider, IconButton, ListItemIcon,
  Menu, MenuItem, Paper, Skeleton, Stack, Switch, Tooltip, Typography,
} from '@mui/material';
import DeviceHealth, { DeviceHealthAlerts } from './DeviceHealth';
import { useDeviceHealth } from './dashboard/useDeviceHealth';
import AdLeadsCard from './dashboard/AdLeadsCard';
import { disclosureRow, interactiveRow, panelFrame, panelHeader, panelInset, settingRow } from './dashboard/overviewStyles';
import EmptyState from './common/EmptyState';
import WorkspaceIllustration from './common/WorkspaceIllustration';
import { displayNumber } from './inbox/contactDirectory';
import ChevronIcon from '@mui/icons-material/ChevronRightRounded';
import ExpandIcon from '@mui/icons-material/ExpandMoreRounded';
import MoreIcon from '@mui/icons-material/MoreVertRounded';
import SparkIcon from '@mui/icons-material/AutoAwesomeOutlined';
import GreetingIcon from '@mui/icons-material/WavingHandOutlined';
import TimeIcon from '@mui/icons-material/AccessTimeRounded';
import ManageIcon from '@mui/icons-material/ManageAccountsOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForwardRounded';
import InboxIcon from '@mui/icons-material/InboxOutlined';
import KnowledgeIcon from '@mui/icons-material/MenuBookOutlined';
import QrCodeIcon from '@mui/icons-material/QrCode';
import SupportAgentIcon from '@mui/icons-material/SupportAgentOutlined';
import PhoneIcon from '@mui/icons-material/PhoneAndroidOutlined';
import PersonIcon from '@mui/icons-material/PersonOutlineRounded';
import AssistantIcon from '@mui/icons-material/SmartToyOutlined';
import OptionsIcon from '@mui/icons-material/SettingsOutlined';
import ChatIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import DevicesIcon from '@mui/icons-material/DevicesOutlined';
import DisconnectIcon from '@mui/icons-material/LinkOffRounded';
import ReadIcon from '@mui/icons-material/DoneAllRounded';
import SettingsIcon from '@mui/icons-material/TuneRounded';
import type { Agent, Handoff } from '../types';
import type { LoadState } from './dashboardState';

type Props = {
  agent?: Agent;
  reminders?: ReactNode;
  showDeviceHealth?: boolean;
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
  onInbox: (sender: string) => void;
  onUnread: () => void;
  onAdContacts: (key: string) => void;
  onHandoffs: () => void;
  onKnowledge: () => void;
  onAssistant: () => void;
  onManage: () => void;
  onNavigate: (id: string) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onToggleAI: (enabled: boolean) => void;
  onToggleAutoRead: (enabled: boolean) => void;
};

const wide = '@container overview (min-width: 700px)';
const roomy = '@container overview (min-width: 880px)';
const overview = { containerType: 'inline-size', containerName: 'overview', gap: 2 };
const columns = {
  display: 'grid', gap: 2, alignItems: 'start', gridTemplateColumns: 'minmax(0, 1fr)',
  [wide]: { gridTemplateColumns: 'minmax(0, 1.45fr) minmax(330px, 1fr)' },
};

function LoadingOverview() {
  const placeholder = { ...panelFrame, '@media (prefers-reduced-motion: reduce)': { animation: 'none' } };
  return <Stack aria-label="Memuat dashboard" role="status" sx={overview}>
    <Skeleton variant="rounded" sx={{ ...placeholder, height: 158, [wide]: { height: 102 } }} />
    <Box sx={columns}>
      <Stack sx={{ gap: 2 }}>
        <Skeleton variant="rounded" height={140} sx={placeholder} />
        <Skeleton variant="rounded" height={184} sx={placeholder} />
      </Stack>
      <Skeleton variant="rounded" height={340} sx={placeholder} />
    </Box>
  </Stack>;
}

function Metric({ label, value, icon, state, onClick, color }: {
  label: string; value: string; icon: ReactNode; state: LoadState; onClick: () => void; color: string;
}) {
  const display = state === 'error' ? 'Belum tersedia' : state === 'loading' ? 'Memuat' : value;
  return <ButtonBase onClick={onClick} aria-label={label + ': ' + display} aria-busy={state === 'loading'}
    sx={{
      ...interactiveRow, borderRadius: '12px', gap: 1.5, minWidth: 0, py: 1, px: .25,
      '&:hover, &.Mui-focusVisible': { bgcolor: 'action.hover' },
      [wide]: { py: 1.5 },
      [roomy]: { textAlign: 'left' },
    }}>
    <Box sx={{ display: 'none', color, [roomy]: { display: 'flex' } }}>{icon}</Box>
    <Box sx={{ minWidth: 0 }}>
      {state === 'loading' ? <Skeleton width={40} height={34} sx={{ mx: 'auto', [roomy]: { ml: 0 } }} /> :
        <Typography sx={{ fontSize: { xs: 24, sm: 28 }, fontVariantNumeric: 'tabular-nums', lineHeight: '34px', overflowWrap: 'anywhere' }}>
          {state === 'error' ? '—' : value}
        </Typography>}
      <Typography color="text.secondary" sx={{ fontSize: { xs: 12, sm: 14 }, lineHeight: 1.45 }}>{label}</Typography>
    </Box>
  </ButtonBase>;
}

function NumberSummary({ agent, connection, states, handoffs, ...props }: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const ready = states.connection === 'ready' && connection.status !== 'unavailable';
  const connected = ready && connection.status === 'connected';
  const pairing = ['connecting', 'qr', 'pairing'].includes(connection.status);
  const number = connection.number || agent?.number;
  const busy = !agent || props.connecting || props.disconnecting || !ready;
  const totalsState = states.agents !== 'ready' ? states.agents : states.statuses === 'ready' ? states.connection : states.statuses;
  const selectAction = (action: () => void) => { setAnchor(null); action(); };
  return <Box component="section" aria-label="Ringkasan WhatsApp" sx={{
    ...panelFrame, bgcolor: 'var(--color-surface-muted)', p: 1, display: 'grid', gap: .5,
    gridTemplateColumns: 'minmax(0, 1fr)',
    [wide]: { gridTemplateColumns: 'minmax(304px,1.15fr) minmax(0,2fr)', alignItems: 'center', p: 1.5, gap: 1 },
  }}>
    <Box sx={{ pl: 1, pr: .25, py: 1, [roomy]: { pl: 1.5, pr: 1 } }}>
      <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center' }}>
        <Box sx={{ width: 44, height: 44, [roomy]: { width: 52, height: 52 }, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center',
          bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)' }}>
          <PhoneIcon sx={{ fontSize: 24 }} />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography component="h2" sx={{ fontSize: 16, [roomy]: { fontSize: 18 }, lineHeight: 1.4, fontWeight: 500, overflowWrap: 'anywhere' }}>{agent?.name}</Typography>
          <Stack direction="row" sx={{ alignItems: 'center', gap: 1.25, flexWrap: 'wrap', rowGap: .25, mt: .5 }}>
            <Typography component="div" color="text.secondary" sx={{ fontSize: 13, [roomy]: { fontSize: 14 }, overflowWrap: 'anywhere' }}>
              {states.connection === 'loading' ? <Skeleton width={110} /> :
                number ? displayNumber(number.replace(/^\+/, '')) : ready ? 'Belum tertaut' : 'Nomor belum tersedia'}
            </Typography>
            <Typography component="span" sx={{
              display: 'inline-flex', gap: .6, alignItems: 'center', fontSize: 12, fontWeight: 500,
              color: connected ? 'success.main' : ready ? 'warning.main' : 'text.secondary',
              '&::before': { content: '""', width: 7, height: 7, borderRadius: '50%', bgcolor: 'currentColor', flexShrink: 0 },
            }}>{connection.label}</Typography>
          </Stack>
          {ready && connection.name && connection.name !== agent?.name &&
            <Typography color="text.secondary" sx={{ fontSize: 13, overflowWrap: 'anywhere' }}>{connection.name}</Typography>}
        </Box>
        {connected && <>
          <Tooltip title="Opsi koneksi">
            <IconButton aria-label="Opsi koneksi" aria-haspopup="menu" aria-expanded={!!anchor}
              onClick={event => setAnchor(event.currentTarget)}><MoreIcon /></IconButton>
          </Tooltip>
          <Menu open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)}>
            <MenuItem disabled={busy} onClick={() => selectAction(props.onConnect)}>
              <ListItemIcon><QrCodeIcon /></ListItemIcon>Sambungkan ulang
            </MenuItem>
            <MenuItem disabled={busy} onClick={() => selectAction(props.onDisconnect)} sx={{ color: 'error.main' }}>
              <ListItemIcon><DisconnectIcon color="error" /></ListItemIcon>Putuskan
            </MenuItem>
          </Menu>
        </>}
      </Stack>
      {!connected && ready && <Button variant="contained" startIcon={<QrCodeIcon />} disabled={busy}
        sx={{ mt: 1.5 }} onClick={props.onConnect}>{pairing ? 'Lihat koneksi' : 'Tautkan WhatsApp'}</Button>}
    </Box>
    <Box sx={{ borderTop: '1px solid', borderTopColor: 'divider', pt: .75, display: 'grid',
      gridTemplateColumns: 'repeat(3, minmax(0,1fr))', [wide]: { borderTop: 0, borderLeft: '1px solid', borderLeftColor: 'divider', pt: 0, pl: 1 } }}>
      <Metric label="Belum dibaca" value={props.unreadCount.toLocaleString('id-ID')} color="primary.main"
        icon={<InboxIcon />} state={states.unread} onClick={props.onUnread} />
      <Metric label="Butuh CS" value={handoffs.length.toLocaleString('id-ID')} color={handoffs.length ? 'warning.main' : 'text.secondary'}
        icon={<SupportAgentIcon />} state={states.handoffs} onClick={props.onHandoffs} />
      <Metric label="Nomor online" value={props.connectedCount + '/' + props.agentCount} color="text.secondary"
        icon={<DevicesIcon />} state={totalsState} onClick={props.onManage} />
    </Box>
  </Box>;
}

function receivedAt(value?: string) {
  if (!value) return 'Waktu belum tersedia';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Waktu belum tersedia';
  return date.toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function ConversationQueue({ state, handoffs, onInbox, onHandoffs }: {
  state: LoadState; handoffs: Handoff[]; onInbox: Props['onInbox']; onHandoffs: Props['onHandoffs'];
}) {
  return <Paper component="section" aria-label="Antrean CS" variant="outlined" sx={panelFrame}>
    <Box sx={{ ...panelHeader, '@container overview (max-width: 335px)': { '& > svg': { display: 'none' } } }}>
      <ChatIcon />
      <Typography component="h2">Perlu ditangani</Typography>
      <Button size="small" onClick={onHandoffs} endIcon={<ArrowForwardIcon />}
        sx={{ mr: -1.5, fontSize: { xs: 13, sm: 14 }, minHeight: 40, flexShrink: 0 }}>Lihat antrean</Button>
    </Box>
    {state === 'loading' ? (
      <Box aria-label="Memuat antrean" role="status" sx={{ px: panelInset, pb: 1.5 }}><Skeleton height={68} /></Box>
    ) : state === 'error' ? (
      <Typography color="error.main" variant="body2" sx={{ px: panelInset, pt: 1, pb: panelInset }}>Antrean belum dapat dimuat.</Typography>
    ) : handoffs.length === 0 ? (
      <Stack direction="row" sx={{ alignItems: 'center', px: panelInset, pb: panelInset, gap: 1.5 }}>
        <Box sx={{ flexShrink: 0 }}><WorkspaceIllustration kind="done" size={84} /></Box>
        <Typography variant="body2" color="text.secondary">Belum ada chat yang membutuhkan CS.</Typography>
      </Stack>
    ) : (
      <Stack component="ul" aria-label="Antrean percakapan nomor terpilih" sx={{ px: 1, pb: 1, m: 0, listStyle: 'none' }}>
        {handoffs.slice(0, 3).map(handoff => <Box component="li" key={handoff.id}>
          <ButtonBase onClick={() => onInbox(handoff.sender)} aria-label={'Balas ' + handoff.sender}
            sx={{ ...interactiveRow, width: '100%', textAlign: 'left', py: 1.5, px: { xs: 1, sm: 1.5 }, borderRadius: '12px', gap: 1.5 }}>
            <Box sx={{ width: 40, height: 40, borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0,
              bgcolor: 'action.selected', color: 'primary.main' }}><PersonIcon /></Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', gap: 1, flexWrap: 'wrap', rowGap: 0 }}>
                <Typography sx={{ fontSize: 15, fontWeight: 500, overflowWrap: 'anywhere' }}>{displayNumber(handoff.sender.replace(/^\+/, ''))}</Typography>
                <Typography variant="caption" color="text.secondary">{receivedAt(handoff.created_at)}</Typography>
              </Stack>
              <Typography noWrap variant="body2" color="text.secondary" title={handoff.last_msg}>{handoff.last_msg || 'Pesan belum tersedia'}</Typography>
            </Box>
            <ChevronIcon sx={{ color: 'text.secondary', fontSize: 20 }} />
          </ButtonBase>
        </Box>)}
      </Stack>
    )}
  </Paper>;
}

function Setting({ title, detail, icon, onClick, attention = false }: {
  title: string; detail?: string; icon: ReactNode; onClick: () => void; attention?: boolean;
}) {
  return <ButtonBase onClick={onClick} sx={{ ...settingRow, ...interactiveRow, textAlign: 'left' }}>
    {icon}
    <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 1 }}>
      <Typography sx={{ fontSize: 14 }}>{title}</Typography>
      {detail && <Typography sx={{ fontSize: 13, overflowWrap: 'anywhere' }} color={attention ? 'warning.main' : 'text.secondary'}>{detail}</Typography>}
    </Box>
    <ChevronIcon />
  </ButtonBase>;
}

function Configuration({ agent, states, setupIssues, children, ...props }: Props & { children?: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const controlDisabled = props.saving || states.agents !== 'ready' || !agent;
  const toggleRow = { ...settingRow, ...(!controlDisabled && { ...interactiveRow, cursor: 'pointer' }) };
  const knowledge = states.knowledge === 'ready'
    ? props.knowledgeCount ? props.knowledgeCount.toLocaleString('id-ID') + ' aktif' : 'Tambahkan'
    : states.knowledge === 'error' ? 'Belum tersedia' : 'Memuat…';
  return <Paper component="section" aria-labelledby="dashboard-config" variant="outlined" sx={{ ...panelFrame, pb: 1 }}>
    <Box sx={panelHeader}>
      <SettingsIcon />
      <Typography component="h2" id="dashboard-config">Konfigurasi nomor</Typography>
    </Box>
    <Box component="label" sx={toggleRow}>
      <SparkIcon />
      <Typography component="span" sx={{ fontSize: 14, flex: 1 }}>Balasan AI otomatis</Typography>
      <Switch id="dashboard-ai-toggle" checked={props.aiEnabled} disabled={controlDisabled}
        onChange={event => props.onToggleAI(event.target.checked)} />
    </Box>
    <Setting title="Asisten AI" icon={<AssistantIcon />} onClick={props.onAssistant}
      detail={states.agents === 'error' ? 'Belum tersedia' : setupIssues.length ? 'Lengkapi profil' : 'Profil & gaya bahasa'}
      attention={setupIssues.length > 0} />
    <Setting title="Pengetahuan AI" icon={<KnowledgeIcon />} onClick={props.onKnowledge} detail={knowledge}
      attention={states.knowledge === 'error' || (states.knowledge === 'ready' && !props.knowledgeCount)} />
    <Divider sx={{ mx: panelInset, my: .75 }} />
    <ButtonBase aria-expanded={expanded} aria-controls="dashboard-options" onClick={() => setExpanded(!expanded)}
      sx={disclosureRow}>
      <OptionsIcon /> Pengaturan lainnya <ExpandIcon />
    </ButtonBase>
    <Collapse in={expanded} id="dashboard-options">
      <Box component="label" sx={toggleRow}>
        <ReadIcon />
        <Typography component="span" sx={{ fontSize: 14, flex: 1 }}>Tandai dibaca otomatis</Typography>
        <Switch id="dashboard-read-toggle" checked={props.autoRead} disabled={controlDisabled}
          onChange={event => props.onToggleAutoRead(event.target.checked)} />
      </Box>
      <Setting title="Sapaan otomatis" icon={<GreetingIcon />} onClick={() => props.onNavigate('greeting')}
        detail={agent?.greeting_enabled ? 'Aktif' : 'Nonaktif'} />
      <Setting title="Jam kerja" icon={<TimeIcon />} onClick={() => props.onNavigate('hours')}
        detail={agent?.business_hours_enabled ? (agent.business_start || '–') + ' – ' + (agent.business_end || '–') + ' · waktu server' : '24 jam'} />
      <Setting title="Nomor & akses" icon={<ManageIcon />} onClick={() => props.onNavigate('number-settings')} />
    </Collapse>
    {children}
  </Paper>;
}

export default function DashboardOverview(props: Props) {
  const { agent, states } = props;
  const health = useDeviceHealth(props.showDeviceHealth ? agent?.id : undefined);
  const hasError = Object.values(states).includes('error');
  if (states.agents === 'loading') return <LoadingOverview />;
  if (states.agents === 'error' && !agent) {
    return <Alert severity="error" action={<Button color="inherit" onClick={props.onRetry}>Coba lagi</Button>}>Daftar nomor belum dapat dimuat.</Alert>;
  }
  if (!agent) {
    return <EmptyState illustration="phone" title="Mulai dengan nomor WhatsApp pertama"
      description="Tambahkan nomor CS, tautkan WhatsApp, lalu kelola percakapan dari sini."
      actionLabel="Tambah nomor" onAction={props.onAdd} />;
  }

  return (
    <Stack sx={overview}>
      {hasError && <Alert severity="warning" action={<Button color="inherit" onClick={props.onRetry}>Coba lagi</Button>}>
        Sebagian data belum dapat diperbarui.
      </Alert>}
      <NumberSummary key={props.connection.status} {...props} />
      {props.showDeviceHealth && <DeviceHealthAlerts report={health.data} />}
      <Box sx={columns}>
        <Stack sx={{ gap: 2, minWidth: 0 }}>
          <ConversationQueue state={states.handoffs} handoffs={props.handoffs} onInbox={props.onInbox} onHandoffs={props.onHandoffs} />
          <Paper variant="outlined" sx={{ ...panelFrame, containerType: 'inline-size', containerName: 'activity' }}>
            {props.reminders}
            {props.reminders && <Divider sx={{ mx: panelInset }} />}
            <AdLeadsCard agentId={agent.id} onOpen={props.onAdContacts} />
          </Paper>
        </Stack>
        <Configuration {...props}>
          {props.showDeviceHealth && <DeviceHealth agentId={agent.id} query={health} />}
        </Configuration>
      </Box>
    </Stack>
  );
}
