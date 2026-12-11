// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import ImageUploadField from '../components/common/ImageUploadField';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import {
  Box, Card, CardContent, Typography, Button, Chip, CircularProgress, TextField,
  Stack, IconButton, Paper, Grid, MenuItem, Divider,
  Switch, FormControlLabel, Checkbox, Dialog, DialogTitle, DialogContent, DialogActions,
  Popover, Avatar, Alert, ToggleButton, Tabs, Tab,
  Accordion, AccordionSummary, AccordionDetails, Tooltip,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/EditOutlined';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import QrCodeIcon from '@mui/icons-material/QrCode';
import DialpadIcon from '@mui/icons-material/Dialpad';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import DashboardIcon from '@mui/icons-material/DashboardOutlined';
import InboxIcon from '@mui/icons-material/InboxOutlined';
import ChatIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import KnowledgeIcon from '@mui/icons-material/MenuBookOutlined';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import CalendarIcon from '@mui/icons-material/EventAvailableOutlined';
import RuleIcon from '@mui/icons-material/RuleOutlined';
import TemplateIcon from '@mui/icons-material/TextSnippetOutlined';
import FollowUpIcon from '@mui/icons-material/ScheduleSendOutlined';
import ShieldIcon from '@mui/icons-material/ShieldOutlined';
import ContactsIcon from '@mui/icons-material/ContactsOutlined';
import { QRCodeSVG } from 'qrcode.react';
import api from '../services/api';
import { swalConfirm, swalAlert, swalToast } from '../services/swal';
import { playInboxSound, unlockInboxSound } from '../services/inboxSound';
import SettingsIcon from '@mui/icons-material/Settings';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import SmartToyIcon from '@mui/icons-material/SmartToyOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import LanguageIcon from '@mui/icons-material/LanguageOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import DashboardOverview from '../components/DashboardOverview';
import SetupWizard from '../components/SetupWizard';
import DashboardSidebar from '../components/DashboardSidebar';
import DashboardHeader from '../components/dashboard/DashboardHeader';
import AgentSwitcher from '../components/dashboard/AgentSwitcher';
import { SIDEBAR_DESKTOP_MEDIA } from '../components/dashboardLayout';
import KnowledgeCenter from '../components/KnowledgeCenter';
import CSWorkspace from '../components/CSWorkspace';
import WebKnowledgeImporter from '../components/WebKnowledgeImporter';
import { aiSetupIssues, queryLoadState } from '../components/dashboardState';

import InboxPanel from '../components/InboxPanel';
import HandoffNotificationSettings from '../components/HandoffNotificationSettings';
import HandoffSettingsPanel from '../components/HandoffSettingsPanel';
import { readInboxLink } from '../components/inbox/inboxLink';
import AISettingsPanel from '../components/AISettingsPanel';
import TestChatPanel from '../components/TestChatPanel';
import PDFKnowledgeImporter from '../components/PDFKnowledgeImporter';
import AIReadinessPanel, { type AIReadiness } from '../components/AIReadinessPanel';
import AssistantPersonaPanel from '../components/AssistantPersonaPanel';
import BroadcastPanel from '../components/BroadcastPanel';
import CalendarPanel from '../components/CalendarPanel';
import AutoReplyPanel from '../components/AutoReplyPanel';
import FlowPanel from '../components/FlowPanel';
import ApiPanel from '../components/ApiPanel';
import ApiIcon from '@mui/icons-material/ApiOutlined';
import WidgetPanel from '../components/WidgetPanel';
import WidgetsIcon from '@mui/icons-material/WidgetsOutlined';
import AccountTreeIcon from '@mui/icons-material/AccountTreeOutlined';
import TemplatePanel from '../components/TemplatePanel';
import ContactsPanel from '../components/ContactsPanel';
import TeamPanel from '../components/TeamPanel';
import FollowUpPanel from '../components/FollowUpPanel';
import FollowUpReminderCard from '../components/FollowUpReminderCard';
import FollowUpReminderCenter from '../components/FollowUpReminderCenter';
import FollowUpTaskDialog from '../components/FollowUpTaskDialog';
import { useFollowUpReminders, type FollowUpReminder } from '../followUpReminders';
import ProductPanel from '../components/ProductPanel';
import GroupGuardPanel from '../components/GroupGuardPanel';
import StatusPanel from '../components/StatusPanel';
import AutoStoriesIcon from '@mui/icons-material/AutoStoriesOutlined';
import PageHeader from '../components/PageHeader';
import AppFooter from '../components/common/AppFooter';
import {
  useAgents, useAgentStatuses, useAgentStatus, useAgentKnowledge, useAgentUnreadSummary,
  useCreateAgent, useDeleteAgent, useRenameAgent, useSaveAgent, useAgentConnect, useAgentDisconnect,
  useAddKnowledge, useUpdateKnowledge, useGenerateKnowledge,
  useAgentHandoffs, useResumeHandoff,
  useCrawlStatus, useDefaultAssistantInstructions,
  useAgentConnectPairing,
  useAIForms, useSaveAIForm, useDeleteAIForm, useAIFormSubmissions,
  useInboxRealtime,
} from '../hooks';

import type { Agent, KnowledgeItem, AIForm, AIFormStepConfig, AIFormStepType, InboxRealtimeEvent } from '../types';

type AgentAIView = 'persona' | 'knowledge';

function normalizeInboxSenderKey(value?: string) {
  const raw = (value || '').trim();
  if (!raw) return '';
  if (raw.endsWith('@g.us')) return raw;
  return raw.split('@', 1)[0].split(':', 1)[0].replace(/\D/g, '');
}

function InboxRealtimeSubscription({
  agentId,
  activeSender,
  onIncoming,
  onEvent,
  refreshData,
}: {
  agentId: number;
  activeSender: string;
  onIncoming: (event: InboxRealtimeEvent) => void;
  onEvent: (event: InboxRealtimeEvent) => void;
  refreshData: boolean;
}) {
  useInboxRealtime(agentId, activeSender, onIncoming, onEvent, refreshData);
  return null;
}

type AgentSettingsDraft = {
  name: string;
  system_prompt: string;
  tone: string;
  response_length: 'short' | 'balanced' | 'detailed';
  agentic_enabled: boolean;
  auto_read: boolean;
  greeting_enabled: boolean;
  greeting_message: string;
  business_hours_enabled: boolean;
  business_start: string;
  business_end: string;
  away_message: string;
};

const defaultAIFormSteps = (): AIFormStepConfig[] => [
  { key: 'name', summary_label: 'Nama lengkap', label: 'Boleh dibantu nama lengkapnya?', type: 'text', required: true },
  { key: 'need', summary_label: 'Kebutuhan', label: 'Kebutuhan atau kendalanya apa?', type: 'text', required: true },
  { key: 'schedule', summary_label: 'Jadwal', label: 'Kapan waktu yang diinginkan?', type: 'text', required: false },
  { key: 'note', summary_label: 'Catatan', label: 'Ada catatan tambahan? Ketik lewati jika tidak ada.', type: 'text', required: false },
];

const defaultAIFormSuccess = 'Terima kasih, kak. Permintaannya sudah saya catat dengan kode *{code}*.';

function parseAIFormJSON<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as T : fallback;
  } catch {
    return fallback;
  }
}

function cleanAIFormKey(value: string, fallback: string) {
  const cleaned = value.toLowerCase().trim().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  return cleaned || fallback;
}

function settingsFromAgent(agent: Agent): AgentSettingsDraft {
  return {
    name: agent.name || '',
    system_prompt: agent.system_prompt || '',
    tone: agent.tone || 'ramah',
    response_length: agent.response_length || 'balanced',
    agentic_enabled: true,
    auto_read: !!agent.auto_read,
    greeting_enabled: !!agent.greeting_enabled,
    greeting_message: agent.greeting_message || '',
    business_hours_enabled: !!agent.business_hours_enabled,
    business_start: agent.business_start || '08:00',
    business_end: agent.business_end || '21:00',
    away_message: agent.away_message || '',
  };
}

function settingsKey(settings: AgentSettingsDraft) {
  // auto_read disimpan langsung dari Dashboard, jadi tidak ikut indikator
  // "perubahan belum disimpan" pada form Pengaturan.
  const { auto_read: _autoRead, ...formSettings } = settings;
  return JSON.stringify(formSettings);
}

const NAV_GROUPS = [
  { section: '', items: [
    { id: 'dashboard', label: 'Dashboard', icon: <DashboardIcon fontSize="small" /> },
  ] },
  { section: 'Pelanggan', items: [
    { id: 'inbox', label: 'Inbox', icon: <InboxIcon fontSize="small" /> },
    { id: 'handoff', label: 'Butuh CS', icon: <SupportAgentIcon fontSize="small" /> },
    { id: 'follow-up', label: 'Follow-up', icon: <FollowUpIcon fontSize="small" /> },
    { id: 'kontak', label: 'Kontak', icon: <ContactsIcon fontSize="small" /> },
  ] },
  { section: 'Asisten & otomasi', items: [
    { id: 'produk', label: 'Produk', icon: <Inventory2OutlinedIcon fontSize="small" /> },
    { id: 'agent-ai', label: 'Asisten AI', icon: <SmartToyIcon fontSize="small" /> },
    { id: 'coba-chat', label: 'Simulasi AI', icon: <ChatIcon fontSize="small" /> },
    { id: 'auto-reply', label: 'Auto-Reply', icon: <RuleIcon fontSize="small" /> },
    { id: 'alur', label: 'Alur Otomatis', icon: <AccountTreeIcon fontSize="small" /> },
  ] },
  { section: 'Kampanye', items: [
    { id: 'template', label: 'Template Pesan', icon: <TemplateIcon fontSize="small" /> },
    { id: 'broadcast', label: 'Blast', icon: <CampaignIcon fontSize="small" /> },
    { id: 'kalender', label: 'Jadwal Blast', icon: <CalendarIcon fontSize="small" /> },
    { id: 'status', label: 'Status / Story', icon: <AutoStoriesIcon fontSize="small" /> },
  ] },
  { section: 'Integrasi', items: [
    { id: 'widget', label: 'Widget & Link', icon: <WidgetsIcon fontSize="small" /> },
    { id: 'api', label: 'Integrasi API', icon: <ApiIcon fontSize="small" /> },
  ] },
  { section: 'Pengaturan', items: [
    { id: 'ai-model', label: 'AI & Model', icon: <AutoAwesomeIcon fontSize="small" /> },
    { id: 'team', label: 'Pengguna CS', icon: <ManageAccountsOutlinedIcon fontSize="small" /> },
    { id: 'grup', label: 'Anti-Spam Grup', icon: <ShieldIcon fontSize="small" /> },
    { id: 'settings', label: 'Pengaturan', icon: <SettingsIcon fontSize="small" /> },
  ] },
];
const NAV_ITEMS = NAV_GROUPS.flatMap(g => g.items);

export default function Dashboard() {
  const user = JSON.parse(localStorage.getItem('user') || '{}') as { id?: number; name?: string; username?: string; email?: string; role?: string; phone?: string };
  const isCS = user.role === 'cs';
  const [inboxLink] = useState(() => readInboxLink(window.location.search));
  const [tab, setTab] = useState(() => {
    if (inboxLink) return 'inbox';
    const saved = localStorage.getItem('wai_tab');
    const normalized = saved === 'knowledge' ? 'agent-ai' : saved;
    const valid = !!normalized && NAV_ITEMS.some(n => n.id === normalized);
    if (isCS) return normalized && ['cs-workspace', 'inbox', 'kontak', 'handoff', 'follow-up', 'agent-ai', 'coba-chat'].includes(normalized) ? normalized : 'cs-workspace';
    return valid && normalized ? normalized : 'dashboard';
  });
  const [agentAIView, setAgentAIView] = useState<AgentAIView>(() =>
    localStorage.getItem('wai_tab') === 'knowledge' ? 'knowledge' : 'persona');
  // seed = data yang dioper antar-tab (mis. dari Kontak ke Broadcast/Jadwal/Inbox). n = pemicu agar efek jalan ulang.
  const [seed, setSeed] = useState<{ kind: 'broadcast' | 'schedule' | 'inbox' | 'contacts'; value: string; n: number } | null>(null);
  const [agentId, setAgentId] = useState<number>(() => inboxLink?.agentId || Number(localStorage.getItem('wai_agent')) || 0);
  const [activeInboxSender, setActiveInboxSender] = useState('');
  const [typingPresence, setTypingPresence] = useState<{ agentId: number; sender: string } | null>(null);
  const typingPresenceTimer = useRef(0);
  const [realtimeRevokes, setRealtimeRevokes] = useState<Array<{
    agentId: number;
    sender: string;
    messageId: string;
  }>>([]);
  const [notificationSoundEnabled, setNotificationSoundEnabled] = useState(
    () => localStorage.getItem('chatloop_inbox_sound') !== 'off',
  );
  const soundWarningShown = useRef(false);
  const playNotification = useCallback(() => {
    if (!notificationSoundEnabled) return;
    void playInboxSound().then((played) => {
      if (played) {
        soundWarningShown.current = false;
      } else if (!soundWarningShown.current) {
        soundWarningShown.current = true;
        swalToast('Klik sekali di halaman agar browser mengizinkan suara notifikasi.', 'info');
      }
    }).catch(() => undefined);
  }, [notificationSoundEnabled]);
  const [reminderCenter, setReminderCenter] = useState(false);
  const [reminderDetail, setReminderDetail] = useState<FollowUpReminder | null>(null);
  const reminderUserKey = String(user.id || user.username || 'current');
  const openReminder = (item?: FollowUpReminder) => {
    if (item) { setReminderCenter(false); setAgentId(item.agent_id); setReminderDetail(item); }
    else setReminderCenter(true);
  };
  const reminderQuery = useFollowUpReminders(reminderUserKey, openReminder, playNotification);
  const handleIncomingMessage = useCallback(() => {
    playNotification();
  }, [playNotification]);
  const handleInboxRealtimeEvent = useCallback((event: InboxRealtimeEvent) => {
    const eventAgentId = Number(event.agent_id) || agentId;
    const sender = normalizeInboxSenderKey(event.sender || event.number || event.chat);
    if (!sender) return;

    if (event.kind === 'typing') {
      if (event.active) {
        if (typingPresenceTimer.current) window.clearTimeout(typingPresenceTimer.current);
        setTypingPresence({ agentId: eventAgentId, sender });
        typingPresenceTimer.current = window.setTimeout(() => {
          setTypingPresence((current) => (
            current?.agentId === eventAgentId && current.sender === sender ? null : current
          ));
          typingPresenceTimer.current = 0;
        }, 8_000);
      } else {
        setTypingPresence((current) => (
          current?.agentId === eventAgentId && current.sender === sender ? null : current
        ));
      }
      return;
    }

    if (event.kind === 'incoming') {
      // Pesan yang sudah terkirim otomatis mengakhiri indikator composing,
      // termasuk ketika event paused dari WhatsApp terlambat atau hilang.
      setTypingPresence((current) => (
        current?.agentId === eventAgentId && current.sender === sender ? null : current
      ));
      return;
    }

    const messageId = (event.message_id || '').trim();
    if (event.kind === 'revoke' && messageId) {
      setRealtimeRevokes((current) => {
        if (current.some((item) => (
          item.agentId === eventAgentId && item.sender === sender && item.messageId === messageId
        ))) {
          return current;
        }
        return [...current, { agentId: eventAgentId, sender, messageId }].slice(-512);
      });
    }
  }, [agentId]);
  useEffect(() => () => {
    if (typingPresenceTimer.current) window.clearTimeout(typingPresenceTimer.current);
  }, []);

  const customerTyping = Boolean(
    typingPresence
    && typingPresence.agentId === agentId
    && typingPresence.sender === normalizeInboxSenderKey(activeInboxSender),
  );
  const revokedMessageIDs = useMemo(() => {
    const sender = normalizeInboxSenderKey(activeInboxSender);
    return realtimeRevokes
      .filter((item) => item.agentId === agentId && item.sender === sender)
      .map((item) => item.messageId);
  }, [activeInboxSender, agentId, realtimeRevokes]);
  const [agentName, setAgentName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [tone, setTone] = useState('ramah');
  const [responseLength, setResponseLength] = useState<'short' | 'balanced' | 'detailed'>('balanced');
  const [knowledgeSourcesOpen, setKnowledgeSourcesOpen] = useState(false);
  const [knowledgeActionsHost, setKnowledgeActionsHost] = useState<HTMLDivElement | null>(null);
  const [knowledgeReviewTarget, setKnowledgeReviewTarget] = useState({ agentId: 0, revision: 0 });
  const [aiEnabled, setAiEnabled] = useState(true);
  const [autoRead, setAutoRead] = useState(false);
  const [showGuardModal, setShowGuardModal] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('chatloop_sidebar_collapsed') === 'true');
  const contentRef = useRef<HTMLDivElement>(null);
  const toggleSidebar = () => setSidebarCollapsed(value => {
    localStorage.setItem('chatloop_sidebar_collapsed', String(!value));
    return !value;
  });
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [tab]);

  const [guardMissing, setGuardMissing] = useState<string[]>([]);
  const [settingsBaseline, setSettingsBaseline] = useState<string | null>(null);
  const [settingsDraftAgent, setSettingsDraftAgent] = useState(0);
  const [greetEnabled, setGreetEnabled] = useState(false);
  const [greetMsg, setGreetMsg] = useState('');
  const [bhEnabled, setBhEnabled] = useState(false);
  const [bhStart, setBhStart] = useState('08:00');
  const [bhEnd, setBhEnd] = useState('21:00');
  const [awayMsg, setAwayMsg] = useState('');
  const [newQ, setNewQ] = useState('');
  const [newA, setNewA] = useState('');
  const [newTags, setNewTags] = useState('');
  const [knowledgeSource, setKnowledgeSource] = useState<'manual' | 'web' | 'pdf'>('manual');
  const [knowledgeErrors, setKnowledgeErrors] = useState<Record<string, string>>({});
  const [editingKnowledge, setEditingKnowledge] = useState<KnowledgeItem | null>(null);
  const [editingKnowledgeDraft, setEditingKnowledgeDraft] = useState({ question: '', answer: '', tags: '', active: true, priority: 0 });
  const [newImage, setNewImage] = useState<File | null>(null);
  const [editingImage, setEditingImage] = useState<File | null>(null);
  const [editingImagePreview, setEditingImagePreview] = useState<string>('');
  const [removeEditingImage, setRemoveEditingImage] = useState<boolean>(false);
  const [editingAIForm, setEditingAIForm] = useState<AIForm | null>(null);
  const [aiFormName, setAIFormName] = useState('');
  const [aiFormGoal, setAIFormGoal] = useState('');
  const [aiFormHints, setAIFormHints] = useState('');
  const [aiFormSteps, setAIFormSteps] = useState<AIFormStepConfig[]>(defaultAIFormSteps);
  const [aiFormEnabled, setAIFormEnabled] = useState(true);
  const [aiFormHandoff, setAIFormHandoff] = useState(true);
  const [aiFormSuccess, setAIFormSuccess] = useState(defaultAIFormSuccess);
  const [aiFormErrors, setAIFormErrors] = useState<Record<string, string>>({});
  const [settingsErrors, setSettingsErrors] = useState<Record<string, string>>({});
  const currentSettings = useMemo<AgentSettingsDraft>(() => ({
    name: agentName,
    system_prompt: prompt,
    tone,
    response_length: responseLength,
    agentic_enabled: true,
    auto_read: autoRead,
    greeting_enabled: greetEnabled,
    greeting_message: greetMsg,
    business_hours_enabled: bhEnabled,
    business_start: bhStart,
    business_end: bhEnd,
    away_message: awayMsg,
  }), [agentName, prompt, tone, responseLength, autoRead, greetEnabled, greetMsg, bhEnabled, bhStart, bhEnd, awayMsg]);
  const hasUnsavedSettings = settingsBaseline !== null && settingsKey(currentSettings) !== settingsBaseline;
  const [profileAnchor, setProfileAnchor] = useState<HTMLElement | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newAgentName, setNewAgentName] = useState('');
  const [addError, setAddError] = useState('');
  const [renameTarget, setRenameTarget] = useState<Agent | null>(null);
  const [renameName, setRenameName] = useState('');
  const [renameError, setRenameError] = useState('');
  const [profileName, setProfileName] = useState(user.name || '');
  const [profileOldPassword, setProfileOldPassword] = useState('');
  const [profileNewPassword, setProfileNewPassword] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [wizardSkippedFor, setWizardSkippedFor] = useState(-1);
  const openAgentAI = (view: AgentAIView = 'persona') => {
    setAgentAIView(view);
    setTab('agent-ai');
  };

  // ---- TanStack Query: data fetching + auto-polling, tanpa useEffect/setInterval manual ----

  const agentsQuery = useAgents();
  const { data: agents = [] } = agentsQuery;
  const currentAgent = agents.find(a => a.id === agentId);
  const canConnect = !isCS || currentAgent?.permissions?.connect === true;
  const canManageAI = !isCS || currentAgent?.permissions?.manage_ai === true;
  const statusesQuery = useAgentStatuses();
  const { data: statusMap = {} } = statusesQuery;
  const unreadQuery = useAgentUnreadSummary();
  const { data: unreadSummary } = unreadQuery;
  const statusQuery = useAgentStatus(agentId);
  const { data: statusData } = statusQuery;
  const knowledgeQueryResult = useAgentKnowledge(agentId, canManageAI);
  const { data: knowledge = [], refetch: refetchKnowledge } = knowledgeQueryResult;
  const activeKnowledge = useMemo(() => knowledge.filter(item => item.active !== false && (!item.review_status || item.review_status === 'published')), [knowledge]);
  const handoffsQuery = useAgentHandoffs(agentId);
  const { data: handoffs = [] } = handoffsQuery;
  const resumeHandoff = useResumeHandoff(agentId);

  const status = statusData?.status || '';
  const qr = statusData?.qr || '';
  const qrTtl = statusData?.qr_ttl || 0;
  const pairCode = statusData?.pair_code || '';
  const pairError = statusData?.pair_error || '';
  const waNumber = statusData?.number || '';
  const waName = statusData?.name || '';

  // ---- Mutations (TanStack Query) ----

  const connectMut = useAgentConnect(agentId);
  const pairMut = useAgentConnectPairing(agentId);
  const disconnectMut = useAgentDisconnect(agentId);
  const saveAgentMut = useSaveAgent(agentId);
  const defaultInstructions = useDefaultAssistantInstructions(agentId, canManageAI && tab === 'agent-ai');
  const createAgentMut = useCreateAgent();
  const deleteAgentMut = useDeleteAgent();
  const renameAgentMut = useRenameAgent();
  const addKnowledgeMut = useAddKnowledge(agentId);
  const updateKnowledgeMut = useUpdateKnowledge(agentId);
  const generateKnowledgeMut = useGenerateKnowledge(agentId);
  const { data: aiForms = [] } = useAIForms(agentId, canManageAI);
  const { data: aiFormSubmissions = [] } = useAIFormSubmissions(agentId, canManageAI);
  const saveAIFormMut = useSaveAIForm(agentId);
  const deleteAIFormMut = useDeleteAIForm(agentId);

  const { data: crawlData } = useCrawlStatus(agentId, canManageAI);
  // ---- QR modal (sambung WhatsApp) ----
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrSeconds, setQrSeconds] = useState(0); // disinkron dari qr_ttl server (durasi asli whatsmeow)
  const [riskAck, setRiskAck] = useState(true); // disclaimer risiko banned, default tercentang
  const [qrError, setQrError] = useState('');
  // Metode sambung: 'qr' (scan) atau 'pairing' (kode 8 huruf, untuk HP yang sama dengan WA).
  const [connectMethod, setConnectMethod] = useState<'qr' | 'pairing'>('qr');
  const [pairPhone, setPairPhone] = useState('');

  // ---- Pilih CS pertama secara otomatis jika belum ada ----

  useEffect(() => {
    if (agentsQuery.isSuccess && !agents.some(a => a.id === agentId)) {
      setAgentId(agents[0]?.id || 0);
    }
  }, [agents, agentId, agentsQuery.isSuccess]);

  useEffect(() => {
    if (isCS && agentsQuery.isSuccess && (!canManageAI && ['agent-ai', 'coba-chat'].includes(tab) || !currentAgent && tab !== 'cs-workspace')) setTab('cs-workspace');
    if (isCS && !canConnect) setQrModalOpen(false);
    if (isCS && !canManageAI) {
      setKnowledgeSourcesOpen(false);
      setEditingKnowledge(null);
    }
  }, [isCS, agentsQuery.isSuccess, canManageAI, canConnect, currentAgent, tab]);

  // Polling izin tidak boleh menimpa draf persona yang sedang diedit.
  const loadedSettingsAgent = useRef(0);
  const initializedInstructionsAgent = useRef(0);
  // ---- Isi field persona saat ganti CS ----

  useEffect(() => {
    if (!agentId) return;
    const a = agents.find(x => x.id === agentId);
    if (a) {
      if (loadedSettingsAgent.current === agentId && hasUnsavedSettings) return;
      if (loadedSettingsAgent.current !== agentId) initializedInstructionsAgent.current = 0;
      loadedSettingsAgent.current = agentId;
      const settings = settingsFromAgent(a);
      setAgentName(settings.name); setPrompt(settings.system_prompt); setTone(settings.tone);
      setResponseLength(settings.response_length);
      setAiEnabled(a.ai_enabled !== false);
      setAutoRead(settings.auto_read);
      setGreetEnabled(settings.greeting_enabled); setGreetMsg(settings.greeting_message);
      setBhEnabled(settings.business_hours_enabled); setBhStart(settings.business_start);
      setBhEnd(settings.business_end); setAwayMsg(settings.away_message);
      setSettingsBaseline(settingsKey(settings));
      setSettingsDraftAgent(agentId);
    }
  }, [agentId, agents]);

  // Fill an empty legacy profile once. A late template response must never
  // overwrite custom instructions, another agent, or an in-progress edit.
  useEffect(() => {
    if (!defaultInstructions.data || !currentAgent || settingsDraftAgent !== agentId
      || settingsBaseline === null || initializedInstructionsAgent.current === agentId) return;
    initializedInstructionsAgent.current = agentId;
    if (!currentAgent.system_prompt?.trim() && !prompt.trim()) setPrompt(defaultInstructions.data.system_prompt);
  }, [agentId, currentAgent, defaultInstructions.data, settingsBaseline, settingsDraftAgent, prompt]);

  // ---- Simpan tab & CS ke localStorage ----

  useEffect(() => { localStorage.setItem('wai_tab', tab); }, [tab]);
  useEffect(() => { if (agentId) localStorage.setItem('wai_agent', String(agentId)); }, [agentId]);

  useEffect(() => {
    if (!notificationSoundEnabled) return undefined;

    const ensureSoundReady = () => {
      void unlockInboxSound()
        .then((ready) => {
          if (ready) soundWarningShown.current = false;
        })
        .catch(() => undefined);
    };
    const recoverVisibleSound = () => {
      if (document.visibilityState === 'visible') ensureSoundReady();
    };

    // Pointer/keyboard menjaga izin audio tetap pulih setelah browser menunda
    // AudioContext. focus/pageshow menutup kasus tab kembali aktif atau laptop
    // bangun dari sleep.
    window.addEventListener('pointerdown', ensureSoundReady, { capture: true, passive: true });
    window.addEventListener('keydown', ensureSoundReady, { capture: true });
    window.addEventListener('focus', ensureSoundReady);
    window.addEventListener('pageshow', ensureSoundReady);
    document.addEventListener('visibilitychange', recoverVisibleSound);
    ensureSoundReady();

    return () => {
      window.removeEventListener('pointerdown', ensureSoundReady, true);
      window.removeEventListener('keydown', ensureSoundReady, true);
      window.removeEventListener('focus', ensureSoundReady);
      window.removeEventListener('pageshow', ensureSoundReady);
      document.removeEventListener('visibilitychange', recoverVisibleSound);
    };
  }, [notificationSoundEnabled]);

  // ---- QR: auto-tutup saat tersambung, dan hitung mundur masa berlaku QR ----
  useEffect(() => {
    if (qrModalOpen && status === 'connected') {
      const t = setTimeout(() => setQrModalOpen(false), 1400); // tampilkan sukses sejenak lalu tutup
      return () => clearTimeout(t);
    }
  }, [qrModalOpen, status]);

  useEffect(() => { if (qrTtl > 0) setQrSeconds(qrTtl); }, [qrTtl]); // sinkron dari server tiap polling (durasi asli kode)

  useEffect(() => {
    if (!qrModalOpen || !qr) return;
    const t = setInterval(() => setQrSeconds(s => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [qrModalOpen, qr]);

  // ---- Handlers ----

  const connect = () => {
    setQrError('');
    setConnectMethod('qr');
    setQrModalOpen(true);
    connectMut.mutateAsync().catch((err: any) => setQrError(err?.response?.data?.error || 'Gagal memulai koneksi. Coba lagi.'));
  };

  const toggleNotificationSound = async () => {
    const enabled = !notificationSoundEnabled;
    setNotificationSoundEnabled(enabled);
    localStorage.setItem('chatloop_inbox_sound', enabled ? 'on' : 'off');
    soundWarningShown.current = false;
    if (!enabled) {
      swalToast('Suara notifikasi dinonaktifkan.', 'info');
      return;
    }
    try {
      const unlocked = await unlockInboxSound();
      if (!unlocked || !await playInboxSound()) {
        swalToast('Browser belum mengizinkan audio. Klik halaman lalu coba lagi.', 'warning');
        return;
      }
      swalToast('Suara notifikasi aktif.', 'success');
    } catch {
      swalToast('Browser belum dapat memutar suara notifikasi.', 'warning');
    }
  };

  const connectPairing = () => {
    setQrError('');
    pairMut.mutateAsync(pairPhone).catch((err: any) => setQrError(err?.response?.data?.error || 'Gagal membuat kode. Coba lagi.'));
  };

  const disconnectWA = async () => {
    if (!await swalConfirm('Putuskan WhatsApp?', 'Perlu scan QR lagi untuk menyambung kembali.')) return;
    try { await disconnectMut.mutateAsync(); } catch { /* refresh status agar UI tetap sinkron */ }
  };

  const saveProfile = async () => {
    if (!profileName.trim()) return;
    setProfileSaving(true);
    try {
      const res = await api.put('/profile', { name: profileName.trim() });
      const updated = res.data.user;
      const stored = JSON.parse(localStorage.getItem('user') || '{}');
      localStorage.setItem('user', JSON.stringify({ ...stored, ...updated }));

      if (profileOldPassword && profileNewPassword) {
        try {
          await api.put('/change-password', { old_password: profileOldPassword, new_password: profileNewPassword });
          swalToast('Profil disimpan');
        } catch (e: any) {
          swalToast(e?.response?.data?.error || 'Gagal ganti password', 'error');
          setProfileSaving(false);
          return;
        }
      } else {
        swalToast('Profil disimpan');
      }
      setProfileModalOpen(false);
      setProfileOldPassword('');
      setProfileNewPassword('');
    } catch {
      swalToast('Gagal menyimpan profil');
    } finally {
      setProfileSaving(false);
    }
  };

  const saveAgent = async () => {
    const e: Record<string, string> = {};
    if (!agentName.trim()) e.agentName = 'Nama asisten wajib diisi';
    if (!prompt.trim()) e.prompt = 'Buat instruksi otomatis atau isi arahan asisten terlebih dahulu.';
    setSettingsErrors(e);
    if (Object.keys(e).length > 0) return false;
    try {
      await saveAgentMut.mutateAsync(currentSettings);
      setSettingsBaseline(settingsKey(currentSettings));
      swalToast('Perubahan pengaturan disimpan');
      return true;
    } catch (err) {
      const message = (err as { response?: { data?: { error?: string } }; message?: string })?.response?.data?.error
        || (err as { message?: string })?.message
        || 'Pengaturan belum bisa disimpan';
      swalToast(message, 'error');
      return false;
    }
  };

  const toggleAI = async (val: boolean) => {
    if (!agentId || agentsQuery.isError || !agents.some(agent => agent.id === agentId)) return;
    if (val && hasUnsavedSettings) {
      swalToast('Simpan perubahan profil dan uji ulang sebelum mengaktifkan AI.', 'info');
      openAgentAI('persona');
      return;
    }
    if (val) {
      const missing = aiSetupIssues(agents.find(agent => agent.id === agentId));
      if (missing.length > 0) {
        setGuardMissing(missing.map(item => item === 'Persona' ? 'Instruksi asisten' : item));
        setShowGuardModal(true);
        return;
      }
    }
    setAiEnabled(val);
    try {
      await saveAgentMut.mutateAsync({ ai_enabled: val });
      swalToast(val ? 'Balasan AI diaktifkan' : 'Balasan AI dimatikan', 'success');
    } catch (error) {
      setAiEnabled(!val);
      const data = (error as { response?: { data?: { error?: string; readiness?: AIReadiness } } }).response?.data;
      if (Array.isArray(data?.readiness?.checks)) {
        const missing = data.readiness.checks.filter(check => check.required && !check.ready);
        setTab('agent-ai'); setAgentAIView('persona');
        await swalAlert('Persiapan AI belum lengkap', 'warning', missing.map(check => `${check.label}: ${check.detail}`).join(' • ') || data.error || 'Periksa kembali persiapan AI.');
      } else {
        swalToast(data?.error || 'Gagal mengubah status AI', 'error');
      }
    }
  };

  const saveOnboardingProgress = async (step: number, completed?: boolean) => {
    if (!agentId) return;
    await saveAgentMut.mutateAsync({ onboarding_step: step, ...(completed !== undefined ? { onboarding_completed: completed } : {}) });
  };

  const activateAIFromWizard = async (): Promise<boolean> => {
    try {
      await saveAgentMut.mutateAsync({ ai_enabled: true });
      setAiEnabled(true);
      return true;
    } catch (error) {
      const data = (error as { response?: { data?: { error?: string } } }).response?.data;
      swalToast(data?.error || 'AI belum bisa diaktifkan. Periksa lagi uji chat-nya.', 'error');
      return false;
    }
  };

  const toggleAutoRead = async (val: boolean) => {
    setAutoRead(val);
    try {
      await saveAgentMut.mutateAsync({ auto_read: val });
      swalToast(val ? 'Pesan akan ditandai dibaca otomatis' : 'Tanda dibaca diatur manual', 'success');
    } catch {
      setAutoRead(!val);
      swalToast('Gagal mengubah pengaturan tanda dibaca', 'error');
    }
  };

  const openAddAgent = () => { setNewAgentName(''); setAddError(''); setAddOpen(true); };

  const submitNewAgent = async () => {
    const name = newAgentName.trim();
    if (!name) { setAddError('Nama Customer Service wajib diisi'); return; }
    try {
      const r = await createAgentMut.mutateAsync({ name, tone: 'ramah' });
      setAgentId(r.data.id);
      setAddOpen(false);
    } catch (err: any) {
      if (err?.response?.status === 403) {
        setAddError('Kuota CS penuh, upgrade paket kamu dulu ya');
      } else {
        setAddError(err?.response?.data?.error || 'Gagal menambah CS.');
      }
    }
  };

  const deleteAgent = async () => {
    if (agents.length <= 1) { await swalAlert('Minimal harus ada 1 nomor.', 'warning'); return; }
    if (!await swalConfirm('Hapus nomor ini?', 'Semua knowledge-nya juga akan terhapus.')) return;
    await deleteAgentMut.mutateAsync(agentId);
    setAgentId(0);
  };

  // deleteAgentById = hapus nomor tertentu dari daftar "Kelola nomor" (bukan cuma yang aktif).
  const deleteAgentById = async (id: number, name?: string) => {
    if (agents.length <= 1) { await swalAlert('Minimal harus ada 1 nomor.', 'warning'); return; }
    if (!await swalConfirm(`Hapus nomor "${name || `Nomor ${id}`}"?`, 'Semua knowledge-nya juga akan terhapus.')) return;
    await deleteAgentMut.mutateAsync(id);
    if (id === agentId) setAgentId(0); // pilihan auto-pindah ke CS lain via efek yang ada
  };

  const openRenameAgent = (a: Agent) => {
    setRenameTarget(a);
    setRenameName(a.name || '');
    setRenameError('');
  };

  const submitRenameAgent = async () => {
    const name = renameName.trim();
    if (!renameTarget) return;
    if (!name) { setRenameError('Nama asisten wajib diisi'); return; }
    try {
      await renameAgentMut.mutateAsync({ id: renameTarget.id, name });
      setRenameTarget(null);
      setRenameName('');
      swalToast('Nama asisten berhasil diganti.', 'success');
    } catch (error) {
      const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Nama belum bisa diganti';
      swalToast(message, 'error');
    }
  };

  const openKnowledgeReview = () => {
    setKnowledgeSourcesOpen(false);
    setKnowledgeReviewTarget(previous => ({ agentId, revision: previous.revision + 1 }));
    void refetchKnowledge();
  };

  const addKnowledge = async () => {
    const e: Record<string, string> = {};
    if (!newQ.trim()) e.newQ = 'Judul atau pertanyaan wajib diisi';
    if (!newA.trim()) e.newA = 'Informasi bisnis wajib diisi';
    setKnowledgeErrors(e);
    if (Object.keys(e).length > 0) return;
    try {
      const result = await addKnowledgeMut.mutateAsync({ question: newQ, answer: newA, tags: newTags, image: newImage });
      setNewQ(''); setNewA(''); setNewTags(''); setNewImage(null);  setKnowledgeErrors({});
      openKnowledgeReview();
      swalToast(result.merged ? 'Bahan serupa ditemukan. Periksa di daftar pengetahuan.' : 'Draft disimpan. Tinjau sebelum diterbitkan.', 'success');
    } catch (error) {
      const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'FAQ belum bisa disimpan';
      swalToast(message, 'error');
    }
  };

  const generateKnowledge = async () => {
    const e: Record<string, string> = {};
    if (!newA.trim()) e.newA = 'Isi informasi bisnis terlebih dahulu';
    if (Array.from(newQ + '\n\n' + newA).length > 12000) e.newA = 'Bagi informasi menjadi beberapa bahan, maksimal 12.000 karakter per bahan.';
    setKnowledgeErrors(e);
    if (Object.keys(e).length > 0) return;
    try {
      const res = await generateKnowledgeMut.mutateAsync({ text: newQ.trim() ? `${newQ.trim()}\n\n${newA}` : newA, count: 0 });
      setNewQ(''); setNewA('');
      openKnowledgeReview();
      swalToast(`${res.knowledge} draf disusun. Buka Perlu ditinjau sebelum menerbitkan.`, 'success');
    } catch (error) {
      const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Informasi belum bisa diubah menjadi FAQ';
      swalToast(message, 'error');
    }
  };

  const resetAIFormDraft = () => {
    setEditingAIForm(null);
    setAIFormName('');
    setAIFormGoal('');
    setAIFormHints('');
    setAIFormSteps(defaultAIFormSteps());
    setAIFormEnabled(true);
    setAIFormHandoff(true);
    setAIFormSuccess(defaultAIFormSuccess);
    setAIFormErrors({});
  };

  const editAIForm = (form: AIForm) => {
    setEditingAIForm(form);
    setAIFormName(form.name || '');
    setAIFormGoal(form.goal || '');
    setAIFormHints(parseAIFormJSON<string[]>(form.intent_hints_json, []).join('\n'));
    setAIFormSteps(parseAIFormJSON<AIFormStepConfig[]>(form.steps_json, defaultAIFormSteps()));
    setAIFormEnabled(form.enabled);
    setAIFormHandoff(form.handoff);
    setAIFormSuccess(form.success_message || defaultAIFormSuccess);
    setAIFormErrors({});
  };

  const updateAIFormStep = (index: number, patch: Partial<AIFormStepConfig>) => {
    setAIFormSteps(prev => prev.map((step, i) => i === index ? { ...step, ...patch } : step));
  };

  const saveAIForm = async () => {
    const e: Record<string, string> = {};
    if (!aiFormName.trim()) e.name = 'Nama form wajib diisi';
    if (!aiFormGoal.trim()) e.goal = 'Tujuan form wajib diisi agar AI paham kapan memulai';
    if (aiFormSteps.some(step => !step.label.trim())) e.steps = 'Pertanyaan tidak boleh kosong';
    if (aiFormSteps.some(step => !step.summary_label?.trim() || Array.from(step.summary_label).length > 80)) e.steps = 'Isi nama data yang singkat, maksimal 80 karakter';
    if (aiFormSteps.some(step => step.type === 'select' && (step.options || []).filter(Boolean).length < 2)) e.steps = 'Pertanyaan pilihan butuh minimal 2 opsi';
    setAIFormErrors(e);
    if (Object.keys(e).length > 0) return;
    const normalizedSteps = aiFormSteps.map((step, index) => ({
      ...step,
      key: cleanAIFormKey(step.key, `field_${index + 1}`),
      label: step.label.trim(),
      summary_label: step.summary_label?.trim(),
      options: step.type === 'select' ? (step.options || []).map(o => o.trim()).filter(Boolean) : undefined,
    }));
    const hints = aiFormHints.split('\n').map(v => v.trim()).filter(Boolean);
    try {
      await saveAIFormMut.mutateAsync({
        id: editingAIForm?.id,
        name: aiFormName.trim(),
        goal: aiFormGoal.trim(),
        intent_hints_json: JSON.stringify(hints),
        steps_json: JSON.stringify(normalizedSteps),
        enabled: aiFormEnabled,
        handoff: aiFormHandoff,
        success_message: aiFormSuccess.trim(),
      });
      resetAIFormDraft();
      swalToast(editingAIForm ? 'Form AI diperbarui.' : 'Form AI ditambahkan.', 'success');
    } catch (error) {
      const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Form AI belum bisa disimpan';
      swalToast(message, 'error');
    }
  };

  const delAIForm = async (form: AIForm) => {
    if (!await swalConfirm(`Hapus Form AI "${form.name}"?`)) return;
    try {
      await deleteAIFormMut.mutateAsync(form.id);
      if (editingAIForm?.id === form.id) resetAIFormDraft();
      swalToast('Form AI dihapus.', 'success');
    } catch (error) {
      const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Form AI belum bisa dihapus';
      swalToast(message, 'error');
    }
  };

  const dotColor = (s?: string) => (s === 'connected' ? '#25D366' : s === 'qr' || s === 'connecting' ? '#ffa726' : '#bdbdbd');

  const logout = () => { localStorage.clear(); window.location.href = '/login'; };
  const sl = statusQuery.isError ? 'Status tidak tersedia' : statusQuery.isPending ? 'Memeriksa…' : status === 'connected' ? 'Online' : status === 'connecting' ? 'Menyambung…' : status === 'qr' ? 'Scan QR' : status === 'pairing' ? 'Kode penautan' : 'Offline';
  const unreadByAgent = new Map((unreadSummary?.data || []).map(item => [item.agent_id, item.unread_count]));
  const totalUnread = unreadSummary?.total_unread || 0;
  const visibleNavGroups = isCS
    ? [
        { section: 'Ruang kerja saya', items: [
          { id: 'cs-workspace', label: 'WhatsApp Saya', icon: <QrCodeIcon fontSize="small" /> },
          ...NAV_ITEMS.filter(item => ['inbox', 'kontak', 'handoff', 'follow-up'].includes(item.id)),
        ] },
        ...(canManageAI ? [{ section: 'Asisten saya', items: NAV_ITEMS.filter(item => ['agent-ai', 'coba-chat'].includes(item.id)) }] : []),
      ]
    : NAV_GROUPS;
  // Jumlah CS yang WhatsApp-nya benar-benar tersambung (bukan sekadar jumlah dibuat).
  const connectedCS = agents.filter(a => statusMap[a.id] === 'connected').length;
  // Nomor terpilih selalu dipantau; nomor lain hanya perlu stream saat benar-benar
  // tersambung agar banyak akun offline tidak menambah polling di Dashboard.
  const notificationAgentIds = Array.from(new Set([
    agentId,
    ...agents
      .filter((agent) => statusMap[agent.id] === 'connected')
      .map((agent) => agent.id),
  ]))
    .filter((id) => id > 0);
  const setupIssues = aiSetupIssues(currentAgent);
  const showSetupWizard = !isCS && tab === 'dashboard' && agentsQuery.isSuccess && wizardSkippedFor !== agentId
    && (agents.length === 0 || (!!currentAgent && !currentAgent.onboarding_completed && !currentAgent.ai_enabled));
  const retryDashboard = () => {
    void Promise.allSettled([
      agentsQuery.refetch(), statusesQuery.refetch(), unreadQuery.refetch(),
      ...(agentId ? [statusQuery.refetch(), handoffsQuery.refetch()] : []),
      ...(agentId && canManageAI ? [knowledgeQueryResult.refetch()] : []),
    ]);
  };

  return (
    <Box className={tab === 'inbox' ? undefined : 'chatloop-admin'} sx={{ display: 'flex', flexDirection: 'column', minHeight: tab === 'inbox' ? 0 : '100dvh', height: tab === 'inbox' ? '100dvh' : 'auto', overflow: tab === 'inbox' ? 'hidden' : 'visible', bgcolor: 'background.default', [SIDEBAR_DESKTOP_MEDIA]: { flexDirection: 'row', height: '100dvh', overflow: 'hidden' } }}>
      <a href="#main-content" className="skip-link">Langsung ke konten</a>
      {notificationAgentIds.map((notificationAgentId) => (
        <InboxRealtimeSubscription
          key={notificationAgentId}
          agentId={notificationAgentId}
          activeSender={notificationAgentId === agentId ? activeInboxSender : ''}
          onIncoming={handleIncomingMessage}
          onEvent={handleInboxRealtimeEvent}
          refreshData={notificationAgentId === agentId}
        />
      ))}
      {reminderCenter && <FollowUpReminderCenter userKey={reminderUserKey} onClose={() => setReminderCenter(false)} onOpen={openReminder} />}
      {reminderDetail && <FollowUpTaskDialog agentId={reminderDetail.agent_id} taskId={reminderDetail.id} onClose={() => setReminderDetail(null)} onSaved={message => { setReminderDetail(null); swalToast(message); void reminderQuery.refetch(); }} onOpenChat={number => { setAgentId(reminderDetail.agent_id); setReminderDetail(null); setSeed({ kind: 'inbox', value: number, n: Date.now() }); setTab('inbox'); }} />}
      <DashboardSidebar
        collapsed={sidebarCollapsed} onToggleCollapsed={toggleSidebar}
        groups={visibleNavGroups} activeTab={tab} userName={user.name || user.username || 'Akun'}
        isCS={isCS} unreadCount={totalUnread} handoffCount={handoffs.length} reminderCount={reminderQuery.isError ? undefined : reminderQuery.data?.due_count}
        soundEnabled={notificationSoundEnabled} addingAgent={createAgentMut.isPending}
        onNavigate={setTab} onProfileMenu={setProfileAnchor} onProfile={() => setProfileModalOpen(true)}
        onAddAgent={openAddAgent} onManageAgents={() => setManageOpen(true)}
        onToggleSound={() => void toggleNotificationSound()} onLogout={logout}
      />

      <Box component="main" id="main-content" tabIndex={-1}
        sx={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', width: '100%', bgcolor: 'background.default', [SIDEBAR_DESKTOP_MEDIA]: { height: '100%', overflow: 'hidden' } }}>
        {tab !== 'inbox' && <DashboardHeader groups={visibleNavGroups} activeTab={tab} collapsed={sidebarCollapsed} onToggleSidebar={toggleSidebar} onNavigate={setTab}>
          {agents.length > 0 && !['team', 'ai-model'].includes(tab) && (tab !== 'cs-workspace' || agents.length > 1) &&
            <AgentSwitcher agents={agents} agentId={agentId} statuses={{ ...statusMap, ...(statusQuery.isSuccess ? { [agentId]: status } : {}) }} unread={unreadByAgent}
              onChange={setAgentId} onManage={!isCS ? () => setManageOpen(true) : undefined} />}
        </DashboardHeader>}
        <Box ref={contentRef} data-dashboard-content sx={{ flex: 1, minHeight: 0, minWidth: 0, overflowY: tab === 'inbox' ? 'hidden' : { xs: 'visible', md: 'auto' }, display: tab === 'inbox' ? 'flex' : 'block', flexDirection: 'column', [SIDEBAR_DESKTOP_MEDIA]: { overflowY: tab === 'inbox' ? 'hidden' : 'auto' } }}>
        <Box sx={{ p: tab === 'inbox' ? 0 : { xs: 2, sm: 3 }, maxWidth: tab === 'inbox' ? 'none' : 1440, mx: 'auto', width: '100%', height: tab === 'inbox' ? '100%' : 'auto', minHeight: 0, display: tab === 'inbox' ? 'flex' : 'block', flexDirection: 'column' }}>
        {tab === 'dashboard' && <PageHeader title="Dashboard" subtitle="Ringkasan percakapan dan kesiapan layanan WhatsApp."
          action={agents.length > 0 ? <Button variant="contained" startIcon={<InboxIcon />} onClick={() => setTab('inbox')}>Buka Inbox</Button> : undefined} />}
        {tab === 'cs-workspace' && isCS && <CSWorkspace
          name={user.name || user.username || 'CS'} agent={currentAgent}
          loading={agentsQuery.isPending} error={agentsQuery.isError}
          status={status} statusLoading={statusQuery.isPending} statusError={statusQuery.isError}
          canConnect={canConnect} canManageAI={canManageAI}
          knowledgeCount={activeKnowledge.length} knowledgeLoading={knowledgeQueryResult.isLoading} knowledgeError={knowledgeQueryResult.isError}
          unread={unreadByAgent.get(agentId) || 0} handoffs={handoffs.length}
          connecting={connectMut.isPending} disconnecting={disconnectMut.isPending}
          onRetry={retryDashboard} onConnect={() => { if (['qr', 'connecting', 'pairing'].includes(status)) setQrModalOpen(true); else connect(); }}
          onDisconnect={disconnectWA} onInbox={() => setTab('inbox')} onHandoffs={() => setTab('handoff')}
          onPersona={() => openAgentAI('persona')} onKnowledge={() => openAgentAI('knowledge')} onTest={() => setTab('coba-chat')}
        />}
        {tab === 'cs-workspace' && <FollowUpReminderCard query={reminderQuery} onOpen={openReminder} />}
        {showSetupWizard && (
          <SetupWizard
            agent={currentAgent}
            agentId={agentId}
            agentsLoaded={agentsQuery.isSuccess}
            connectionStatus={status}
            waNumber={waNumber}
            knowledge={knowledge}
            onAgentCreated={id => setAgentId(id)}
            onConnect={() => {
              if (status === 'qr' || status === 'connecting' || status === 'pairing') setQrModalOpen(true);
              else connect();
            }}
            onSaveProgress={saveOnboardingProgress}
            onActivate={activateAIFromWizard}
            onDone={() => setWizardSkippedFor(-1)}
            onSkip={() => setWizardSkippedFor(agentId)}
          />
        )}
        {tab === 'dashboard' && !showSetupWizard && !isCS && currentAgent && !currentAgent.onboarding_completed && !currentAgent.ai_enabled && (
          <Alert severity="info" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => setWizardSkippedFor(-1)}>Lanjutkan setup</Button>}>
            Setup awal belum selesai. Lanjutkan penuntun untuk mengaktifkan Asisten AI.
          </Alert>
        )}
        {tab === 'dashboard' && !showSetupWizard && (
          <DashboardOverview
            agent={currentAgent}
            reminders={<FollowUpReminderCard query={reminderQuery} onOpen={openReminder} />}
            states={{
              agents: queryLoadState(agentsQuery),
              connection: queryLoadState(statusQuery),
              unread: queryLoadState(unreadQuery),
              knowledge: queryLoadState(knowledgeQueryResult),
              handoffs: queryLoadState(handoffsQuery),
              statuses: queryLoadState(statusesQuery),
            }}
            connection={{ status, label: sl, number: waNumber, name: waName }}
            unreadCount={unreadByAgent.get(agentId) || 0}
            knowledgeCount={activeKnowledge.length}
            connectedCount={connectedCS}
            agentCount={agents.length}
            handoffs={handoffs}
            setupIssues={setupIssues}
            aiEnabled={aiEnabled}
            autoRead={autoRead}
            saving={saveAgentMut.isPending}
            connecting={connectMut.isPending}
            disconnecting={disconnectMut.isPending}
            onAdd={openAddAgent}
            onRetry={retryDashboard}
            onInbox={sender => {
              if (sender) setSeed({ kind: 'inbox', value: sender, n: Date.now() });
              setTab('inbox');
            }}
            onHandoffs={() => setTab('handoff')}
            onKnowledge={() => openAgentAI('knowledge')}
            onAssistant={() => openAgentAI('persona')}
            onManage={() => setManageOpen(true)}
            onSettings={() => setTab('settings')}
            onConnect={() => {
              if (status === 'qr' || status === 'connecting' || status === 'pairing') setQrModalOpen(true);
              else connect();
            }}
            onDisconnect={disconnectWA}
            onToggleAI={enabled => { void toggleAI(enabled); }}
            onToggleAutoRead={enabled => { void toggleAutoRead(enabled); }}
          />
        )}

        {tab === 'agent-ai' && canManageAI && (
          <Box>
            <PageHeader title="Asisten AI" subtitle="Isi profil, siapkan pengetahuan, lalu uji percakapannya."
              action={<Button variant="contained" startIcon={<ChatIcon />} disabled={settingsBaseline === null || saveAgentMut.isPending}
                onClick={async () => { if (!hasUnsavedSettings || await saveAgent()) setTab('coba-chat'); }}>{hasUnsavedSettings ? 'Simpan & uji' : 'Uji percakapan'}</Button>} />
            <Paper variant="outlined" sx={{ px: { xs: 2, sm: 2.5 }, py: 1.5, mb: 2 }}>
              <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2">Balasan otomatis</Typography>
                  <Typography variant="body2" color="text.secondary">{aiEnabled ? 'Aktif untuk ' + (currentAgent?.name || 'nomor ini') : 'Nonaktif · Uji percakapan sebelum mengaktifkan.'}</Typography>
                </Box>
                <Switch checked={aiEnabled} onChange={e => toggleAI(e.target.checked)} color="success"
                  disabled={settingsBaseline === null || saveAgentMut.isPending}
                  slotProps={{ input: { 'aria-label': 'Balasan otomatis' } }} />
              </Stack>
            </Paper>
            <Tabs value={agentAIView} onChange={(_, value: AgentAIView) => setAgentAIView(value)} aria-label="Bagian Asisten AI" sx={{ mb: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
              <Tab value="persona" label="Profil asisten" /><Tab value="knowledge" label="Pengetahuan" />
            </Tabs>
          </Box>
        )}

        {tab === 'agent-ai' && canManageAI && agentAIView === 'persona' && (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.65fr) minmax(280px, 1fr)' }, gap: 2.5, alignItems: 'start' }}>
            <AssistantPersonaPanel key={agentId} name={agentName} tone={tone} responseLength={responseLength} prompt={prompt}
              defaultPrompt={defaultInstructions.data?.system_prompt} preparing={defaultInstructions.isFetching}
              preparationError={defaultInstructions.isError} onRetry={() => { void defaultInstructions.refetch(); }} promptError={settingsErrors.prompt}
              nameError={settingsErrors.agentName} loading={settingsBaseline === null || settingsDraftAgent !== agentId} saving={saveAgentMut.isPending} dirty={hasUnsavedSettings}
              onName={value => { setAgentName(value); if (settingsErrors.agentName) setSettingsErrors(previous => ({ ...previous, agentName: '' })); }}
              onTone={setTone} onResponseLength={setResponseLength} onPrompt={value => { setPrompt(value); setSettingsErrors(previous => ({ ...previous, prompt: '' })); }} onSave={saveAgent} />
            <Stack spacing={2.5}>
              <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 2 }}>Sumber jawaban</Typography>
                <Stack spacing={2} divider={<Divider />}>
                  <Box><Typography variant="body2">FAQ, kebijakan, dan panduan</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5 }}>Tambahkan aturan lengkap beserta syaratnya, lalu terbitkan.</Typography>
                    <Button size="small" onClick={() => setAgentAIView('knowledge')} sx={{ mt: .5 }}>Kelola pengetahuan</Button></Box>
                  {!isCS && <Box><Typography variant="body2">Produk dan harga</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5 }}>Isi harga, deskripsi, dan gambar pada katalog produk.</Typography>
                    <Button size="small" onClick={() => setTab('produk')} sx={{ mt: .5 }}>Kelola produk</Button></Box>}
                </Stack>
              </Paper>
              <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
                <AIReadinessPanel agentId={agentId} dirty={hasUnsavedSettings}
                  onProfile={() => document.getElementById('assistant-name')?.focus()}
                  onKnowledge={() => setAgentAIView('knowledge')}
                  onTest={async () => { if (!hasUnsavedSettings || await saveAgent()) setTab('coba-chat'); }}
                  onModel={isCS ? undefined : () => setTab('ai-model')} />
              </Paper>
            </Stack>
          </Box>
        )}

        {tab === 'agent-ai' && canManageAI && agentAIView === 'knowledge' && (
          <Box>
            <KnowledgeCenter key={`${agentId}-${knowledgeReviewTarget.agentId === agentId ? knowledgeReviewTarget.revision : 0}`} initialFilter={knowledgeReviewTarget.agentId === agentId ? 'draft' : 'published'} agentId={agentId} preparationState={crawlData?.job?.status} items={knowledge} loading={knowledgeQueryResult.isLoading} error={knowledgeQueryResult.isError}
              onAdd={() => setKnowledgeSourcesOpen(true)} onTest={async () => { if (!hasUnsavedSettings || await saveAgent()) setTab('coba-chat'); }}
              onEdit={k => { setEditingKnowledge(k); setEditingKnowledgeDraft({ question: k.question, answer: k.answer, tags: k.tags || '', active: false, priority: k.priority || 0 }); setEditingImage(null); setEditingImagePreview(k.image_url || ''); setRemoveEditingImage(false); }} />
            <Accordion disableGutters sx={{ mt: 2.5, border: '1px solid', borderColor: 'divider', '&:before': { display: 'none' } }}>
              <AccordionSummary expandIcon={<ExpandMoreIcon />} aria-controls="ai-services-content" id="ai-services-heading" sx={{ px: { xs: 2, sm: 3 }, py: 1 }}>
                <Box><Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}><RuleIcon color="primary" /><Typography sx={{ fontWeight: 700 }}>Layanan yang bisa dibantu AI</Typography><Chip size="small" variant="outlined" label="Opsional" /></Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Untuk booking, pendaftaran, atau permintaan yang perlu dicatat. {aiForms.length ? `${aiForms.filter(form => form.enabled).length} layanan aktif.` : 'Tidak perlu diisi jika AI hanya menjawab pertanyaan.'}</Typography></Box>
              </AccordionSummary>
              <AccordionDetails sx={{ p: { xs: 1.5, sm: 2.5 }, pt: 0 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.15fr) minmax(320px, 0.85fr)' }, gap: 1.5, alignItems: 'start' }}>
            <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1, alignItems: { xs: 'stretch', sm: 'flex-start' }, justifyContent: 'space-between', mb: 1.25 }}>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{editingAIForm ? 'Edit layanan' : 'Tambah layanan'}</Typography>
                  <Typography variant="caption" color="text.secondary">Khusus booking, konsultasi, pendaftaran, survei, atau kebutuhan non-produk. Produk memakai checkout dari menu Produk.</Typography>
                </Box>
                {editingAIForm && <Button size="small" variant="outlined" sx={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={resetAIFormDraft}>Batal edit</Button>}
              </Stack>
              <Stack spacing={1.25}>
                <TextField size="small" fullWidth label="Nama layanan" placeholder="Booking konsultasi" value={aiFormName}
                  onChange={e => { setAIFormName(e.target.value); if (aiFormErrors.name) setAIFormErrors(p => ({ ...p, name: '' })); }}
                  error={!!aiFormErrors.name} helperText={aiFormErrors.name || 'Nama ini terlihat di ringkasan dan chat pelanggan.'} />
                <TextField size="small" fullWidth multiline rows={2} label="Tujuan layanan" placeholder="Mengumpulkan data calon customer yang ingin konsultasi bisnis."
                  value={aiFormGoal}
                  onChange={e => { setAIFormGoal(e.target.value); if (aiFormErrors.goal) setAIFormErrors(p => ({ ...p, goal: '' })); }}
                  error={!!aiFormErrors.goal} helperText={aiFormErrors.goal || 'AI memakai tujuan ini untuk mengenali kapan pelanggan siap melanjutkan pencatatan.'} />
                <TextField size="small" fullWidth multiline rows={3} label="Contoh kalimat pelanggan (opsional)"
                  placeholder={'Saya mau konsultasi\nBisa booking besok?\nMau daftar layanan'}
                  value={aiFormHints}
                  onChange={e => setAIFormHints(e.target.value)}
                  helperText="Satu contoh per baris. Ini bukan keyword wajib, hanya membantu AI lebih akurat memilih form." />

                <Box>
                  <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Data yang dibutuhkan</Typography>
                    <Button size="small" variant="outlined" startIcon={<AddIcon />} disabled={aiFormSteps.length >= 12} onClick={() => setAIFormSteps(prev => [...prev, { key: `field_${Date.now()}`, summary_label: '', label: '', type: 'text', required: true }])}>Tambah</Button>
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Form ini menjadi panduan internal. AI memakai data yang sudah disebut, menyesuaikan pertanyaan dengan obrolan, dan meminta konfirmasi sebelum menyimpan.</Typography>
                  <Stack spacing={1.5}>
                    {aiFormSteps.map((step, index) => (
                      <Box key={index} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 1.5 }}>
                        <Grid container spacing={1.5}>
                          <Grid size={{ xs: 12, md: 4 }}>
                            <TextField size="small" fullWidth label={`Nama data ${index + 1}`} placeholder="Nama lengkap" value={step.summary_label || ''}
                              onChange={e => updateAIFormStep(index, { summary_label: e.target.value })} slotProps={{ htmlInput: { maxLength: 80 } }} />
                          </Grid>
                          <Grid size={{ xs: 12, md: 8 }}>
                            <TextField size="small" fullWidth label={`Contoh pertanyaan ${index + 1}`} placeholder="Boleh dibantu nama lengkapnya?" value={step.label}
                              onChange={e => updateAIFormStep(index, { label: e.target.value })} />
                          </Grid>
                          <Grid size={{ xs: 12, md: 4 }}>
                            <TextField size="small" select fullWidth label="Tipe" value={step.type}
                              onChange={e => updateAIFormStep(index, { type: e.target.value as AIFormStepType, options: e.target.value === 'select' ? (step.options?.length ? step.options : ['Pilihan 1', 'Pilihan 2']) : undefined })}>
                              <MenuItem value="text">Teks</MenuItem>
                              <MenuItem value="number">Angka</MenuItem>
                              <MenuItem value="select">Pilihan</MenuItem>
                            </TextField>
                          </Grid>
                          <Grid size={{ xs: 12, md: 8 }}>
                            <Stack direction="row" sx={{ justifyContent: 'flex-end', alignItems: 'center', gap: 0.5 }}>
                              <FormControlLabel control={<Switch size="small" checked={step.required} onChange={e => updateAIFormStep(index, { required: e.target.checked })} />} label="Wajib" />
                              <IconButton size="small" color="error" aria-label={`Hapus data ${index + 1}`} disabled={aiFormSteps.length <= 1} onClick={() => setAIFormSteps(prev => prev.filter((_, i) => i !== index))}><DeleteIcon fontSize="small" /></IconButton>
                            </Stack>
                          </Grid>
                          {step.type === 'select' && (
                            <Grid size={{ xs: 12 }}>
                              <TextField size="small" fullWidth label="Opsi pilihan" value={(step.options || []).join(', ')}
                                onChange={e => updateAIFormStep(index, { options: e.target.value.split(',').map(v => v.trim()).filter(Boolean) })}
                                placeholder="Ya, Tidak, Mungkin" />
                            </Grid>
                          )}
                        </Grid>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.25 }}>
                          Di ringkasan: <Box component="span" sx={{ color: 'text.primary' }}>{step.summary_label?.trim() || 'Nama data'}: {step.type === 'number' ? '2' : step.type === 'select' ? (step.options?.[0] || 'Pilihan pelanggan') : 'Jawaban pelanggan'}</Box>
                        </Typography>
                      </Box>
                    ))}
                  </Stack>
                  {aiFormErrors.steps && <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.5 }}>{aiFormErrors.steps}</Typography>}
                </Box>

                <Divider />
                <FormControlLabel control={<Switch checked={aiFormEnabled} onChange={e => setAIFormEnabled(e.target.checked)} />} label="Layanan aktif" />
                <FormControlLabel control={<Switch checked={aiFormHandoff} onChange={e => setAIFormHandoff(e.target.checked)} />} label="Setelah konfirmasi, masukkan ke Butuh CS" />
                <TextField size="small" fullWidth multiline rows={2} label="Pesan setelah konfirmasi" value={aiFormSuccess}
                  onChange={e => setAIFormSuccess(e.target.value)}
                  helperText="Gunakan {code} untuk kode data dan {form} untuk nama form. Jika {code} tidak ditulis, sistem tetap menambahkannya otomatis." />
                <Alert severity="info">
                  AI memakai informasi yang sudah diberikan pelanggan dan menanyakan data yang masih kurang. Permintaan baru dicatat setelah pelanggan mengonfirmasi ringkasannya. Aktifkan layanan setelah data yang diminta sudah sesuai.
                </Alert>
                <Button variant="contained" onClick={saveAIForm} disabled={saveAIFormMut.isPending}>
                  {saveAIFormMut.isPending ? 'Menyimpan...' : editingAIForm ? 'Simpan perubahan' : 'Simpan layanan'}
                </Button>
              </Stack>
            </Paper>

            <Stack spacing={1.25}>
              <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Layanan tersedia</Typography>
                    <Typography variant="caption" color="text.secondary">Tentukan informasi wajib dan tujuan layanan. AI menanyakan data yang masih kurang sebelum meminta konfirmasi.</Typography>
                  </Box>
                  <Chip size="small" label={`${aiForms.length} layanan`} />
                </Stack>
                <Stack spacing={0.75}>
                  {aiForms.length === 0 && <Alert severity="info" icon={false}>Tambahkan layanan hanya jika AI perlu mencatat booking, pendaftaran, atau permintaan pelanggan.</Alert>}
                  {aiForms.map(form => (
                    <Box key={form.id} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 1 }}>
                      <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>{form.name}</Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{form.goal || 'Tanpa tujuan'}</Typography>
                        </Box>
                        <Chip size="small" color={form.enabled ? 'success' : 'default'} label={form.enabled ? 'Aktif' : 'Nonaktif'} />
                      </Stack>
                      <Stack direction="row" spacing={0.75} sx={{ mt: 0.75 }}>
                        <Button size="small" variant="outlined" startIcon={<EditIcon />} onClick={() => editAIForm(form)}>Edit</Button>
                        <Button size="small" color="error" variant="outlined" startIcon={<DeleteIcon />} onClick={() => void delAIForm(form)}>Hapus</Button>
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              </Paper>

              <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Data terbaru</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>Permintaan layanan yang sudah dikonfirmasi pelanggan.</Typography>
                <Stack spacing={0.75}>
                  {aiFormSubmissions.length === 0 && <Typography variant="caption" color="text.secondary">Belum ada data masuk.</Typography>}
                  {aiFormSubmissions.slice(0, 5).map(row => (
                    <Box key={row.id} sx={{ bgcolor: 'action.hover', borderRadius: 1, p: 1 }}>
                      <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>{row.code}</Typography>
                        <Chip size="small" color="success" label="Tersimpan" />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">{row.form?.name || 'Form AI'} · {row.sender}</Typography>
                      <Typography variant="caption" component="pre" sx={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', mt: 0.5, m: 0, color: 'text.secondary' }}>{row.summary}</Typography>
                    </Box>
                  ))}
                </Stack>
              </Paper>
            </Stack>
          </Box>
              </AccordionDetails>
            </Accordion>
            <Dialog open={knowledgeSourcesOpen} onClose={() => setKnowledgeSourcesOpen(false)} maxWidth="md" fullWidth sx={{ '& .MuiDialog-paper': { m: { xs: 1, sm: 4 }, width: { xs: 'calc(100% - 16px)', sm: 'calc(100% - 64px)' }, maxHeight: { xs: 'calc(100% - 16px)', sm: 'calc(100% - 64px)' } } }}>
              <DialogTitle>Tambah bahan</DialogTitle><DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
            <Stack direction="row" spacing={1} sx={{ mb: 3 }}>
              {[
                { value: 'manual' as const, label: 'Teks & gambar', icon: <EditIcon fontSize="small" /> },
                { value: 'pdf' as const, label: 'PDF', icon: <KnowledgeIcon fontSize="small" /> },
                { value: 'web' as const, label: 'Website', icon: <LanguageIcon fontSize="small" /> },
              ].map(item => <ToggleButton key={item.value} value={item.value} selected={knowledgeSource === item.value} disabled={addKnowledgeMut.isPending || generateKnowledgeMut.isPending}
                onClick={() => setKnowledgeSource(item.value)} sx={{ flex: 1, gap: 1, px: 1, textTransform: 'none', borderRadius: 1 }}>{item.icon}{item.label}</ToggleButton>)}
            </Stack>

            {knowledgeSource === 'web' && <WebKnowledgeImporter key={agentId} agentId={agentId} onReview={openKnowledgeReview} onClose={() => setKnowledgeSourcesOpen(false)} footerContainer={knowledgeActionsHost} />}
            {knowledgeSource === 'pdf' && <PDFKnowledgeImporter key={agentId} agentId={agentId} onReview={openKnowledgeReview} />}

            {knowledgeSource === 'manual' && (
              <Box>
                    <Stack spacing={2}>
                      <TextField size="small" label="Judul atau pertanyaan" value={newQ}
                        onChange={e => { setNewQ(e.target.value); if (knowledgeErrors.newQ) setKnowledgeErrors(p => ({...p, newQ: ''})); }}
                        placeholder="Nama produk atau topik informasi"
                        error={!!knowledgeErrors.newQ} helperText={knowledgeErrors.newQ} />
                      <TextField size="small" label="Informasi atau jawaban" multiline rows={5} value={newA}
                        onChange={e => { setNewA(e.target.value); if (knowledgeErrors.newA) setKnowledgeErrors(p => ({...p, newA: ''})); }}
                        error={!!knowledgeErrors.newA} helperText={knowledgeErrors.newA} />
                      <ImageUploadField title="Gambar bahan" hint="Brosur atau pratinjau yang boleh dikirim AI. Jelaskan isinya di atas." file={newImage}
                        onChange={setNewImage} onRemove={() => setNewImage(null)} disabled={addKnowledgeMut.isPending || generateKnowledgeMut.isPending} />
                      <Box component="details"><Typography component="summary" variant="body2" sx={{ cursor: 'pointer', color: 'text.secondary' }}>Kata pencarian</Typography>
                        <TextField fullWidth size="small" label="Kata pencarian" value={newTags} onChange={e => setNewTags(e.target.value)} placeholder="Pisahkan dengan koma" sx={{ mt: 1.5 }} />
                      </Box>
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                        <Button startIcon={generateKnowledgeMut.isPending ? <CircularProgress size={16} /> : <AutoAwesomeIcon />} variant="text" onClick={generateKnowledge} disabled={generateKnowledgeMut.isPending || addKnowledgeMut.isPending || !!newImage}>Bantu susun dengan AI</Button>
                      </Stack>
                      <Typography variant="caption" color="text.secondary">Tinjau dan terbitkan draf agar dipakai AI.</Typography>
                    </Stack>
              </Box>
            )}

              </DialogContent><DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.5 }}><div ref={setKnowledgeActionsHost} style={{ width: knowledgeSource === 'web' ? '100%' : undefined }} />{knowledgeSource !== 'web' && <Button disabled={addKnowledgeMut.isPending || generateKnowledgeMut.isPending} onClick={() => setKnowledgeSourcesOpen(false)}>Tutup</Button>}{knowledgeSource === 'manual' && <Button variant="contained" onClick={addKnowledge} disabled={addKnowledgeMut.isPending || generateKnowledgeMut.isPending}>Simpan draf</Button>}</DialogActions>
            </Dialog>
          </Box>
        )}

        <AISettingsPanel active={tab === 'ai-model'} />

        {tab === 'settings' && (
          <Box>
            <PageHeader
              title={<><SettingsIcon sx={{ mr: 1, verticalAlign: 'middle' }} />Pengaturan {currentAgent && <Typography component="span" color="text.secondary" sx={{ fontWeight: 400 }}>· {currentAgent.name}</Typography>}</>}
              subtitle="Atur otomasi percakapan dan pengelolaan nomor. Profil dan pengetahuan bisnis ada di menu Asisten AI."
            />

            <Card sx={{ mb: 1.5 }}>
              <CardContent>
                <Accordion disableGutters elevation={0} defaultExpanded={greetEnabled || bhEnabled} sx={{ border: '1px solid', borderColor: 'divider', '&:before': { display: 'none' } }}>
                  <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Otomasi percakapan</Typography>
                      <Typography variant="caption" color="text.secondary">Sapaan dan respons di luar jam kerja.</Typography>
                    </Box>
                  </AccordionSummary>
                  <AccordionDetails sx={{ pt: 0 }}>
                    <Grid container spacing={2}>
                  <Grid size={{ xs: 12, md: 6 }}>
                    <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Sapaan Otomatis</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ mb: 0.75, display: 'block' }}>
                      Pesan pembuka sekali saat kontak baru pertama chat.
                    </Typography>
                    <FormControlLabel control={<Switch checked={greetEnabled} onChange={e => setGreetEnabled(e.target.checked)} />} label="Aktifkan" />
                    <TextField fullWidth multiline rows={2} size="small" label="Pesan sapaan" value={greetMsg}
                      onChange={e => setGreetMsg(e.target.value)} disabled={!greetEnabled} sx={{ mt: 0.75 }}
                      placeholder="Halo kak! Ada yang bisa dibantu? 😊" />
                  </Grid>
                  <Grid size={{ xs: 12, md: 6 }}>
                    <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Jam Kerja</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ mb: 0.75, display: 'block' }}>
                      Di luar jam kerja bot tidak jawab pakai AI, hanya kirim pesan otomatis sekali.
                    </Typography>
                    <FormControlLabel control={<Switch checked={bhEnabled} onChange={e => setBhEnabled(e.target.checked)} />} label="Batasi jam kerja" />
                    <Stack direction="row" spacing={1} sx={{ my: 0.75 }}>
                      <TextField type="time" label="Mulai" size="small" value={bhStart} onChange={e => setBhStart(e.target.value)}
                        disabled={!bhEnabled} slotProps={{ inputLabel: { shrink: true } }} sx={{ flex: 1 }} />
                      <TextField type="time" label="Selesai" size="small" value={bhEnd} onChange={e => setBhEnd(e.target.value)}
                        disabled={!bhEnabled} slotProps={{ inputLabel: { shrink: true } }} sx={{ flex: 1 }} />
                    </Stack>
                    <TextField fullWidth multiline rows={2} size="small" label="Pesan di luar jam kerja" value={awayMsg}
                      onChange={e => setAwayMsg(e.target.value)} disabled={!bhEnabled}
                      placeholder="Mohon maaf, kami sedang di luar jam operasional. Pesan kakak akan kami balas pada jam kerja ya 🙏" />
                  </Grid>
                    </Grid>
                  </AccordionDetails>
                </Accordion>

                <Box sx={{ mt: 2, pt: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between', minHeight: 36 }}>
                    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minHeight: 24 }}>
                      {settingsBaseline !== null && !hasUnsavedSettings && <CheckCircleIcon color="success" fontSize="small" />}
                      <Typography variant="caption" color={hasUnsavedSettings ? 'warning.main' : 'text.secondary'} sx={{ fontWeight: 600 }}>
                        {settingsBaseline === null
                          ? 'Memuat pengaturan...'
                          : hasUnsavedSettings
                            ? 'Ada perubahan yang belum disimpan'
                            : 'Semua perubahan tersimpan'}
                      </Typography>
                    </Stack>
                    <Button
                      variant={hasUnsavedSettings ? 'contained' : 'outlined'}
                      onClick={saveAgent}
                      disabled={settingsBaseline === null || !hasUnsavedSettings || saveAgentMut.isPending}
                      startIcon={saveAgentMut.isPending ? <CircularProgress size={15} color="inherit" /> : undefined}
                      sx={{ minWidth: 170 }}
                    >
                      Simpan perubahan
                    </Button>
                  </Stack>
                </Box>
              </CardContent>
            </Card>

            <Card sx={{ borderColor: 'error.main' }}>
              <CardContent>
                <Typography variant="subtitle2" color="error" sx={{ mb: 1 }}>Zona Berbahaya</Typography>
                <Button variant="outlined" color="error" startIcon={<DeleteIcon />} onClick={deleteAgent} disabled={deleteAgentMut.isPending}>Hapus nomor ini</Button>
              </CardContent>
            </Card>
          </Box>
        )}

        {tab === 'handoff' && (
          <Box>
            <PageHeader
              title={<>Butuh CS ({handoffs.length})</>}
              subtitle="Percakapan yang membutuhkan bantuan CS. Pelanggan sudah diberi tahu tentang pengalihan dan AI dijeda."
            />
            {handoffs.length === 0 ? (
              <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
                <Typography color="text.secondary">Tidak ada antrian. Semua sudah ditangani.</Typography>
              </Paper>
            ) : (
              <Stack spacing={1.5}>
                {handoffs.map((h) => (
                  <Paper key={h.id} variant="outlined" sx={{ p: 2, display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', alignItems: { sm: 'center' }, gap: 1.5 }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 700 }}>{h.sender}</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-word' }}>&ldquo;{h.last_msg}&rdquo;</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
                        {h.status === 'handling' ? 'Ditangani CS' : 'Menunggu CS'} · AI dijeda sampai CS mengembalikan kendali.
                      </Typography>
                    </Box>
                    <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
                      <Button size="small" variant="outlined" onClick={() => { setSeed({ kind: 'inbox', value: h.sender, n: Date.now() }); setTab('inbox'); }}>
                        Balas
                      </Button>
                      <Button size="small" color="success" variant="contained" onClick={() => resumeHandoff.mutate(h.sender)}>
                        Kembalikan ke AI
                      </Button>
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            )}
            <Box sx={{ mt: 3 }}>
            {canManageAI && agentId > 0 && <HandoffSettingsPanel key={`handoff-settings-${agentId}`} agent={currentAgent} />}
            {canManageAI && agentId > 0 && <HandoffNotificationSettings key={agentId} agentId={agentId} />}
            <Accordion>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography variant="subtitle2">Cara menangani pengalihan ke CS</Typography></AccordionSummary>
              <AccordionDetails>
              <Box component="ul" sx={{ m: 0, pl: 2.25, '& li': { mb: 0.35 } }}>
                <li>
                  <Typography variant="body2" component="span">
                    <b>Sementara menunggu CS:</b> AI dijeda. Pesan baru pelanggan tetap masuk ke Inbox bersama riwayat percakapannya.
                  </Typography>
                </li>
                <li>
                  <Typography variant="body2" component="span">
                    <b>CS sudah membalas</b> (dari inbox/HP): asisten <b>diam</b> agar tidak menimpa percakapan manusia.
                  </Typography>
                </li>
                <li>
                  <Typography variant="body2" component="span">
                    <b>Antrean tetap tersimpan:</b> AI tidak melanjutkan sendiri. CS dapat melihat alasan pengalihan dan mengambil percakapan dari Inbox.
                  </Typography>
                </li>
                <li>
                  <Typography variant="body2" component="span">
                    <b>Kembalikan ke AI</b> setelah penanganan selesai agar asisten dapat menjawab pesan berikutnya.
                  </Typography>
                </li>
              </Box>
              </AccordionDetails>
            </Accordion>
            </Box>
          </Box>
        )}
        {tab === 'inbox' && (
          <Box sx={{ flex: 1, minHeight: 0, height: '100%', display: 'flex', flexDirection: 'column' }}>
            {inboxLink && agentsQuery.isSuccess && !agents.some(agent => agent.id === inboxLink.agentId) ? (
              <Alert severity="warning" sx={{ m: 2 }} action={<Button href="/app" color="inherit">Buka Inbox saya</Button>}>Percakapan dari notifikasi ini tidak tersedia untuk akun Anda. Minta admin memeriksa penugasan nomor CS.</Alert>
            ) : <InboxPanel
              key={agentId}
              agentId={agentId}
              agentName={currentAgent?.name || `CS ${agentId}`}
              agentSwitcher={agents.length > 0 ? <Stack direction="row" sx={{ alignItems: 'center', gap: 1, px: 2, pb: 1 }}>
                <TextField select fullWidth size="small" label="Nomor WhatsApp" value={agentId || ''} onChange={event => setAgentId(Number(event.target.value))}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', fontSize: 13 } }}>
                  {agents.map(agent => <MenuItem key={agent.id} value={agent.id}>
                    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                      <Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: dotColor(statusMap[agent.id]), flexShrink: 0 }} />
                      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{agent.name || `CS ${agent.id}`}</Box>
                      {!!unreadByAgent.get(agent.id) && <Box component="span" sx={{ color: 'primary.main', fontWeight: 700 }}>({unreadByAgent.get(agent.id)})</Box>}
                    </Box>
                  </MenuItem>)}
                </TextField>
                {!isCS && <Tooltip title="Kelola nomor WhatsApp"><IconButton aria-label="Kelola nomor WhatsApp" onClick={() => setManageOpen(true)}><ManageAccountsOutlinedIcon fontSize="small" /></IconButton></Tooltip>}
              </Stack> : undefined}
              aiEnabled={aiEnabled}
              canManageInbox={!isCS}
              notificationSoundEnabled={notificationSoundEnabled}
              onToggleNotificationSound={() => void toggleNotificationSound()}
              onActiveSenderChange={setActiveInboxSender}
              customerTyping={customerTyping}
              revokedMessageIDs={revokedMessageIDs}
              seed={seed?.kind === 'inbox' ? seed : inboxLink?.agentId === agentId && agents.some(agent => agent.id === inboxLink.agentId) ? inboxLink : null}
            />}
          </Box>
        )}
        {tab === 'coba-chat' && canManageAI && <TestChatPanel key={agentId} agentId={agentId} agent={currentAgent} knowledge={activeKnowledge} hasUnsavedSettings={hasUnsavedSettings} onSettings={() => { setTab('agent-ai'); setAgentAIView('persona'); }} onKnowledge={() => { setTab('agent-ai'); setAgentAIView('knowledge'); }} />}
        {tab === 'grup' && <GroupGuardPanel agentId={agentId} />}
        {tab === 'broadcast' && <BroadcastPanel key={agentId} agentId={agentId} seed={seed?.kind === 'broadcast' ? seed : null} />}
        {tab === 'kalender' && (
          <CalendarPanel
            key={agentId}
            agentId={agentId}
            seed={seed?.kind === 'schedule' ? seed : null}
            onSeedConsumed={() => setSeed(prev => (prev?.kind === 'schedule' ? null : prev))}
          />
        )}
        {tab === 'auto-reply' && <AutoReplyPanel agentId={agentId} />}
        {tab === 'template' && <TemplatePanel key={agentId} agentId={agentId} />}
        {tab === 'follow-up' && <FollowUpPanel key={agentId} agentId={agentId} canManageSequences={!isCS} canManageNotifications={canManageAI} onOpenChat={(number) => { setSeed({ kind: 'inbox', value: number, n: Date.now() }); setTab('inbox'); }} />}
        {tab === 'produk' && <ProductPanel key={agentId} agentId={agentId} />}
        {tab === 'alur' && <FlowPanel agentId={agentId} />}
        {tab === 'api' && <ApiPanel agentId={agentId} onOpenDashboard={() => setTab('dashboard')} />}
        {tab === 'widget' && <WidgetPanel agentId={agentId} />}
        {tab === 'status' && <StatusPanel key={agentId} agentId={agentId} connected={status === 'connected'} />}
        {tab === 'team' && !isCS && <TeamPanel />}
        {tab === 'kontak' && (
          <ContactsPanel
            key={`${agentId}:${seed?.kind === 'contacts' ? seed.n : 0}`}
            agentId={agentId}
            canBroadcast={!isCS}
            canBulkDelete={!isCS}
            onBroadcast={(recipients) => { setSeed({ kind: 'broadcast', value: recipients, n: Date.now() }); setTab('broadcast'); }}
            onScheduleBroadcast={(recipients) => { setSeed({ kind: 'schedule', value: recipients, n: Date.now() }); setTab('kalender'); }}
            onOpenChat={(number) => { setSeed({ kind: 'inbox', value: number, n: Date.now() }); setTab('inbox'); }} />
        )}
        </Box>
        </Box>
        <AppFooter />
      </Box>

      {/* Modal tautkan WhatsApp: dua metode — Scan QR & Kode Pasangan */}
      <Dialog open={qrModalOpen && canConnect} onClose={() => setQrModalOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ textAlign: 'center', pb: 0.5 }}>
          {status === 'connected' ? 'WhatsApp Tertaut' : 'Tautkan WhatsApp'}
        </DialogTitle>
        <DialogContent sx={{ textAlign: 'center' }}>
          {status === 'connected' ? (
            <Box sx={{ py: 3 }}>
              <CheckCircleIcon sx={{ fontSize: 64, color: 'success.main' }} />
              <Typography sx={{ mt: 1, fontWeight: 600 }}>{waName || 'Tersambung'}{waNumber ? ` · +${waNumber}` : ''}</Typography>
              <Typography variant="caption" color="text.secondary">Berhasil tersambung. Menutup otomatis…</Typography>
            </Box>
          ) : (
            <>
              {/* Dua kartu pilihan metode: Scan QR vs Kode Pasangan */}
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 2 }}>
                <Paper
                  onClick={() => { setConnectMethod('qr'); setQrError(''); }}
                  sx={{
                    flex: 1, p: 1.5, cursor: 'pointer', textAlign: 'center',
                    border: '2px solid',
                    borderColor: connectMethod === 'qr' ? 'success.main' : 'divider',
                    bgcolor: connectMethod === 'qr' ? 'rgba(37,211,102,0.06)' : 'transparent',
                    borderRadius: 2, transition: 'all 0.15s',
                    '&:hover': { borderColor: 'success.light' },
                  }}
                >
                  <QrCodeIcon sx={{ fontSize: 32, color: connectMethod === 'qr' ? 'success.main' : 'action.disabled' }} />
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mt: 0.5 }}>Scan QR</Typography>
                  <Typography variant="caption" color="text.secondary">Buka kamera HP · scan kode</Typography>
                </Paper>
                <Paper
                  onClick={() => { setConnectMethod('pairing'); setQrError(''); }}
                  sx={{
                    flex: 1, p: 1.5, cursor: 'pointer', textAlign: 'center',
                    border: '2px solid',
                    borderColor: connectMethod === 'pairing' ? 'success.main' : 'divider',
                    bgcolor: connectMethod === 'pairing' ? 'rgba(37,211,102,0.06)' : 'transparent',
                    borderRadius: 2, transition: 'all 0.15s',
                    '&:hover': { borderColor: 'success.light' },
                  }}
                >
                  <DialpadIcon sx={{ fontSize: 32, color: connectMethod === 'pairing' ? 'success.main' : 'action.disabled' }} />
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mt: 0.5 }}>Kode Pasangan</Typography>
                  <Typography variant="caption" color="text.secondary">Ketik kode 8 digit di WA</Typography>
                </Paper>
              </Stack>

              {connectMethod === 'qr' ? (
                status === 'expired' ? (
                  <Box sx={{ py: 4, px: 2 }}>
                    <Typography variant="body2" color="warning.main" sx={{ fontWeight: 600, mb: 0.5 }}>Kode kedaluwarsa</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Jendela scan sudah habis. Klik "Muat ulang QR" untuk membuat kode baru.
                    </Typography>
                  </Box>
                ) : qr ? (
                  <>
                    {riskAck ? (
                      <>
                        <Box sx={{ bgcolor: '#fff', p: 1.5, borderRadius: 2, display: 'inline-block', mt: 1, boxShadow: 'none', border: '1px solid', borderColor: 'divider' }}>
                          <QRCodeSVG role="img" aria-label="Kode QR WhatsApp" value={qr} size={220} level="L" includeMargin />
                        </Box>
                        <Box sx={{ mt: 1.5, px: 1 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.25 }}>Buka WhatsApp di HP</Typography>
                          <Typography variant="caption" color="text.secondary">
                            Setelan → Perangkat Tertaut → Tautkan Perangkat, lalu arahkan kamera ke QR ini.
                          </Typography>
                        </Box>
                        <Box sx={{ mt: 1.5 }}>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                            {qrSeconds > 0 ? `QR aktif. Kode diperbarui otomatis (${qrSeconds} detik). Scan kapan saja.` : 'Memuat kode baru…'}
                          </Typography>
                        </Box>
                      </>
                    ) : (
                      <Box sx={{ py: 5, px: 2 }}>
                        <Typography variant="body2" color="error" sx={{ fontWeight: 600 }}>
                          Centang persetujuan di bawah untuk menampilkan QR.
                        </Typography>
                      </Box>
                    )}
                  </>
                ) : qrError ? (
                  <Box sx={{ py: 4, px: 2 }}>
                    <Typography variant="body2" color="error" sx={{ fontWeight: 600, mb: 0.5 }}>Gagal menyiapkan QR</Typography>
                    <Typography variant="caption" color="text.secondary">{qrError}</Typography>
                  </Box>
                ) : (
                  <Box sx={{ py: 4 }}>
                    <CircularProgress />
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>Menyiapkan QR…</Typography>
                  </Box>
                )
              ) : (
                /* Metode kode pairing */
                pairCode ? (
                  <Box sx={{ py: 2 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>Masukkan kode ini di WhatsApp</Typography>
                    <Typography sx={{ fontFamily: 'monospace', fontSize: 32, fontWeight: 700, letterSpacing: 4 }}>
                      {pairCode.length === 8 ? `${pairCode.slice(0, 4)}-${pairCode.slice(4)}` : pairCode}
                    </Typography>
                    <Box sx={{ mt: 1.5, px: 1 }}>
                      <Typography variant="caption" color="text.secondary">
                        Setelan → Perangkat Tertaut → Tautkan Perangkat → <b>Tautkan dengan nomor telepon</b>, lalu ketik kode di atas.
                      </Typography>
                    </Box>
                  </Box>
                ) : (status === 'connecting' || pairMut.isPending) ? (
                  <Box sx={{ py: 4 }}>
                    <CircularProgress />
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>Membuat kode…</Typography>
                  </Box>
                ) : (
                  <Box sx={{ py: 1 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Nomor WhatsApp"
                      placeholder="+65 8123 4567 atau 081234567890"
                      value={pairPhone}
                      onChange={e => setPairPhone(e.target.value)}
                      disabled={!riskAck}
                      sx={{ mt: 1 }}
                    />
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75, textAlign: 'left' }}>
                      Masukkan nomor dengan kode negara, misalnya +65, +81, atau +62. Format lokal 08… khusus Indonesia.
                    </Typography>
                    {(pairError || qrError) && (
                      <Typography variant="caption" color="error" sx={{ display: 'block', mt: 1, textAlign: 'left' }}>
                        {qrError || pairError}
                      </Typography>
                    )}
                  </Box>
                )
              )}

              <FormControlLabel
                sx={{ mt: 1, alignItems: 'flex-start', mx: 0 }}
                control={<Checkbox checked={riskAck} onChange={e => setRiskAck(e.target.checked)} size="small" color={riskAck ? 'primary' : 'error'} sx={{ py: 0, pl: 0 }} />}
                label={
                  <Typography variant="caption" color={riskAck ? 'text.secondary' : 'error'} sx={{ textAlign: 'left', display: 'block', lineHeight: 1.4 }}>
                    Saya paham WhatsApp saya berisiko diblokir dan WhatsApp Blast Source tidak bertanggung jawab atas hal itu.
                  </Typography>
                }
              />
            </>
          )}
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'center', pb: 2 }}>
          <Button onClick={() => setQrModalOpen(false)}>{status === 'connected' ? 'Selesai' : 'Tutup'}</Button>
          {status !== 'connected' && connectMethod === 'qr' && (
            <Button onClick={connect} disabled={connectMut.isPending || !riskAck} startIcon={<QrCodeIcon />}>Muat ulang QR</Button>
          )}
          {status !== 'connected' && connectMethod === 'pairing' && (
            <Button onClick={connectPairing} disabled={pairMut.isPending || !riskAck || !pairPhone.trim()} startIcon={<DialpadIcon />}>
              {pairCode ? 'Buat Ulang Kode' : 'Buat Kode'}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <Dialog open={showGuardModal} onClose={() => setShowGuardModal(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Lengkapi pengaturan sebelum mengaktifkan AI</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Simpan profil asisten terlebih dahulu.
          </Typography>
          <Stack spacing={1.5}>
            {['Instruksi asisten', 'Gaya bahasa'].map((item) => {
              const isMissing = guardMissing.includes(item);
              return (
                <Paper key={item} variant="outlined" sx={{ p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5, borderColor: isMissing ? 'error.light' : 'success.light' }}>
                  <Typography sx={{ fontSize: 18 }}>{isMissing ? '❌' : '✅'}</Typography>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{item}</Typography>
                    <Typography variant="caption" color="text.secondary">{isMissing ? 'Belum diisi' : 'Sudah lengkap'}</Typography>
                  </Box>
                  {isMissing && (
                    <Button size="small" variant="outlined" onClick={() => { setShowGuardModal(false); openAgentAI('persona'); }}>Lengkapi</Button>
                  )}
                </Paper>
              );
            })}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => { setShowGuardModal(false); openAgentAI('persona'); }}>Isi profil</Button>
          <Button onClick={() => setShowGuardModal(false)}>Nanti saja</Button>
        </DialogActions>
      </Dialog>



      <Popover
        open={!!profileAnchor}
        anchorEl={profileAnchor}
        onClose={() => setProfileAnchor(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { sx: { p: 2, minWidth: 220 } } }}
      >
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <Avatar sx={{ bgcolor: 'primary.main', width: 40, height: 40, fontSize: 16 }}>
              {(user.name || user.username || 'U').charAt(0).toUpperCase()}
            </Avatar>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{user.name || user.username}</Typography>
              <Typography variant="caption" color="text.secondary">{user.email || '—'}</Typography>
              {user.phone && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>+{user.phone}</Typography>}
            </Box>
          </Stack>
          {user.role && (
            <Chip label={user.role === 'admin' ? 'Super Admin' : user.role === 'owner' ? 'Owner' : user.role}
              size="small" color={user.role === 'admin' ? 'error' : 'primary'} variant="outlined" sx={{ alignSelf: 'flex-start' }} />
          )}
        </Stack>
      </Popover>

      <Dialog open={manageOpen} onClose={() => setManageOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Kelola nomor WhatsApp</DialogTitle>
        <DialogContent>
          <Typography variant="caption" color="text.secondary">
            {agents.length} nomor terdaftar.
          </Typography>
          <Stack spacing={1} sx={{ mt: 1 }}>
            {agents.map(a => (
              <Paper key={a.id} variant="outlined" sx={{ p: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: dotColor(statusMap[a.id]), flexShrink: 0 }} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {a.name || `CS ${a.id}`}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {statusMap[a.id] === 'connected' ? 'Tersambung' : 'Belum tersambung'}
                    {a.number ? ` · +${a.number}` : ''}
                  </Typography>
                </Box>
                {a.id === agentId && <Chip label="aktif" size="small" color="primary" variant="outlined" sx={{ height: 20, fontSize: '0.68rem' }} />}
                <Tooltip title="Ganti nama">
                  <IconButton size="small" onClick={() => openRenameAgent(a)} aria-label={`Ganti nama ${a.name || `CS ${a.id}`}`}>
                    <EditIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title={agents.length <= 1 ? 'Minimal harus ada 1 nomor' : 'Hapus nomor'}>
                  <span>
                    <IconButton size="small" color="error" disabled={agents.length <= 1 || deleteAgentMut.isPending}
                      onClick={() => deleteAgentById(a.id, a.name)}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
              </Paper>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setManageOpen(false)}>Tutup</Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openAddAgent} disabled={createAgentMut.isPending}>
            Tambah nomor
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!renameTarget} onClose={() => setRenameTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Ganti nama asisten</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus fullWidth size="small" sx={{ mt: 1 }}
            label="Nama asisten"
            placeholder="mis. Admin Maya"
            value={renameName}
            onChange={e => { setRenameName(e.target.value); if (renameError) setRenameError(''); }}
            onKeyDown={e => { if (e.key === 'Enter') submitRenameAgent(); }}
            error={!!renameError}
            helperText={renameError || 'Dipakai AI saat pelanggan bertanya siapa yang melayani. Profil bisnis dapat diperbarui di Asisten AI.'}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRenameTarget(null)}>Batal</Button>
          <Button variant="contained" onClick={submitRenameAgent} disabled={renameAgentMut.isPending}>Simpan</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={addOpen} onClose={() => setAddOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Tambah nomor WhatsApp</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus fullWidth size="small" sx={{ mt: 1 }}
            label="Nama asisten"
            placeholder="mis. Admin Maya"
            value={newAgentName}
            onChange={e => { setNewAgentName(e.target.value); if (addError) setAddError(''); }}
            onKeyDown={e => { if (e.key === 'Enter') submitNewAgent(); }}
            error={!!addError}
            helperText={addError || 'Dipakai AI saat pelanggan bertanya siapa yang melayani.'}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddOpen(false)}>Batal</Button>
          <Button variant="contained" onClick={submitNewAgent} disabled={createAgentMut.isPending}>Simpan</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={profileModalOpen} onClose={() => setProfileModalOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Profil</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Nama" size="small" fullWidth value={profileName} onChange={e => setProfileName(e.target.value)} autoFocus />
            <TextField label="Email" size="small" fullWidth value={user.email || ''} disabled helperText="Email tidak bisa diubah" />
            <TextField label="Nomor WhatsApp" size="small" fullWidth value={user.phone ? `+${user.phone}` : '—'} disabled helperText="Nomor tidak bisa diubah" />
            <Divider />
            <Typography variant="caption" color="text.secondary">Ganti password (isi hanya jika ingin mengganti)</Typography>
            <TextField label="Password lama" size="small" type="password" fullWidth value={profileOldPassword} onChange={e => setProfileOldPassword(e.target.value)} />
            <TextField label="Password baru" size="small" type="password" fullWidth value={profileNewPassword} onChange={e => setProfileNewPassword(e.target.value)} helperText="Minimal 8 karakter" />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setProfileModalOpen(false)}>Batal</Button>
          <Button variant="contained" onClick={saveProfile} disabled={profileSaving || !profileName.trim()}>
            {profileSaving ? 'Menyimpan…' : 'Simpan'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!editingKnowledge} onClose={() => setEditingKnowledge(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Edit bahan</DialogTitle>
        <DialogContent>
          <Stack spacing={1.25} sx={{ pt: 0.5 }}>
            <TextField size="small" label="Pertanyaan" value={editingKnowledgeDraft.question}
              onChange={e => setEditingKnowledgeDraft(d => ({ ...d, question: e.target.value }))} />
            <TextField size="small" label="Jawaban" multiline minRows={4} value={editingKnowledgeDraft.answer}
              onChange={e => setEditingKnowledgeDraft(d => ({ ...d, answer: e.target.value }))} />
            <ImageUploadField title="Gambar bahan" hint="Pratinjau yang boleh dikirim AI kepada pelanggan." file={editingImage} preview={editingImagePreview}
              onChange={file => { setEditingImage(file); setRemoveEditingImage(false); }} onRemove={() => { setEditingImage(null); setEditingImagePreview(''); setRemoveEditingImage(true); }} disabled={updateKnowledgeMut.isPending} />
            <Box component="details"><Typography component="summary" variant="body2" sx={{ cursor: 'pointer', color: 'text.secondary' }}>Kata pencarian</Typography>
              <TextField fullWidth size="small" label="Kata pencarian" value={editingKnowledgeDraft.tags} onChange={e => setEditingKnowledgeDraft(d => ({ ...d, tags: e.target.value }))} sx={{ mt: 1.5 }} />
            </Box>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: { sm: 'center' } }}>
              <Alert severity="info" sx={{ flex: 1 }}>Revisi disimpan sebagai draf untuk ditinjau.</Alert>
              <TextField
                size="small"
                type="number"
                label="Prioritas"
                value={editingKnowledgeDraft.priority}
                onChange={e => setEditingKnowledgeDraft(d => ({ ...d, priority: Math.max(-100, Math.min(100, Number(e.target.value) || 0)) }))}
                helperText="-100 sampai 100"
                sx={{ width: { sm: 150 } }}
              />
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditingKnowledge(null)} disabled={updateKnowledgeMut.isPending}>Batal</Button>
          <Button variant="contained" disabled={!editingKnowledgeDraft.question.trim() || !editingKnowledgeDraft.answer.trim() || updateKnowledgeMut.isPending}
            onClick={async () => {
              if (!editingKnowledge) return;
              try {
                await updateKnowledgeMut.mutateAsync({
                  id: editingKnowledge.id,
                  ...editingKnowledgeDraft,
                  image: editingImage,
                  remove_image: removeEditingImage,
                });
                setEditingKnowledge(null);
                swalToast('Draft disimpan. Tinjau sebelum diterbitkan.', 'success');
              } catch (error) {
                const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'FAQ belum bisa diperbarui';
                swalToast(message, 'error');
              }
            }}>
            {updateKnowledgeMut.isPending ? 'Menyimpan…' : 'Simpan'}
          </Button>
        </DialogActions>
      </Dialog>


    </Box>
  );
}
