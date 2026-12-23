// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { clearInboxSession } from '../services/inboxRecovery';
import { isAxiosError } from 'axios';
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import ImageUploadField from '../components/common/ImageUploadField';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import {
  Box, Typography, Button, CircularProgress, TextField,
  Stack, Paper, Divider,
  Switch, Dialog, DialogTitle, DialogContent, DialogActions,
  Alert, Tabs, Tab, Snackbar, IconButton,
  Accordion, AccordionSummary, AccordionDetails,
} from '@mui/material';
import AIServicePanel from '../components/dashboard/AIServicePanel';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import QrCodeIcon from '@mui/icons-material/QrCode';
import WhatsAppLinkDialog, { type LinkMethod } from '../components/dashboard/WhatsAppLinkDialog';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import DashboardIcon from '@mui/icons-material/DashboardOutlined';
import InboxIcon from '@mui/icons-material/InboxOutlined';
import ChatIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import CloseRounded from '@mui/icons-material/CloseRounded';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import CalendarIcon from '@mui/icons-material/EventAvailableOutlined';
import RuleIcon from '@mui/icons-material/RuleOutlined';
import TemplateIcon from '@mui/icons-material/TextSnippetOutlined';
import FollowUpIcon from '@mui/icons-material/ScheduleSendOutlined';
import ShieldIcon from '@mui/icons-material/ShieldOutlined';
import ContactsIcon from '@mui/icons-material/ContactsOutlined';
import { AccountMenu, ProfileDialog, type AccountUser, type ProfileView } from '../components/dashboard/AccountProfile';
import { whatsappStatusLabel } from '../services/whatsappConnection';
import { swalConfirm, swalAlert, swalToast } from '../services/swal';
import { playInboxSound, unlockInboxSound } from '../services/inboxSound';
import SettingsIcon from '@mui/icons-material/Settings';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import SmartToyIcon from '@mui/icons-material/SmartToyOutlined';
import KnowledgeSources from '../components/knowledge/KnowledgeSources';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import EmptyState from '../components/common/EmptyState';
import DashboardOverview from '../components/DashboardOverview';
import ManageNumbersDialog from '../components/dashboard/ManageNumbersDialog';
import NumberNameDialog from '../components/dashboard/NumberNameDialog';
import SetupWizard from '../components/SetupWizard';
import DashboardSidebar from '../components/DashboardSidebar';
import DashboardHeader from '../components/dashboard/DashboardHeader';
import QuickSettings from '../components/dashboard/QuickSettings';
import NumberSettings, { type SettingsPage } from '../components/dashboard/NumberSettings';
import AgentSwitcher from '../components/dashboard/AgentSwitcher';
import { SIDEBAR_DESKTOP_MEDIA, SIDEBAR_DESKTOP_QUERY } from '../components/dashboardLayout';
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
import AIReadinessPanel from '../components/AIReadinessPanel';
import { instructionLimitError } from '../components/responseStyles';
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
  type AIReadiness, useCreateAgent, useDeleteAgent, useRenameAgent, useSaveAgent, useAgentConnect, useAgentDisconnect,
  useAddKnowledge, useUpdateKnowledge, useGenerateKnowledge,
  useAgentHandoffs, useResumeHandoff,
  useCrawlStatus, useDefaultAssistantInstructions,
  useAgentConnectPairing,
  useInboxRealtime,
} from '../hooks';

import { importReview, knowledgeAvailable, type ReviewFilter } from '../services/knowledgeList';
import { closeDesktopAlerts, desktopIncoming, notificationScope, watchDesktopAlerts, type InboxBanner } from '../services/inboxDesktop';
import { createInboxTyping } from '../services/inboxTyping';
import type { Agent, KnowledgeItem, InboxRealtimeEvent } from '../types';

type AgentAIView = 'persona' | 'knowledge' | 'ai-services' | 'guide';

function normalizeInboxSenderKey(value?: string) {
  const raw = (value || '').trim();
  if (!raw) return '';
  if (raw.endsWith('@g.us')) return raw;
  return raw.split('@', 1)[0].split(':', 1)[0].replace(/\D/g, '');
}

function InboxRealtimeSubscription({
  scope,
  agentId,
  activeSender,
  onIncoming,
  onEvent,
  refreshData,
}: {
  scope: string;
  agentId: number;
  activeSender: string;
  onIncoming: (event: InboxRealtimeEvent) => void;
  onEvent: (event: InboxRealtimeEvent) => void;
  refreshData: boolean;
}) {
  useInboxRealtime(agentId, activeSender, onIncoming, onEvent, refreshData, scope);
  return null;
}

type AgentSettingsDraft = {
  name: string;
  system_prompt: string;
  tone: string;
  response_length: 'short' | 'balanced' | 'detailed';
  agentic_enabled: boolean;
};

function settingsFromAgent(agent?: Agent): AgentSettingsDraft {
  return {
    name: agent?.name || '',
    system_prompt: agent?.system_prompt || '',
    tone: agent?.tone || 'ramah',
    response_length: agent?.response_length || 'balanced',
    agentic_enabled: true,
  };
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

// Skipping is a browser preference, independent of AI activation and saved steps.
function useSetupSkip(operator: string, agentId: number) {
  const key = `chatloop.setup.skipped.${operator}.${agentId}`;
  const saved = useMemo(() => {
    try { return localStorage.getItem(key) === '1'; }
    catch { return false; }
  }, [key]);
  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const setSkipped = (skip: boolean) => {
    try {
      if (skip) localStorage.setItem(key, '1');
      else localStorage.removeItem(key);
    } catch { /* Keep the choice for this session if browser storage is full. */ }
    setChoices(previous => ({ ...previous, [key]: skip }));
  };
  return [choices[key] ?? saved, setSkipped] as const;
}

export default function Dashboard() {
  const user = JSON.parse(localStorage.getItem('user') || '{}') as AccountUser;
  const isCS = user.role === 'cs';
  const [inboxLink] = useState(() => readInboxLink(window.location.search));
  const [requestedTab, setTab] = useState(() => {
    if (inboxLink) return 'inbox';
    const saved = localStorage.getItem('wai_tab');
    const normalized = saved === 'knowledge' || saved === 'ai-services' ? 'agent-ai' : saved;
    const valid = !!normalized && NAV_ITEMS.some(n => n.id === normalized);
    if (isCS) return normalized && ['cs-workspace', 'inbox', 'kontak', 'handoff', 'follow-up', 'agent-ai', 'coba-chat'].includes(normalized) ? normalized : 'cs-workspace';
    return valid && normalized ? normalized : 'dashboard';
  });
  const [agentAIView, setAgentAIView] = useState<AgentAIView>(() => {
    const saved = localStorage.getItem('wai_tab');
    return saved === 'knowledge' || saved === 'ai-services' ? saved : 'persona';
  });
  // seed = data yang dioper antar-tab (mis. dari Kontak ke Broadcast/Jadwal/Inbox). n = pemicu agar efek jalan ulang.
  const [seed, setSeed] = useState<{ kind: 'broadcast' | 'schedule' | 'inbox' | 'contacts'; value: string; n: number; scope?: string; filter?: 'unread' } | null>(null);
  const [selectedId, setAgentId] = useState<number>(() => inboxLink?.agentId || Number(localStorage.getItem('wai_agent')) || 0);
  const agentsQuery = useAgents();
  const { data: agents = [] } = agentsQuery;
  const currentAgent = agents.find(agent => agent.id === selectedId) ?? agents[0];
  const agentId = currentAgent?.id ?? 0;
  const canConnect = !isCS || currentAgent?.permissions?.connect === true;
  const canManageAI = !isCS || currentAgent?.permissions?.manage_ai === true;
  const tab = isCS && (!currentAgent || (!canManageAI && ['agent-ai', 'coba-chat'].includes(requestedTab)))
    && !agentsQuery.isPending ? 'cs-workspace' : requestedTab;
  const needsAgent = !['dashboard', 'cs-workspace', 'team', 'ai-model'].includes(tab);
  const missingAgent = needsAgent && !currentAgent;
  const [activeInboxSender, setActiveInboxSender] = useState('');
  const [inboxBanner, setInboxBanner] = useState<(InboxBanner & { id: number }) | null>(null);
  const accountScope = agentId + '/' + (currentAgent?.inbox_owner_number || currentAgent?.number || '');
  const typing = useMemo(() => createInboxTyping(agentId, accountScope), [agentId, accountScope]);
  useEffect(() => () => typing.clear(), [typing]);
  const [realtimeRevokes, setRealtimeRevokes] = useState<Array<{
    agentId: number;
    sender: string;
    messageId: string;
    hidden: boolean;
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
  const operatorKey = String(user.id || user.username || 'current');
  const openReminder = (item?: FollowUpReminder) => {
    if (item) { setReminderCenter(false); setAgentId(item.agent_id); setReminderDetail(item); }
    else setReminderCenter(true);
  };
  const reminderQuery = useFollowUpReminders(operatorKey, openReminder, playNotification);
  const availableDevices = useRef(agents);
  useEffect(() => {
    availableDevices.current = agents;
  }, [agents]);
  useEffect(watchDesktopAlerts, [operatorKey]);
  const handleIncomingMessage = useCallback((event: InboxRealtimeEvent) => {
    playNotification();
    const device = availableDevices.current.find(item => item.id === event.agent_id);
    const from = normalizeInboxSenderKey(event.sender);
    if (!device || !from) return;
    const scope = notificationScope(operatorKey, device);
    const session = localStorage.getItem('token');
    const current = () => session && localStorage.getItem('token') === session &&
      availableDevices.current.some(item => notificationScope(operatorKey, item) === scope);
    desktopIncoming(scope, event, device.inbox_owner_number || device.number || '', () => {
      if (!current()) return;
      setAgentId(device.id);
      setSeed({ kind: 'inbox', value: from, n: Date.now(), scope: device.id + '/' + (device.inbox_owner_number || device.number || '') });
      setTab('inbox');
    }, {
      reading: tab === 'inbox' && device.id === agentId && normalizeInboxSenderKey(activeInboxSender) === from,
      show: notice => { if (current()) setInboxBanner({ ...notice, id: Date.now() }); },
    });
  }, [operatorKey, playNotification, tab, agentId, activeInboxSender]);
  const handleInboxRealtimeEvent = useCallback((event: InboxRealtimeEvent) => {
    typing.apply(event);
    if (event.kind !== 'revoke' && event.kind !== 'delete') return;
    const eventAgentId = Number(event.agent_id) || agentId;
    const sender = normalizeInboxSenderKey(event.sender || event.number || event.chat);
    if (!sender) return;
    const messageId = (event.message_id || '').trim();
    if ((event.kind === 'revoke' || event.kind === 'delete') && messageId) {
      const hidden = event.kind === 'delete';
      setRealtimeRevokes((current) => {
        if (current.some((item) => (
          item.agentId === eventAgentId && item.sender === sender && item.messageId === messageId && item.hidden === hidden
        ))) {
          return current;
        }
        return [...current, { agentId: eventAgentId, sender, messageId, hidden }].slice(-512);
      });
    }
  }, [agentId, typing]);
  const revokedMessageIDs = useMemo(() => {
    const sender = normalizeInboxSenderKey(activeInboxSender);
    const changes = realtimeRevokes.filter(item => item.agentId === agentId && item.sender === sender);
    return {
      revoked: changes.filter(item => !item.hidden).map(item => item.messageId),
      hidden: changes.filter(item => item.hidden).map(item => item.messageId),
    };
  }, [activeInboxSender, agentId, realtimeRevokes]);
  // Keep only user edits in state. Polling can refresh untouched fields, and
  // switching numbers never transfers a persona or an unsaved instruction.
  const [personaDrafts, setPersonaDrafts] = useState<Record<number, Partial<AgentSettingsDraft>>>({});
  const changePersona = (fields: Partial<AgentSettingsDraft>) =>
    setPersonaDrafts(all => ({ ...all, [agentId]: { ...all[agentId], ...fields } }));
  const aiEnabled = currentAgent?.ai_enabled === true;
  const autoRead = !!currentAgent?.auto_read;
  const [knowledgeSourcesOpen, setKnowledgeSourcesOpen] = useState(false);
  const [knowledgeActionsHost, setKnowledgeActionsHost] = useState<HTMLDivElement | null>(null);
  const [knowledgeReviewTarget, setKnowledgeReviewTarget] = useState<{ agentId: number; revision: number; filter: ReviewFilter }>({ agentId: 0, revision: 0, filter: 'published' });
  const [showGuardModal, setShowGuardModal] = useState(false);
  const [quickSettings, setQuickSettings] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsPage, setSettingsPage] = useState<SettingsPage>(() => {
    const page = localStorage.getItem('wai_settings_tab');
    return page === 'hours' || page === 'number-settings' ? page : 'greeting';
  });
  useEffect(() => { localStorage.setItem('wai_settings_tab', settingsPage); }, [settingsPage]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('chatloop_sidebar_collapsed') === 'true');
  const contentRef = useRef<HTMLDivElement>(null);
  const toggleSidebar = () => setSidebarCollapsed(value => {
    localStorage.setItem('chatloop_sidebar_collapsed', String(!value));
    return !value;
  });
  const dashboardAgentId = tab === 'dashboard' ? agentId : undefined;
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
    const page = contentRef.current?.firstElementChild;
    if (!page || tab === 'inbox' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const enter = page.animate(
      [{ opacity: .25, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 215, easing: 'cubic-bezier(.2,0,0,1)' },
    );
    return () => enter.cancel();
  }, [tab, dashboardAgentId]);

  const [guardMissing, setGuardMissing] = useState<string[]>([]);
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
  const [settingsErrors, setSettingsErrors] = useState<Record<string, string>>({});
  const [profileAnchor, setProfileAnchor] = useState<HTMLElement | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [numberEditor, setNumberEditor] = useState<Agent | 'add' | null>(null);
  const [profileView, setProfileView] = useState<ProfileView | null>(null);
  const [setupSkipped, setSetupSkipped] = useSetupSkip(operatorKey, agentId);
  const openAgentAI = (view: AgentAIView = 'persona') => {
    setAgentAIView(view);
    setTab('agent-ai');
  };

  // ---- TanStack Query: data fetching + auto-polling, tanpa useEffect/setInterval manual ----

  const statusesQuery = useAgentStatuses();
  const { data: accountStatuses } = statusesQuery;
  const unreadQuery = useAgentUnreadSummary();
  const { data: unreadSummary } = unreadQuery;
  const statusQuery = useAgentStatus(agentId);
  const { data: statusData } = statusQuery;
  const knowledgeQueryResult = useAgentKnowledge(agentId, canManageAI);
  const { data: knowledge = [], refetch: refetchKnowledge } = knowledgeQueryResult;
  const activeKnowledge = useMemo(() => knowledge.filter(item => knowledgeAvailable(item)), [knowledge]);
  const handoffsQuery = useAgentHandoffs(agentId);
  const { data: handoffs = [] } = handoffsQuery;
  const resumeHandoff = useResumeHandoff(agentId);

  const status = statusQuery.isError || statusQuery.isPaused ? 'unavailable' : statusData?.status || 'checking';
  const statusMap: Record<number, string> = { ...(statusesQuery.isError || statusesQuery.isPaused ? {} : accountStatuses), [agentId]: status };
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
  const defaultInstructions = useDefaultAssistantInstructions(agentId, canManageAI && tab === 'agent-ai'
    && (agentAIView === 'persona' || !currentAgent?.system_prompt?.trim()));
  const createAgentMut = useCreateAgent();
  const deleteAgentMut = useDeleteAgent();
  const renameAgentMut = useRenameAgent();
  const addKnowledgeMut = useAddKnowledge(agentId);
  const updateKnowledgeMut = useUpdateKnowledge(agentId);
  const generateKnowledgeMut = useGenerateKnowledge(agentId);

  const { data: crawlData } = useCrawlStatus(agentId, canManageAI);
  // ---- QR modal (sambung WhatsApp) ----
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [connectMethod, setConnectMethod] = useState<LinkMethod>('qr');
  const [qrError, setQrError] = useState('');

  const original = settingsFromAgent(currentAgent);
  const personaDraft = personaDrafts[agentId];
  const currentSettings: AgentSettingsDraft = {
    ...original,
    system_prompt: original.system_prompt.trim() ? original.system_prompt : defaultInstructions.data?.system_prompt ?? '',
    ...personaDraft,
  };
  const { name: agentName, system_prompt: prompt, tone, response_length: responseLength } = currentSettings;
  const hasUnsavedSettings = !!currentAgent && Object.keys(original).some(key =>
    original[key as keyof AgentSettingsDraft] !== currentSettings[key as keyof AgentSettingsDraft]);

  // Close scoped dialogs immediately when access changes, including while a
  // permissions refresh switches the user to a different number.
  const editorScope = [agentId, canConnect, canManageAI].join('/');
  const [previousScope, setPreviousScope] = useState(editorScope);
  if (previousScope !== editorScope) {
    setPreviousScope(editorScope);
    setQrModalOpen(false);
    setKnowledgeSourcesOpen(false);
    setKnowledgeSource('manual');
    setNewQ(''); setNewA(''); setNewTags(''); setNewImage(null); setKnowledgeErrors({});
    setEditingKnowledge(null);
    setSettingsErrors({});
  }

  // ---- Simpan tab & CS ke localStorage ----

  useEffect(() => {
    localStorage.setItem('wai_tab', tab === 'agent-ai' && (agentAIView === 'knowledge' || agentAIView === 'ai-services') ? agentAIView : tab);
  }, [tab, agentAIView]);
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

  // Show confirmation briefly after the server confirms the link.
  useEffect(() => {
    if (qrModalOpen && status === 'connected') {
      const t = setTimeout(() => setQrModalOpen(false), 1400); // tampilkan sukses sejenak lalu tutup
      return () => clearTimeout(t);
    }
  }, [qrModalOpen, status]);

  const connect = () => {
    setQrError('');
    setConnectMethod('qr');
    if (!connectMut.isPending) connectMut.mutate(undefined, {
      onError: err => setQrError((isAxiosError<{ error?: string }>(err) && err.response?.data?.error) || 'Gagal memulai koneksi. Coba lagi.'),
    });
  };

  const openConnection = () => {
    if (!canConnect) return;
    setQrModalOpen(true);
    setQrError('');
    if (status === 'pairing') setConnectMethod('pairing');
    else if (status === 'qr') setConnectMethod('qr');
    else if (status !== 'connecting') connect();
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

  const connectPairing = (phone: string) => {
    setQrError('');
    if (!pairMut.isPending) pairMut.mutate(phone, {
      onError: err => setQrError((isAxiosError<{ error?: string }>(err) && err.response?.data?.error) || 'Gagal membuat kode. Coba lagi.'),
    });
  };

  const disconnectWA = async () => {
    if (!await swalConfirm('Putuskan WhatsApp?', 'Tautkan nomor yang sama untuk memulihkan Inbox. Jika nomornya berbeda, riwayat dipisahkan, pengiriman lama dihentikan dan balasan AI dimatikan.')) return;
    try { await disconnectMut.mutateAsync(); } catch { /* refresh status agar UI tetap sinkron */ }
  };

  const saveAgent = async () => {
    const e: Record<string, string> = {};
    if (!agentName.trim()) e.agentName = 'Nama asisten wajib diisi';
    if (instructionLimitError(prompt)) e.prompt = instructionLimitError(prompt);
    else if (!prompt.trim()) e.prompt = 'Buat instruksi otomatis atau isi arahan asisten terlebih dahulu.';
    setSettingsErrors(e);
    if (Object.keys(e).length > 0) return false;
    try {
      await saveAgentMut.mutateAsync(currentSettings);
      setPersonaDrafts(all => {
        if (all[agentId] !== personaDraft) return all;
        const remaining = { ...all };
        delete remaining[agentId];
        return remaining;
      });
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
    if (val && status !== 'connected') {
      swalToast(canConnect ? 'Hubungkan WhatsApp sebelum mengaktifkan AI.' : 'Minta admin menghubungkan WhatsApp terlebih dahulu.', 'info');
      return;
    }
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

    try {
      await saveAgentMut.mutateAsync({ ai_enabled: val });
      swalToast(val ? 'Balasan AI diaktifkan' : 'Balasan AI dimatikan', 'success');
    } catch (error) {

      const data = (error as { response?: { data?: { error?: string; readiness?: AIReadiness } } }).response?.data;
      swalToast(data?.error || 'Gagal mengubah status AI', 'error');
      if (data?.readiness) { setTab('agent-ai'); setAgentAIView('persona'); }
    }
  };

  const saveOnboardingProgress = async (step: number) => {
    if (!agentId) return;
    await saveAgentMut.mutateAsync({ onboarding_step: step });
  };

  const activateAIFromWizard = async (): Promise<boolean> => {
    try {
      if (!agentId || hasUnsavedSettings || status !== 'connected' || agentsQuery.isError) return false;
      await saveAgentMut.mutateAsync({ ai_enabled: true, onboarding_step: 5, onboarding_completed: true });
      return true;
    } catch (error) {
      const data = (error as { response?: { data?: { error?: string } } }).response?.data;
      swalToast(data?.error || 'AI belum bisa diaktifkan. Periksa lagi uji chat-nya.', 'error');
      return false;
    }
  };

  const toggleAutoRead = async (val: boolean) => {

    try {
      await saveAgentMut.mutateAsync({ auto_read: val });
      swalToast(val ? 'Pesan akan ditandai dibaca otomatis' : 'Tanda dibaca diatur manual', 'success');
    } catch {

      swalToast('Gagal mengubah pengaturan tanda dibaca', 'error');
    }
  };

  const openAddAgent = () => setNumberEditor('add');

  const deleteAgent = async () => {
    if (agents.length <= 1) { await swalAlert('Minimal harus ada 1 nomor.', 'warning'); return; }
    if (!await swalConfirm('Hapus nomor ini?', 'Knowledge, percakapan aktif, dan arsip semua akun WhatsApp di nomor CS ini akan dihapus.')) return;
    await deleteAgentMut.mutateAsync(agentId);
    setAgentId(0);
  };

  const editKnowledge = (item: KnowledgeItem) => {
    setEditingKnowledge(item);
    setEditingKnowledgeDraft({ question: item.question, answer: item.answer, tags: item.tags || '', active: false, priority: item.priority || 0 });
    setEditingImage(null);
    setEditingImagePreview(item.image_url || '');
    setRemoveEditingImage(false);
  };

  const openKnowledgeReview = (items?: KnowledgeItem[]) => {
    const { filter, notice } = importReview(items);
    setKnowledgeSourcesOpen(false);
    setKnowledgeReviewTarget(previous => ({ agentId, filter, revision: previous.revision + 1 }));
    if (items?.length) swalToast(notice, 'success');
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
      openKnowledgeReview(result.data ? [result.data] : undefined);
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
      openKnowledgeReview(res.data);
    } catch (error) {
      const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Informasi belum bisa diubah menjadi FAQ';
      swalToast(message, 'error');
    }
  };

  useEffect(() => {
    const sessionChanged = (e: StorageEvent) => {
      if (e.storageArea === localStorage && (e.key === null || e.key === 'token')) {
        clearInboxSession();
        closeDesktopAlerts();
        window.location.reload();
      }
    };
    window.addEventListener('storage', sessionChanged);
    return () => window.removeEventListener('storage', sessionChanged);
  }, []);
  const logout = () => { clearInboxSession(); localStorage.clear(); window.location.href = '/login'; };
  const sl = whatsappStatusLabel(status);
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
  const notificationAgents = agents.filter(agent => agent.id === agentId || statusMap[agent.id] === 'connected');
  const setupIssues = aiSetupIssues(currentAgent);
  const guideOpen = tab === 'agent-ai' && agentAIView === 'guide' && !isCS && !!currentAgent;
  const openGuide = () => { setAgentAIView('guide'); contentRef.current?.scrollTo({ top: 0 }); };
  const setupPending = !isCS && tab === 'dashboard' && agentsQuery.isSuccess
    && !currentAgent?.onboarding_completed && !currentAgent?.ai_enabled;
  const showSetupWizard = setupPending && !setupSkipped;
  const retryDashboard = () => {
    void Promise.allSettled([
      agentsQuery.refetch(), statusesQuery.refetch(), unreadQuery.refetch(),
      ...(agentId ? [statusQuery.refetch(), handoffsQuery.refetch()] : []),
      ...(agentId && canManageAI ? [knowledgeQueryResult.refetch()] : []),
    ]);
  };

  const openDashboardInbox = (sender = '', filter?: 'unread') => {
    setSeed({ kind: 'inbox', value: sender, filter, n: Date.now(), scope: accountScope });
    setTab('inbox');
  };

  const navigate = (destination: string) => {
    if (seed?.kind === 'contacts' || seed?.filter === 'unread') setSeed(null);
    if (destination === 'agent-ai' && canManageAI) return openAgentAI('persona');
    if ((destination === 'knowledge' || destination === 'ai-services') && canManageAI) return openAgentAI(destination);
    if (destination === 'numbers' && !isCS) return setManageOpen(true);
    if (!isCS && ['greeting', 'hours', 'number-settings'].includes(destination)) {
      setSettingsPage(destination as SettingsPage);
      setTab('settings');
      return;
    }
    if (visibleNavGroups.some(group => group.items.some(item => item.id === destination))) setTab(destination);
  };
  const accountName = user.name || user.username || 'Akun';
  const inboxMode = tab === 'inbox' && !missingAgent;
  const compactAssistant = agentAIView !== 'persona';
  const automaticReplies = <Switch checked={aiEnabled} onChange={e => toggleAI(e.target.checked)} color="success"
    disabled={!currentAgent || saveAgentMut.isPending} slotProps={{ input: { 'aria-label': 'Balasan otomatis' } }} />;
  return (
    <Box className={inboxMode ? undefined : 'chatloop-admin'} sx={{
      display: 'flex', flexDirection: 'column', minHeight: inboxMode ? 0 : '100dvh', height: inboxMode ? '100dvh' : 'auto',
      bgcolor: 'background.default', overflow: inboxMode ? 'hidden' : 'visible',
      [SIDEBAR_DESKTOP_MEDIA]: { height: '100dvh', overflow: 'hidden' },
    }}>
      <a href="#main-content" className="skip-link">Langsung ke konten</a>
      {inboxBanner && <Snackbar key={inboxBanner.id} open autoHideDuration={6500}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }} onClose={() => setInboxBanner(null)}>
        <Paper role="status" elevation={5} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1, pl: 2, py: 1,
          bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 4 }}>
          <ChatIcon color="primary" fontSize="small" />
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{inboxBanner.title}</Typography>
            <Typography variant="caption" color="text.secondary">Nomor {inboxBanner.number}</Typography>
          </Box>
          <Button size="small" onClick={() => { setInboxBanner(null); inboxBanner.open(); }}>Buka chat</Button>
          <IconButton size="small" aria-label="Tutup notifikasi" onClick={() => setInboxBanner(null)}><CloseRounded fontSize="small" /></IconButton>
        </Paper>
      </Snackbar>}
      {notificationAgents.map(device => (
        <InboxRealtimeSubscription
          key={notificationScope(operatorKey, device)}
          scope={notificationScope(operatorKey, device)}
          agentId={device.id}
          activeSender={device.id === agentId ? activeInboxSender : ''}
          onIncoming={handleIncomingMessage}
          onEvent={handleInboxRealtimeEvent}
          refreshData={device.id === agentId}
        />
      ))}
      {reminderCenter && <FollowUpReminderCenter userKey={operatorKey} onClose={() => setReminderCenter(false)} onOpen={openReminder} />}
      {reminderDetail && <FollowUpTaskDialog agentId={reminderDetail.agent_id} taskId={reminderDetail.id} onClose={() => setReminderDetail(null)} onSaved={message => { setReminderDetail(null); swalToast(message); void reminderQuery.refetch(); }} onOpenChat={number => { setAgentId(reminderDetail.agent_id); setReminderDetail(null); setSeed({ kind: 'inbox', value: number, n: Date.now() }); setTab('inbox'); }} />}
      {!inboxMode && <DashboardHeader
        groups={visibleNavGroups} collapsed={sidebarCollapsed} mobileOpen={mobileOpen} userName={accountName}
        onToggleSidebar={() => window.matchMedia(SIDEBAR_DESKTOP_QUERY).matches ? toggleSidebar() : setMobileOpen(true)}
        onNavigate={navigate} onProfileMenu={setProfileAnchor} profileOpen={!!profileAnchor} onQuickSettings={() => setQuickSettings(true)}>
        {agents.length > 0 && !['team', 'ai-model'].includes(tab) && (tab !== 'cs-workspace' || agents.length > 1) &&
          <AgentSwitcher agents={agents} agentId={agentId} statuses={statusMap} unread={unreadByAgent}
            onChange={setAgentId} onManage={!isCS ? () => setManageOpen(true) : undefined} />}
      </DashboardHeader>}
      <QuickSettings open={quickSettings} onClose={() => setQuickSettings(false)} onNavigate={navigate}
        isCS={isCS} canManageAI={canManageAI} name={currentAgent?.name}
        busy={saveAgentMut.isPending || !currentAgent || agentsQuery.isError}
        ai={aiEnabled} autoRead={autoRead} sound={notificationSoundEnabled}
        onToggleAI={enabled => { setQuickSettings(false); void toggleAI(enabled); }}
        onAutoRead={enabled => void toggleAutoRead(enabled)} onSound={() => void toggleNotificationSound()} />
      <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1, minHeight: 0,
        [SIDEBAR_DESKTOP_MEDIA]: { flexDirection: 'row', overflow: 'hidden' } }}>
      <DashboardSidebar
        collapsed={sidebarCollapsed} mobileOpen={mobileOpen} onMobileChange={setMobileOpen} inboxLayout={inboxMode}
        groups={visibleNavGroups} activeTab={tab}
        isCS={isCS} unreadCount={totalUnread} handoffCount={handoffs.length} reminderCount={reminderQuery.isError ? undefined : reminderQuery.data?.due_count}
        soundEnabled={notificationSoundEnabled} addingAgent={createAgentMut.isPending}
        onNavigate={navigate} onProfile={() => setProfileView('profile')}
        onAddAgent={openAddAgent} onManageAgents={() => setManageOpen(true)}
        onToggleSound={() => void toggleNotificationSound()} onLogout={logout}
      />
      <Box component="main" id="main-content" tabIndex={-1}
        sx={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', width: '100%',
          [SIDEBAR_DESKTOP_MEDIA]: { height: '100%', overflow: 'hidden', pr: inboxMode ? 0 : 2, pb: inboxMode ? 0 : 1.5 } }}>
        <Box ref={contentRef} data-dashboard-content sx={{
          flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', bgcolor: 'background.paper',
          borderRadius: inboxMode ? 0 : '20px', overflowY: inboxMode ? 'hidden' : 'visible',
          [SIDEBAR_DESKTOP_MEDIA]: { overflowY: inboxMode ? 'hidden' : 'auto', scrollbarWidth: 'thin', overscrollBehavior: 'contain' },
        }}>
        <Box sx={{ p: inboxMode ? 0 : { xs: 2, sm: 3, xl: 4 }, maxWidth: inboxMode ? 'none' : 1440, mx: 'auto', width: '100%',
          flex: 1, minHeight: inboxMode ? 0 : 'auto', display: inboxMode ? 'flex' : 'block', flexDirection: 'column' }}>
        {missingAgent ? (
          agentsQuery.isPending ? <Box sx={{ p: 5, textAlign: 'center' }}><CircularProgress aria-label="Memuat nomor" /></Box>
            : agentsQuery.isError ? <Alert severity="error" action={<Button color="inherit" onClick={retryDashboard}>Coba lagi</Button>}>Daftar nomor belum dapat dimuat.</Alert>
            : <>
              <PageHeader title={NAV_ITEMS.find(item => item.id === tab)?.label || 'WhatsApp'} />
              <EmptyState illustration="phone" title="Tambahkan nomor WhatsApp"
                description="Buat nomor CS terlebih dahulu untuk menggunakan halaman ini." actionLabel="Tambah nomor" onAction={openAddAgent} />
            </>
        ) : <>
        {tab === 'dashboard' && !showSetupWizard && <PageHeader dense compactMobile title="Dashboard"
          action={setupPending || agents.length > 0 ? <>
            {setupPending && <Button size="small" onClick={() => setSetupSkipped(false)}>Lanjutkan setup</Button>}
            {agents.length > 0 && <Button variant="contained" startIcon={<InboxIcon />} onClick={() => openDashboardInbox()}>Buka Inbox</Button>}
          </> : undefined} />}
        {tab === 'cs-workspace' && isCS && <CSWorkspace
          name={user.name || user.username || 'CS'} agent={currentAgent}
          loading={agentsQuery.isPending} error={agentsQuery.isError}
          status={status} statusLoading={statusQuery.isPending} statusError={statusQuery.isError}
          canConnect={canConnect} canManageAI={canManageAI}
          knowledgeCount={activeKnowledge.length} knowledgeLoading={knowledgeQueryResult.isLoading} knowledgeError={knowledgeQueryResult.isError}
          unread={unreadByAgent.get(agentId) || 0} handoffs={handoffs.length}
          connecting={connectMut.isPending} disconnecting={disconnectMut.isPending}
          onRetry={retryDashboard} onConnect={openConnection}
          onDisconnect={disconnectWA} onInbox={() => setTab('inbox')} onHandoffs={() => setTab('handoff')}
          onPersona={() => openAgentAI('persona')} onKnowledge={() => openAgentAI('knowledge')} onTest={() => setTab('coba-chat')}
        />}
        {tab === 'cs-workspace' && <FollowUpReminderCard query={reminderQuery} onOpen={openReminder} />}
        {(showSetupWizard || guideOpen) && (
          <SetupWizard key={agentId}
            agent={currentAgent}
            agentId={agentId}
            agentsLoaded={agentsQuery.isSuccess}
            connectionStatus={status}
            waNumber={waNumber}
            knowledge={knowledge} loadingKnowledge={knowledgeQueryResult.isLoading} knowledgeError={knowledgeQueryResult.isError}
            preparation={crawlData?.job?.status} onRetryKnowledge={() => void refetchKnowledge()} onEditKnowledge={editKnowledge}
            onAgentCreated={id => setAgentId(id)}
            onConnect={openConnection}
            onSaveProgress={saveOnboardingProgress}
            reopened={guideOpen} unsavedProfile={hasUnsavedSettings} onProfile={() => openAgentAI('persona')}
            onActivate={activateAIFromWizard}
            onDone={() => guideOpen ? openAgentAI('persona') : setSetupSkipped(false)}
            onSkip={() => guideOpen ? openAgentAI('persona') : setSetupSkipped(true)}
          />
        )}
        {tab === 'dashboard' && !showSetupWizard && (
          <DashboardOverview key={accountScope}
            showDeviceHealth={!isCS}
            agent={currentAgent}
            reminders={<FollowUpReminderCard compact query={reminderQuery} onOpen={openReminder} />}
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
            onAdContacts={key => {
              setSeed({ kind: 'contacts', value: key, n: Date.now(), scope: accountScope });
              setTab('kontak');
            }}
            onInbox={openDashboardInbox}
            onUnread={() => openDashboardInbox('', 'unread')}
            onHandoffs={() => setTab('handoff')}
            onKnowledge={() => openAgentAI('knowledge')}
            onAssistant={() => openAgentAI('persona')}
            onManage={() => setManageOpen(true)}
            onNavigate={navigate}
            onConnect={openConnection}
            onDisconnect={disconnectWA}
            onToggleAI={enabled => { void toggleAI(enabled); }}
            onToggleAutoRead={enabled => { void toggleAutoRead(enabled); }}
          />
        )}

        {tab === 'agent-ai' && canManageAI && !guideOpen && (
          <Box>
            <PageHeader title="Asisten AI" dense={compactAssistant}
              subtitle={!compactAssistant && 'Atur cara AI menjawab, lalu uji percakapan.'}
              action={<>
                {compactAssistant && <Stack component="label" direction="row" sx={{ alignItems: 'center', gap: .5, mr: 'auto', cursor: 'pointer' }}>
                  <Typography variant="body2" sx={{ '@media (max-width: 359px)': { fontSize: 12 } }}>Balasan otomatis</Typography>{automaticReplies}
                </Stack>}
                <Button variant={compactAssistant ? 'outlined' : 'contained'} startIcon={<ChatIcon />} disabled={!currentAgent || saveAgentMut.isPending}
                  sx={compactAssistant ? { px: { xs: 1.5, sm: 2.5 }, '@media (max-width: 375px)': { '& .MuiButton-startIcon': { display: 'none' }, fontSize: 13, px: 1.25 } } : undefined}
                  onClick={async () => { if (!hasUnsavedSettings || await saveAgent()) setTab('coba-chat'); }}>{hasUnsavedSettings ? 'Simpan & uji' : 'Uji percakapan'}</Button>
              </>} />
            {!compactAssistant && <Paper variant="outlined" sx={{ px: { xs: 2, sm: 2.5 }, py: 1.5, mb: 2 }}>
              <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2">Balasan otomatis</Typography>
                  <Typography variant="body2" color="text.secondary">{aiEnabled ? 'Aktif untuk ' + (currentAgent?.name || 'nomor ini') : 'Nonaktif · Uji percakapan sebelum mengaktifkan.'}</Typography>
                </Box>
                {automaticReplies}
              </Stack>
            </Paper>}
            <Tabs value={agentAIView} onChange={(_, value: AgentAIView) => setAgentAIView(value)} aria-label="Bagian Asisten AI" sx={{ mb: 2.5, borderBottom: '1px solid', borderColor: 'divider',
              '& .MuiTab-root': { minWidth: 0, px: { xs: 1, sm: 2 }, '@media (max-width: 375px)': { fontSize: 13, px: .75 } },
            }}>
              <Tab value="persona" label="Profil asisten" />
              <Tab value="knowledge" label="Pengetahuan" />
              <Tab value="ai-services" label="Layanan" />
            </Tabs>
          </Box>
        )}

        {tab === 'agent-ai' && canManageAI && agentAIView === 'persona' && (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.65fr) minmax(280px, 1fr)' }, gap: 2.5, alignItems: 'start' }}>
            <AssistantPersonaPanel key={agentId} name={agentName} tone={tone} responseLength={responseLength} prompt={prompt}
              defaultPrompt={defaultInstructions.data?.system_prompt} preparing={defaultInstructions.isFetching}
              preparationError={defaultInstructions.isError} onRetry={() => { void defaultInstructions.refetch(); }} promptError={settingsErrors.prompt}
              nameError={settingsErrors.agentName} loading={!currentAgent} saving={saveAgentMut.isPending} dirty={hasUnsavedSettings}
              onName={value => { changePersona({ name: value }); if (settingsErrors.agentName) setSettingsErrors(previous => ({ ...previous, agentName: '' })); }}
              onTone={tone => changePersona({ tone })} onResponseLength={response_length => changePersona({ response_length })} onPrompt={value => { changePersona({ system_prompt: value }); setSettingsErrors(previous => ({ ...previous, prompt: '' })); }} onSave={saveAgent} />
            <Stack spacing={2.5}>
              <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
                <Stack direction="row" sx={{ mb: 1.5, alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Sumber jawaban</Typography>
                  {!isCS && <Button size="small" variant="outlined" disabled={!currentAgent || saveAgentMut.isPending} onClick={openGuide}>Buka panduan</Button>}
                </Stack>
                <Stack spacing={2} divider={<Divider />}>
                  <Box><Typography variant="body2">FAQ, kebijakan, dan panduan</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5 }}>Atur kebijakan yang berlaku untuk bisnis Anda.</Typography>
                    <Button size="small" onClick={() => setAgentAIView('knowledge')} sx={{ mt: .5 }}>Kelola pengetahuan</Button></Box>
                  {!isCS && <Box><Typography variant="body2">Produk dan harga</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5 }}>Simpan harga dan detail tiap produk di katalog.</Typography>
                    <Button size="small" onClick={() => setTab('produk')} sx={{ mt: .5 }}>Kelola produk</Button></Box>}
                </Stack>
              </Paper>
              <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
                <AIReadinessPanel agentId={agentId} dirty={hasUnsavedSettings}
                  onProfile={() => document.getElementById('assistant-name')?.focus()}
                  onSource={isCS ? undefined : openGuide} onKnowledge={() => setAgentAIView('knowledge')}
                  onTest={async () => { if (!hasUnsavedSettings || await saveAgent()) setTab('coba-chat'); }}
                  onModel={isCS ? undefined : () => setTab('ai-model')} />
              </Paper>
            </Stack>
          </Box>
        )}

        {tab === 'agent-ai' && canManageAI && agentAIView === 'ai-services' && (
          <AIServicePanel key={agentId} agentId={agentId} aiEnabled={aiEnabled} />
        )}

        {tab === 'agent-ai' && canManageAI && agentAIView === 'knowledge' && (
          <Box>
            <KnowledgeCenter key={`${agentId}-${knowledgeReviewTarget.agentId === agentId ? knowledgeReviewTarget.revision : 0}`} initialFilter={knowledgeReviewTarget.agentId === agentId ? knowledgeReviewTarget.filter : 'published'} agentId={agentId} preparationState={crawlData?.job?.status} items={knowledge} loading={knowledgeQueryResult.isLoading} error={knowledgeQueryResult.isError}
              onAdd={() => setKnowledgeSourcesOpen(true)}
              onWebsite={() => { setKnowledgeSource('web'); setKnowledgeSourcesOpen(true); }} onEdit={editKnowledge} />
            <Dialog open={knowledgeSourcesOpen} onClose={() => setKnowledgeSourcesOpen(false)} maxWidth="md" fullWidth sx={{ '& .MuiDialog-paper': { m: { xs: 1, sm: 4 }, width: { xs: 'calc(100% - 16px)', sm: 'calc(100% - 64px)' }, maxHeight: { xs: 'calc(100% - 16px)', sm: 'calc(100% - 64px)' } } }}>
              <DialogTitle>Tambah bahan</DialogTitle><DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
            <Box sx={{ mb: 3 }}>
              <KnowledgeSources options={['manual', 'pdf', 'web'] as const} value={knowledgeSource}
                onChange={setKnowledgeSource} disabled={addKnowledgeMut.isPending || generateKnowledgeMut.isPending} />
            </Box>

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

        {!isCS && currentAgent && <NumberSettings
          active={tab === 'settings'} page={settingsPage} onPageChange={setSettingsPage}
          agent={currentAgent} onNavigate={navigate}
          onDelete={() => void deleteAgent()} deleting={deleteAgentMut.isPending}
          onSave={async values => { await saveAgentMut.mutateAsync(values); }}
          saving={saveAgentMut.isPending} />}
        {tab === 'handoff' && (
          <Box>
            <PageHeader
              title={<>Butuh CS ({handoffs.length})</>}
              subtitle="Percakapan yang membutuhkan bantuan CS. Pelanggan sudah diberi tahu tentang pengalihan dan AI dijeda."
            />
            {handoffsQuery.isPending ? <CircularProgress aria-label="Memuat antrean" />
              : handoffsQuery.isError ? <Alert severity="error" action={<Button onClick={() => void handoffsQuery.refetch()}>Coba lagi</Button>}>Antrean belum dapat dimuat.</Alert>
              : handoffs.length === 0 ? (
              <EmptyState illustration="done" title="Semua percakapan sudah ditangani"
                description="Percakapan yang membutuhkan bantuan CS akan muncul di sini." actionLabel="Buka Inbox" onAction={() => setTab('inbox')} />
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
            {canManageAI && currentAgent && <HandoffSettingsPanel key={`handoff-settings-${currentAgent.id}`} agent={currentAgent} />}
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
              key={operatorKey + '/' + accountScope}
              agentId={agentId}
              agentName={currentAgent?.name || `CS ${agentId}`}
              agentSwitcher={agents.length > 0 ? <AgentSwitcher compact agents={agents} agentId={agentId} statuses={statusMap}
                unread={unreadByAgent} onChange={setAgentId} /> : undefined}
              aiEnabled={aiEnabled}
              canManageInbox={!isCS}
              preferenceScope={JSON.stringify([operatorKey, accountScope])}
              onOpenMenu={() => setMobileOpen(true)}
              onActiveSenderChange={setActiveInboxSender}
              typing={typing}
              revokedMessageIDs={revokedMessageIDs.revoked}
              hiddenMessageIDs={revokedMessageIDs.hidden}
              seed={seed?.kind === 'inbox' && (!seed.scope || seed.scope === accountScope) ? seed : inboxLink?.agentId === agentId && agents.some(agent => agent.id === inboxLink.agentId) ? inboxLink : null}
            />}
          </Box>
        )}
        {tab === 'coba-chat' && canManageAI && <TestChatPanel key={agentId} agentId={agentId} showProducts={!isCS} agent={currentAgent} knowledge={activeKnowledge} hasUnsavedSettings={hasUnsavedSettings} onSettings={() => { setTab('agent-ai'); setAgentAIView('persona'); }} onKnowledge={() => { setTab('agent-ai'); setAgentAIView('knowledge'); }} />}
        {tab === 'grup' && <GroupGuardPanel key={accountScope} agentId={agentId} />}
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
        {tab === 'follow-up' && <FollowUpPanel key={accountScope} agentId={agentId} canManageSequences={!isCS} canManageNotifications={canManageAI} onOpenChat={(number) => { setSeed({ kind: 'inbox', value: number, n: Date.now() }); setTab('inbox'); }} />}
        {tab === 'produk' && <ProductPanel key={agentId} agentId={agentId} />}
        {tab === 'alur' && <FlowPanel agentId={agentId} agentName={currentAgent?.name} />}
        {tab === 'api' && <ApiPanel key={accountScope} agentId={agentId} onOpenDashboard={() => setTab('dashboard')} />}
        {tab === 'widget' && <WidgetPanel agentId={agentId} />}
        {tab === 'status' && <StatusPanel key={agentId} agentId={agentId} connected={status === 'connected'} />}
        {tab === 'team' && !isCS && <TeamPanel />}
        {tab === 'kontak' && (
          <ContactsPanel
            key={`${accountScope}:${seed?.kind === 'contacts' ? seed.n : 0}`}
            agentId={agentId}
            initialAdSource={seed?.kind === 'contacts' && seed.scope === accountScope ? seed.value : ''}
            canBroadcast={!isCS}
            canBulkDelete={!isCS}
            onBroadcast={(recipients) => { setSeed({ kind: 'broadcast', value: recipients, n: Date.now() }); setTab('broadcast'); }}
            onScheduleBroadcast={(recipients) => { setSeed({ kind: 'schedule', value: recipients, n: Date.now() }); setTab('kalender'); }}
            onOpenChat={(number) => { setSeed({ kind: 'inbox', value: number, n: Date.now() }); setTab('inbox'); }} />
        )}
        </>}
        </Box>
        {!inboxMode && <AppFooter />}
        </Box>
      </Box>
      </Box>

      <WhatsAppLinkDialog key={agentId} open={qrModalOpen && canConnect}
        agentName={currentAgent?.name || 'Nomor WhatsApp'} method={connectMethod} status={status}
        qr={qr} expiresAt={statusQuery.dataUpdatedAt + qrTtl * 1000}
        code={pairCode} name={waName} number={waNumber}
        error={qrError || pairError} requesting={connectMut.isPending || pairMut.isPending}
        onMethod={next => { setConnectMethod(next); setQrError(''); }}
        onClose={() => setQrModalOpen(false)} onRefresh={connect} onPair={connectPairing}
      />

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



      <AccountMenu user={user} anchor={profileAnchor} onClose={() => setProfileAnchor(null)}
        onEdit={view => { setProfileAnchor(null); setProfileView(view); }} onLogout={logout} />
      {profileView && <ProfileDialog user={user} view={profileView} onDismiss={() => setProfileView(null)} />}

      {!isCS && manageOpen && <ManageNumbersDialog agents={agents} agentId={agentId} statuses={statusMap}
        loading={agentsQuery.isPending} error={agentsQuery.isError} onRetry={() => void agentsQuery.refetch()}
        onSelect={id => { setAgentId(id); setManageOpen(false); }}
        onRename={setNumberEditor} onAdd={openAddAgent} onClose={() => setManageOpen(false)}
        deleting={deleteAgentMut.isPending} onDelete={async id => {
          await deleteAgentMut.mutateAsync(id);
          if (id === agentId) setAgentId(0);
        }} />}
      {!isCS && numberEditor && <NumberNameDialog agent={numberEditor === 'add' ? undefined : numberEditor}
        busy={createAgentMut.isPending || renameAgentMut.isPending} onDismiss={() => setNumberEditor(null)}
        onSave={async name => {
          if (numberEditor === 'add') {
            const result = await createAgentMut.mutateAsync({ name, tone: 'ramah' });
            setAgentId(result.data.id);
            setManageOpen(false);
          } else {
            await renameAgentMut.mutateAsync({ id: numberEditor.id, name });
            swalToast('Nama asisten berhasil diganti.', 'success');
          }
        }} />}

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
