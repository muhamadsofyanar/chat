// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { DateButton, DateFilter } from './inbox/InboxCalendar';
import { PendingReplyError, InboxAttempts, InboxDrafts, type RetryPayload } from '../services/inboxRecovery';
import DeliveryNotice from './inbox/DeliveryNotice';
import MediaGallery from './inbox/MediaGallery';
import { canDownload, mediaURL, participantPhoneFor, profilePictureURL } from './inbox/mediaDownload';
import { isVoiceNote } from './inbox/audioWaveform';
import CollectionsOutlinedIcon from '@mui/icons-material/CollectionsOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ContactText from './inbox/ContactText';
import ChatSearchPanel from './inbox/ChatSearchPanel';
import NotificationsNoneRounded from '@mui/icons-material/NotificationsNoneRounded';
import DesktopNotifications from './inbox/DesktopNotifications';
import { InboxSearchResults, InboxSearchTabs, type InboxSearchKind } from './inbox/InboxSearch';
import { avatarColor, contactInitial, displayNumber } from './inbox/contactDirectory';
import { useInboxOnline } from './inbox/useInboxOnline';
import { ChatListLoading, ChatRefresh, SyncProgress } from './inbox/ChatListLoading';
import { usePreviewEscape } from './inbox/usePreviewEscape';
import StickerIcon from '@mui/icons-material/StickyNote2Outlined';
import NewChatDialog from './inbox/NewChatDialog';
import { useInboxMarks } from './inbox/useInboxMarks';
import TapIcon from '@mui/icons-material/TouchAppOutlined';
import { useQueryClient } from '@tanstack/react-query';
import PollIcon from '@mui/icons-material/PollOutlined';
import LocationIcon from '@mui/icons-material/LocationOnOutlined';
import { usePinnedMessages } from '../pinnedMessages';
import { ExtraMessageDialog, ChangeMessageDialog, RelayDialog } from './inbox/InboxActions';
import InboxPollBubble from './inbox/InboxPollBubble';
import MessageSelectionBar from './inbox/MessageSelectionBar';
import CheckBoxOutlinedIcon from '@mui/icons-material/CheckBoxOutlined';
import Checkbox from '@mui/material/Checkbox';
import { MessageTools, canForward, type MessageChange, type ForwardText, type SelectedMessage } from './inbox/messageTools';
import ForwardTextDialog from './inbox/ForwardTextDialog';
import { starKey, whatsappStars } from './inbox/chatSearch';
import StarIcon from '@mui/icons-material/Star';
import chatPattern from './inbox/chatPattern.svg';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import AddCommentOutlinedIcon from '@mui/icons-material/AddCommentOutlined';
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import ChannelIcon from '@mui/icons-material/CampaignOutlined';
import ExitGroupIcon from '@mui/icons-material/ExitToAppRounded';
import PersonOutlineIcon from '@mui/icons-material/PersonOutlineRounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import FavoriteIcon from '@mui/icons-material/Favorite';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import SubjectRoundedIcon from '@mui/icons-material/SubjectRounded';
import InboxWelcome from './inbox/InboxWelcome';
import KeyboardDoubleArrowDownIcon from '@mui/icons-material/KeyboardDoubleArrowDown';
import { SIDEBAR_DESKTOP_MEDIA } from './dashboardLayout';
import WorkspaceIllustration from "./common/WorkspaceIllustration";
import { normalizePhone } from '../services/phone';
import type { InboxTyping } from '../services/inboxTyping';
import { subscribeInboxEvents } from '../services/inboxStream';
import FilterListOutlinedIcon from '@mui/icons-material/FilterListOutlined';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
 lazy, Suspense, memo, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type ClipboardEvent as ReactClipboardEvent, type ReactNode, type RefObject,
} from 'react';
import {
  Box, Typography, TextField, IconButton, Stack, Chip, Button, CircularProgress,
  Avatar, Badge, Dialog, DialogTitle, DialogContent, DialogActions, Alert, Collapse,
  Tooltip, InputAdornment, useMediaQuery, Popover, Menu, MenuList, MenuItem, ListItemIcon,
} from '@mui/material';
import { useTheme, alpha, styled } from '@mui/material/styles';
import SendIcon from '@mui/icons-material/Send';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import MusicNoteIcon from '@mui/icons-material/MusicNote';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import ReplyAllRoundedIcon from '@mui/icons-material/ReplyAllRounded';
import DocumentCard from './inbox/DocumentCard';
import CloseIcon from '@mui/icons-material/Close';
import DeleteIcon from '@mui/icons-material/Delete';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlined';
import CallMessage from './inbox/CallMessage';
import { AdMessageSource, AdSourceDetails } from './common/AdSource';
import { adPlatform } from '../services/adSource';
import { followUpError } from '../followUpTasks';
import ConversationBriefBar from './inbox/ConversationBriefBar';
import ConversationWorkFilter from './inbox/ConversationWorkFilter';
import PinnedMessagesBar from './inbox/PinnedMessagesBar';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import { matchesWorkFilter, useConversationWork, useConversationWorkActions, type WorkFilter } from '../conversationWork';
import MessageActions from './inbox/MessageActions';
import MicRoundedIcon from '@mui/icons-material/MicRounded';
import ReactionBadge from './inbox/ReactionBadge';
import MediaDownloadButton from './inbox/MediaDownloadButton';
import BlockIcon from '@mui/icons-material/BlockRounded';
import PersonAddIcon from '@mui/icons-material/PersonAddAltOutlined';
import InboxAudio from './inbox/InboxAudio';
import { BlockedNotice, InboxPeerDialog, UnknownNumber } from './inbox/InboxContactPrivacy';
import TimerOutlined from '@mui/icons-material/TimerOutlined';
import ScheduleRounded from '@mui/icons-material/ScheduleRounded';
import GroupsOutlined from '@mui/icons-material/GroupsOutlined';
import CustomerInfo from './inbox/CustomerInfo';
import { useInboxInfo, presenceLabel, type Customer } from './inbox/useInboxTools';
import { useInboxPeer, type PeerAction } from './inbox/useInboxPeer';
import InboxPrivacySettings from './inbox/InboxPrivacySettings';
import InboxContactDialog, { type ContactCard } from './inbox/InboxContactDialog';
import ContactPageOutlinedIcon from '@mui/icons-material/ContactPageOutlined';
import { useInboxPrivacy } from './inbox/useInboxPrivacy';
import { LinkPreviewCard, DraftPreview } from './inbox/LinkPreviewCard';
import { useDraftLink } from './inbox/useDraftLink';
import ReadIcon from '@mui/icons-material/MarkEmailReadOutlined';
import UnreadIcon from '@mui/icons-material/MarkEmailUnreadOutlined';
import LinkifiedText from './inbox/WhatsAppText';
import { firstInboxLink, deliveryPresentation, isOutgoingHistoryMessage, messageActions } from './inbox/messagePresentation';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import RefreshIcon from '@mui/icons-material/Refresh';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import SearchIcon from '@mui/icons-material/Search';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import InsertEmoticonIcon from '@mui/icons-material/InsertEmoticon';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import SyncIcon from '@mui/icons-material/Sync';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import DoneIcon from '@mui/icons-material/Done';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import LabelOutlinedIcon from '@mui/icons-material/LabelOutlined';
import ArchiveOutlinedIcon from '@mui/icons-material/ArchiveOutlined';
import UnarchiveOutlinedIcon from '@mui/icons-material/UnarchiveOutlined';
import WifiIcon from '@mui/icons-material/Wifi';
import WifiOffIcon from '@mui/icons-material/WifiOff';
import {
  useContacts, useConversation, useConversationBrief, useRefreshConversationBrief,
  useSendMessage, useSendMedia, inboxOwner, postAgentTyping, useRevokeMessage, useResumeBot, useClaimHandoff, useReanalyzeImage,
  useDeleteInboxConversation,
  useSendReaction,
  useHistorySyncStatus, useRequestHistorySync,
  useMarkConversationRead,
  useLoadOlderConversation,
  useLabels,
  useSetInboxArchived, useSetInboxPinned, useSetInboxRead, useSetInboxStars,
  useAgentStatus,
} from '../hooks';
import TemplatePicker from './TemplatePicker';
import { useInboxTemplates } from './inbox/useInboxTemplates';
import { AddInboxTemplate } from './inbox/InboxTemplates';
import { useGroupMentions } from './inbox/useGroupMentions';
import { displayMentions } from './inbox/groupMentions';
import type { GroupIntro, GroupShortcut } from './inbox/groupTools';
import GroupDetailsPanel from './inbox/GroupDetailsPanel';
import GroupIntroCard, { type GroupIntroProps } from './inbox/GroupIntroCard';
import { editMentionDraft, mentionPayload, type MentionDraft } from './inbox/groupMentions';
import { useTemplateShortcuts } from './inbox/useTemplateShortcuts';
import VoiceNoteRecorder from './VoiceNoteRecorder';
import MediaViewer from './inbox/MediaViewer';
import AttachmentPreview, { ViewOnceIcon, ViewOnceNotice, type ComposerAttachment } from './inbox/AttachmentPreview';
import { attachmentError, isAudioAttachment, AUDIO_FILE_ACCEPT } from '../services/audioAttachment';
import { swalConfirm, swalToast } from '../services/swal';
import {
  activateInboxDebugWindow,
  captureInboxDebugSnapshot,
  configureInboxDebugAgent,
  inboxDebugLog,
  sampleComposerInput,
  sampleInboxComponentCommit,
} from '../services/inboxDebug';
import type { ChatMsg, Contact, HistorySyncStatus } from '../types';

import PushPinIcon from '@mui/icons-material/PushPin';
import PersonIcon from '@mui/icons-material/Person';
import { inboxPalette, useInboxPalette, waLabelColor } from './inbox/palette';
import ChatLabelsDialog from './inbox/ChatLabelsDialog';
import { useDebouncedValue } from '../useDebouncedValue';

const StickerPicker = lazy(() => import('./inbox/StickerPicker'));
const InboxInteractiveDialog = lazy(() => import('./inbox/InboxInteractiveDialog'));
const InboxScheduleDialog = lazy(() => import('./inbox/InboxScheduleDialog'));
const GroupInviteDialog = lazy(() => import('./inbox/GroupInviteDialog'));
const WhatsAppAccount = lazy(() => import('./inbox/WhatsAppAccount'));
const WhatsAppChannels = lazy(() => import('./inbox/WhatsAppChannels'));
const CallHistory = lazy(() => import('./inbox/InboxActivity').then(m => ({ default: m.CallHistory })));
const LeaveGroup = lazy(() => import('./inbox/InboxActivity').then(m => ({ default: m.LeaveGroup })));
const MessageInfo = lazy(() => import('./inbox/InboxActivity').then(m => ({ default: m.MessageInfo })));
const GroupAdminDialog = lazy(() => import('./inbox/GroupAdminDialog'));
const CallRulesDialog = lazy(() => import('./inbox/InboxControls').then(m => ({ default: m.CallRulesDialog })));
const ExpiryDialog = lazy(() => import('./inbox/InboxControls').then(m => ({ default: m.ExpiryDialog })));
const ForgetDialog = lazy(() => import('./inbox/InboxControls').then(m => ({ default: m.ForgetDialog })));

function LoadingInboxTool() {
  return <Box sx={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', zIndex: 1300, bgcolor: 'rgba(0,0,0,.12)' }}>
    <CircularProgress aria-label="Membuka dialog" size={26} />
  </Box>;
}

const CHAT_EMOJIS = [
  '😀', '😃', '😄', '😁', '😊', '🙂', '😉', '😍',
  '🥰', '😘', '😎', '🤗', '🤔', '😅', '😂', '🤣',
  '🙏', '👍', '👎', '👏', '🙌', '🤝', '👌', '💪',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🤍', '✨',
  '🎉', '🔥', '✅', '❌', '⚠️', '📌', '📦', '🚚',
  '💬', '📞', '💳', '💰', '🧾', '⏰', '📍', '🏠',
];

type InboxFilter = 'all' | 'unread' | 'read' | 'handoff' | 'groups' | 'favorites';
type ContactSidePanel = 'details' | 'search' | 'media' | null;

const EMPTY_REVOKED_MESSAGE_IDS: string[] = [];
const MAX_COMPOSER_TEXT_LENGTH = 65_536;
const COMPOSER_TYPING_IDLE_MS = 2_800;
const COMPOSER_FILE_EXTENSIONS = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'zip',
]);
const COMPOSER_MEDIA_MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  m4v: 'video/x-m4v',
  '3gp': 'video/3gpp',
  webm: 'video/webm',
};

// Uncontrolled input keeps typing independent of the message list. Height is
// measured at most once per animation frame, capped at five lines.
const ComposerTextarea = styled('textarea')(({ theme }) => ({
  display: 'block',
  width: '100%',
  height: 42,
  minHeight: 42,
  maxHeight: 132,
  boxSizing: 'border-box',
  padding: '9px 4px',
  border: 0,
  outline: 0,
  resize: 'none',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  WebkitAppearance: 'none',
  WebkitTextFillColor: theme.palette.text.primary,
  background: 'transparent',
  color: theme.palette.text.primary,
  caretColor: inboxPalette(theme.palette.mode).greenDark,
  font: 'inherit',
  fontSize: 15,
  lineHeight: '22px',
  scrollbarWidth: 'thin',
  '&::placeholder': {
    color: theme.palette.text.secondary,
    opacity: 1,
  },
  '&:disabled': {
    color: theme.palette.text.secondary,
    cursor: 'not-allowed',
  },
}));

const FILE_ACCEPT = `image/*,video/*,${AUDIO_FILE_ACCEPT},.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip`;

function composerAttachmentKind(file: File): ComposerAttachment['kind'] {
  if (isAudioAttachment(file)) return 'audio';
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  return 'document';
}

function composerFileExtension(file: File): string {
  return file.name.split('.').pop()?.toLowerCase() || '';
}

function normalizeComposerFile(file: File): File {
  if (file.type && file.type !== 'application/octet-stream') return file;
  const inferredType = COMPOSER_MEDIA_MIME_BY_EXTENSION[composerFileExtension(file)];
  if (!inferredType) return file;
  return new File([file], file.name, {
    type: inferredType,
    lastModified: file.lastModified,
  });
}

function composerFileAllowed(file: File): boolean {
  if (file.type.startsWith('image/') || file.type.startsWith('video/') || isAudioAttachment(file)) return true;
  const extension = composerFileExtension(file);
  return COMPOSER_FILE_EXTENSIONS.has(extension) || Boolean(COMPOSER_MEDIA_MIME_BY_EXTENSION[extension]);
}

function composerSendErrorMessage(error: unknown, hasFile: boolean): string {
  if (error instanceof PendingReplyError) return error.message;
  const requestError = error as {
    code?: string;
    message?: string;
    response?: { status?: number; data?: { error?: string } };
  };
  const serverMessage = requestError.response?.data?.error;
  if (serverMessage) return serverMessage;
  if (
    requestError.code === 'ECONNABORTED'
    || requestError.code === 'ETIMEDOUT'
    || requestError.response?.status === 504
    || requestError.message?.toLowerCase().includes('timeout')
  ) {
    return 'Konfirmasi pengiriman belum diterima hingga batas waktu. Periksa percakapan sebelum mengirim ulang.';
  }
  return (hasFile ? 'Pengiriman media' : 'Pengiriman pesan') + ' belum dapat dipastikan. Periksa percakapan sebelum mengirim ulang.';
}

type ConversationHistoryWindow = {
  sender: string;
  messages: ChatMsg[];
  nextBeforeAt?: string | null;
  nextBeforeID?: number;
  hasMore: boolean;
};

function HistorySyncNotice({
  status, retry,
}: {
  status?: HistorySyncStatus;
  retry?: () => void;
}) {
  const WA = useInboxPalette();
  const [hiddenStatusKey, setHiddenStatusKey] = useState('');
  const syncing = status?.state === 'syncing';
  const failed = status?.state === 'failed';
  const stillStale = Boolean(status?.still_stale);
  const statusKey = [
    status?.state,
    status?.started_at,
    status?.finished_at,
    status?.message,
    status?.error,
    status?.imported,
    status?.still_stale,
  ].join('|');
  const hidden = Boolean(statusKey) && hiddenStatusKey === statusKey;

  // Keep failures and partial history visible until acknowledged or superseded.
  useEffect(() => {
    if (!status || syncing || failed || stillStale) return undefined;
    const t = window.setTimeout(() => setHiddenStatusKey(statusKey), 4_000);
    return () => window.clearTimeout(t);
  }, [failed, status, statusKey, stillStale, syncing]);

  if (!status || hidden) return null;
  if (status.state !== 'syncing' && status.state !== 'failed' && status.state !== 'completed') return null;

  if (syncing) return <SyncProgress status={status} />;
  let text: string;
  if (failed) {
    text = status.error || status.message || 'Sinkronisasi belum selesai. Periksa status koneksi, lalu coba kembali.';
  } else if (stillStale) {
    text = status.message || 'Riwayat lokal belum lengkap. Belum semua data percakapan tersedia dari WhatsApp.';
  } else if (status.imported > 0) {
    text = status.message || `${status.imported} pesan ditambahkan.`;
  } else {
    text = status.message || 'Tidak ada entri tambahan yang tersimpan. Kelengkapan riwayat belum dapat dipastikan.';
  }
  const warn = failed || stillStale;
  return (
    <Alert
      severity={failed ? 'error' : warn ? 'warning' : !status.imported ? 'info' : 'success'}
      onClose={() => setHiddenStatusKey(statusKey)}
      sx={{
        py: 0,
        px: 1.5,
        minHeight: 34,
        borderRadius: 0,
        alignItems: 'center',
        bgcolor: alpha(failed ? '#d32f2f' : warn ? '#ed6c02' : WA.green, 0.1),
        color: failed ? 'error.main' : warn ? 'warning.main' : WA.greenDark,
        borderBottom: `1px solid ${failed ? alpha('#d32f2f', 0.18) : warn ? alpha('#ed6c02', 0.22) : alpha(WA.green, 0.18)}`,
        '& .MuiAlert-icon': {
          p: 0,
          m: 0,
          mr: 1,
          opacity: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          alignSelf: 'center',
          lineHeight: 0,
        },
        '& .MuiAlert-message': {
          flexWrap: 'wrap', gap: .5,
          py: 0.7,
          fontSize: 12.5,
          lineHeight: 1.35,
          display: 'flex',
          alignItems: 'center',
        },
        '& .MuiAlert-action': {
          pt: 0,
          alignItems: 'center',
        },
      }}
    >
      <span>{text}</span>
      {warn && retry && <Button size="small" color="inherit" onClick={retry} sx={{ py: 0 }}>Coba lagi</Button>}
    </Alert>
  );
}

function connectionDescription(status: string) {
  switch (status) {
    case 'offline': return 'Internet terputus. Draf tetap tersedia di tab ini.';
    case 'checking': return 'Memeriksa koneksi WhatsApp…';
    case 'connecting': return 'WhatsApp sedang menyambung. Riwayat tersimpan dapat dibaca.';
    case 'qr': case 'pairing': case 'expired': case 'pair_error': return 'Perangkat belum tertaut. Periksa QR atau kode di menu Koneksi WhatsApp.';
    case 'session_replaced': return 'Sesi WhatsApp sedang dipakai oleh koneksi lain. Periksa perangkat tertaut sebelum menyambung kembali.';
    case 'client_outdated': return 'WhatsApp meminta pembaruan klien. Hubungi pengelola ChatLoop.';
    case 'restricted': return 'WhatsApp membatasi akun ini sementara. Periksa pemberitahuan di ponsel.';
    case 'connect_failed': return 'WhatsApp menolak koneksi. Periksa akun di ponsel dan menu Koneksi WhatsApp.';
    case 'disconnected': return 'WhatsApp sedang offline. Periksa menu Koneksi WhatsApp.';
    default: return 'Status WhatsApp belum dapat diperiksa. Periksa koneksi ke ChatLoop.';
  }
}

function WhatsAppConnectionNotice({ status, retry }: { status: string; retry: () => void }) {
  if (status === 'connected') return null;
  const waiting = status === 'connecting' || status === 'checking';
  return <Alert severity={waiting ? 'info' : 'warning'}
    action={!waiting && <IconButton aria-label="Periksa ulang koneksi" title="Periksa ulang koneksi" color="inherit" size="small" onClick={retry}><RefreshIcon fontSize="small" /></IconButton>}
    icon={waiting ? <WifiIcon fontSize="small" /> : <WifiOffIcon fontSize="small" />}
    sx={{ py: 0, px: 1.25, borderRadius: 0, '& .MuiAlert-icon': { py: 0.6 }, '& .MuiAlert-message': { py: 0.6, fontSize: 12 } }}>
    {connectionDescription(status)}
  </Alert>;
}

function mediaTypeLabel(mediaType?: string) {
  if (mediaType === 'image') return 'foto';
  if (mediaType === 'sticker') return 'stiker';
  if (mediaType === 'video') return 'video';
  if (mediaType === 'audio') return 'audio';
  if (mediaType === 'document') return 'dokumen';
  return 'media';
}

function InboxAttachment({ agentId, m, token }: { agentId: number; m: ChatMsg; token: string }) {
  if (m.media_type === 'document') {
    const url = token && (m.media_downloadable || m.media_recoverable) ? mediaURL(agentId, m.id, token) : undefined;
    return <DocumentCard message={m} url={url} />;
  }
  return m.media_downloadable
    ? <MediaView agentId={agentId} m={m} token={token} />
    : <MissingMediaNotice m={m} />;
}

function MissingMediaNotice({ m }: { m: ChatMsg }) {
  const WA = useInboxPalette();
  const label = mediaTypeLabel(m.media_type);
  const pending = m.media_fetch_status === 'pending';
  const failed = m.media_fetch_status === 'failed';
  const detail = pending
    ? `File ${label} tercatat dan sedang menunggu pengambilan dari WhatsApp.`
    : failed
      ? `File ${label} tercatat, tetapi belum berhasil diambil dari WhatsApp.`
      : `Pesan ${label} tercatat, tetapi filenya belum tersedia di server.`;
  return (
    <Box
      sx={{
        minWidth: 190,
        width: '100%',
        px: 1.1,
        py: 0.85,
        borderRadius: 1,
        bgcolor: alpha(WA.meta, 0.07),
        border: `1px solid ${alpha(WA.meta, 0.13)}`,
      }}
    >
      <Typography sx={{ fontSize: 12.5, fontWeight: 600, color: WA.text }}>
        {m.media_type === 'sticker' ? '🌟 Stiker belum tersedia' : `📎 ${label.charAt(0).toUpperCase()}${label.slice(1)} belum tersedia`}
      </Typography>
      <Typography sx={{ mt: 0.2, fontSize: 11, lineHeight: 1.35, color: WA.meta }}>
        {detail}
      </Typography>
    </Box>
  );
}

function MediaView({ agentId, m, token }: { agentId: number; m: ChatMsg; token: string }) {
  const WA = useInboxPalette();
  const [viewing, setViewing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [mediaExpired, setMediaExpired] = useState(false);
  const [image, setImage] = useState<{ src: string; blob: Blob }>();
  const imageURL = image?.src;
  const [retry, setRetry] = useState(0);
  const [inView, setInView] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const url = mediaURL(agentId, m.id, token);
  const isVisual = m.media_type === 'image' || m.media_type === 'sticker';

  // Hanya unduh media yang terlihat di viewport — buka chat 200 pesan tidak membanjiri server.
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      const fallback = window.setTimeout(() => setInView(true), 0);
      return () => window.clearTimeout(fallback);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: '180px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisual || !inView || !token) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    let objectURL = '';
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setLoading(true);
      setErrorText('');
      setMediaExpired(false);
      setImage(undefined);
    });
    void fetch(url, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) {
          if (active) setMediaExpired(response.status === 410);
          const payload = await response.json().catch(() => ({})) as { error?: string };
          throw new Error(payload.error || (response.status === 503 ? 'WhatsApp belum terhubung.' : 'Media lama tidak tersedia.'));
        }
        return response.blob();
      })
      .then(blob => {
        if (!active) return;
        objectURL = URL.createObjectURL(blob);
        setImage({ src: objectURL, blob });
        setLoading(false);
      })
      .catch(error => {
        if (!active) return;
        const aborted = error instanceof DOMException && error.name === 'AbortError';
        setErrorText(aborted ? 'Pengambilan media terlalu lama. Silakan coba lagi.' : (error instanceof Error ? error.message : 'Media gagal dimuat.'));
        setLoading(false);
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
      if (objectURL) URL.revokeObjectURL(objectURL);
    };
  }, [agentId, inView, isVisual, m.id, retry, token, url]);

  if (m.media_type === 'image' || m.media_type === 'sticker') {
    const sticker = m.media_type === 'sticker';
    return (
      <>
        <Box
          ref={hostRef}
          sx={{ position: 'relative', width: '100%', minHeight: imageURL || errorText ? 0 : 165, borderRadius: 1, overflow: 'hidden',
            bgcolor: sticker && imageURL ? 'transparent' : alpha(WA.meta, 0.08) }}
        >
          {imageURL && (
            <Box
              component="img"
              src={imageURL}
              alt={sticker ? 'Stiker WhatsApp' : 'Media WhatsApp'}
              role="button" tabIndex={0} aria-label={sticker ? 'Buka stiker' : 'Buka gambar'}
              onError={() => { setImage(undefined); setErrorText(sticker ? 'Stiker tidak bisa dibaca.' : 'Gambar tidak bisa dibaca.'); }}
              onClick={() => setViewing(true)}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setViewing(true); }
              }}
              sx={{ width: '100%', height: 'auto', aspectRatio: sticker ? '1 / 1' : undefined, maxHeight: 360, objectFit: 'contain', borderRadius: 1, display: 'block', cursor: 'pointer' }}
            />
          )}
          {!token && (
            <Stack spacing={0.4} sx={{ position: 'absolute', inset: 0, px: 1.5, alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: WA.meta }}>
              <Typography sx={{ fontSize: 12.5, fontWeight: 600 }}>Media belum dapat dibuka</Typography>
              <Typography sx={{ fontSize: 11 }}>Token media belum tersedia. Muat ulang Inbox.</Typography>
            </Stack>
          )}
          {token && (loading || (!inView && !imageURL && !errorText)) && (
            <Stack spacing={0.75} sx={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', color: WA.meta }}>
              <CircularProgress size={22} sx={{ color: WA.green }} />
              <Typography sx={{ fontSize: 11.5 }}>{inView ? 'Mengambil media…' : 'Media…'}</Typography>
            </Stack>
          )}
          {errorText && (
            <Stack spacing={0.5} sx={{ width: '100%', px: 1.5, py: 1.5, alignItems: 'flex-start', justifyContent: 'center', textAlign: 'left' }}>
              <Typography sx={{ fontSize: 13, fontWeight: 600, color: WA.text }}>{mediaExpired ? 'Media tidak tersedia' : 'Media belum bisa dimuat'}</Typography>
              <Typography sx={{ fontSize: 11, color: WA.meta }}>{errorText}</Typography>
              <Button size="small" startIcon={<RefreshIcon />} onClick={() => setRetry(value => value + 1)} sx={{ mt: 0.35, fontSize: 11.5 }}>Coba lagi</Button>
            </Stack>
          )}
          {!sticker && token && imageURL && <Box sx={{ position: 'absolute', left: 6, bottom: 6 }}>
            <MediaDownloadButton url={url} message={m} cachedURL={imageURL} />
          </Box>}
        </Box>
        {viewing && imageURL && <MediaViewer message={m} url={url} image={imageURL} sticker={sticker ? image.blob : undefined} onClose={() => setViewing(false)} />}
      </>
    );
  }
  if (!token) return <MissingMediaNotice m={m} />;
  if (!inView) {
    const reservedHeight = m.media_type === 'video' ? 180 : m.media_type === 'audio' ? 58 : 48;
    return (
      <Box
        ref={hostRef}
        sx={{ width: '100%', height: reservedHeight, borderRadius: 1, bgcolor: alpha(WA.meta, 0.06) }}
      />
    );
  }
  if (m.media_type === 'audio') {
    return <InboxAudio key={m.id} agentId={agentId} message={m} url={url} token={token} />;
  }
  if (m.media_type === 'video') {
    return (
      <Stack ref={hostRef} sx={{ width: '100%', borderRadius: 1, overflow: 'hidden', position: 'relative' }}>
        <video
          src={url}
          controls
          preload="none"
          style={{ width: '100%', maxHeight: 360, aspectRatio: '4 / 3', objectFit: 'contain', borderRadius: 8, display: 'block' }}
        />
        <Box sx={{ position: 'absolute', left: 6, top: 6 }}><MediaDownloadButton url={url} message={m} /></Box>
      </Stack>
    );
  }
  return <MissingMediaNotice m={m} />;
}

/** Zona waktu tampilan Inbox — selaras pengguna Indonesia / WA Web. */
const INBOX_TZ = 'Asia/Jakarta';

function parseMsgDate(ts?: string): Date | null {
  if (!ts) return null;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime()) || d.getFullYear() < 2000) return null;
  return d;
}

/** YYYY-MM-DD di Asia/Jakarta (bukan timezone browser mentah). */
function calendarDayJakarta(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: INBOX_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function fmtTime(ts?: string) {
  const d = parseMsgDate(ts);
  if (!d) return '';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: INBOX_TZ });
}

function fmtListTime(ts?: string) {
  const d = parseMsgDate(ts);
  if (!d) return '';
  const today = calendarDayJakarta(new Date());
  const key = calendarDayJakarta(d);
  if (key === today) {
    return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: INBOX_TZ });
  }
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  if (key === calendarDayJakarta(yest)) return 'Kemarin';
  const [year, month, day] = key.split('-');
  return `${day}/${month}/${year.slice(-2)}`;
}

/** Kunci hari (YYYY-MM-DD, Asia/Jakarta) untuk memisah chip tanggal di thread. */
function dayKey(ts?: string): string {
  const d = parseMsgDate(ts);
  if (!d) return '';
  return calendarDayJakarta(d);
}

/** Label chip tanggal ala WhatsApp: "Hari ini" / "Kemarin" / "28 Juli 2026". */
function fmtDayChip(ts?: string): string {
  const d = parseMsgDate(ts);
  if (!d) return '';
  const key = calendarDayJakarta(d);
  const today = calendarDayJakarta(new Date());
  if (key === today) return 'Hari ini';
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  if (key === calendarDayJakarta(yest)) return 'Kemarin';
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    timeZone: INBOX_TZ,
    ...(sameYear ? {} : { year: 'numeric' as const }),
  });
}

const historyMediaPrefix = /^(?:📷 Foto|🎥 Video|🎵 Audio|🌟 Stiker|📄 Dokumen|Pesan) dari riwayat WhatsApp\s*/u;

function cleanHistoryMediaText(value?: string) {
  return (value || '').replace(historyMediaPrefix, '').trim();
}

function mediaPreviewLabel(m: ChatMsg) {
  const message = cleanHistoryMediaText(m.message);
  const reply = cleanHistoryMediaText(m.reply);
  if (message) return message;
  if (reply) return reply;
  if (m.media_type === 'image') return '📷 Foto';
  if (m.media_type === 'sticker') return '🌟 Stiker';
  if (m.media_type === 'video') return '🎥 Video';
  if (m.media_type === 'audio') return isVoiceNote(m) ? '🎤 Pesan suara' : '🎵 Audio';
  if (m.media_type === 'document') return `📄 ${m.file_name || 'Dokumen'}`;
  return 'Pesan';
}

/** Avatar foto profil: baru fetch saat baris masuk viewport (hemat bandwidth + WA API). */
const LazyContactAvatar = memo(function LazyContactAvatar({
  agentId, sender, mediaToken, name, profileName, isGroup, small = false, photoVersion,
}: {
  small?: boolean;
  photoVersion?: number;
  agentId: number;
  sender: string;
  mediaToken: string;
  name?: string;
  profileName?: string;
  isGroup: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (active) return;
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      const fallback = window.setTimeout(() => setActive(true), 0);
      return () => window.clearTimeout(fallback);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setActive(true);
          io.disconnect();
        }
      },
      { rootMargin: '120px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [active]);
  const initial = contactInitial(name, profileName);
  return (
    <Avatar
      data-inbox-private="photos"
      ref={ref}
      src={active ? profilePictureURL(agentId, sender, mediaToken, photoVersion) : undefined}
      slotProps={{ img: { loading: 'lazy', decoding: 'async' } }}
      sx={{
        width: small ? 30 : 44,
        height: small ? 30 : 44,
        fontSize: small ? 13 : 16,
        fontWeight: 600,
        bgcolor: theme => alpha(avatarColor(sender), theme.palette.mode === 'dark' ? 0.2 : 0.25),
        color: theme => theme.palette.mode === 'dark' ? avatarColor(sender) : '#345464',
        flexShrink: 0,
      }}
    >
      {isGroup ? <GroupsOutlinedIcon sx={{ fontSize: 21 }} /> : initial || <PersonIcon sx={{ fontSize: 23 }} />}
    </Avatar>
  );
});

/* ─── Bubble (memo) ─────────────────────────────────────────────────────── */

type ReplyPreview = {
  id: string;
  text: string;
  mediaType?: string;
  localId?: number;
  mediaDownloadable?: boolean;
  /** true bila pesan yang di-quote adalah pesan kita (CS/bot) → label "Anda". */
  fromHuman?: boolean;
  author?: string;
};

/** Thumbnail mini untuk quote reply media — lazy, tidak memblok UI. */
const ReplyThumb = memo(function ReplyThumb({
  agentId, messageId, token, mediaType,
}: {
  agentId: number;
  messageId: number;
  token: string;
  mediaType?: string;
}) {
  const WA = useInboxPalette();
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!token || !messageId) return;
    if (mediaType !== 'image' && mediaType !== 'sticker' && mediaType !== 'video') return;
    const controller = new AbortController();
    let objectURL = '';
    void fetch(mediaURL(agentId, messageId, token), {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((blob) => {
        objectURL = URL.createObjectURL(blob);
        setSrc(objectURL);
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (objectURL) URL.revokeObjectURL(objectURL);
    };
  }, [agentId, mediaType, messageId, token]);

  const isVideo = mediaType === 'video';
  return (
    <Box
      sx={{
        width: 42,
        height: 42,
        borderRadius: 0.75,
        overflow: 'hidden',
        flexShrink: 0,
        bgcolor: alpha(WA.meta, 0.12),
        display: 'grid',
        placeItems: 'center',
        fontSize: 16,
      }}
    >
      {src ? (
        isVideo ? (
          <Box component="video" src={src} muted sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <Box component="img" src={src} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        )
      ) : (
        <span aria-hidden>
          {mediaType === 'video' ? '🎥' : mediaType === 'audio' ? '🎵' : mediaType === 'document' ? '📄' : mediaType === 'sticker' ? '🌟' : '📷'}
        </span>
      )}
    </Box>
  );
});

const Bubble = memo(function Bubble({
  message, side, tag, time, name, compacted, replyPreview, onReply, onOpenReply, onRevoke, copyText, replyUnavailable, media = false, onAnalyze, analysisLabel, children, deliveryStatus, group, reactions, onReact, myReaction, agentId, mediaToken,
}: {
  message: ChatMsg;
  side: 'left' | 'right';
  tag?: string;
  compacted?: boolean;
  time?: string;
  name?: string;
  replyPreview?: ReplyPreview | null;
  onReply?: () => void;
  onOpenReply?: () => void;
  onRevoke?: () => void;
  copyText?: string;
  replyUnavailable?: string;
  media?: boolean;
  onAnalyze?: () => void;
  analysisLabel?: string;
  children: ReactNode;
  deliveryStatus?: string;
  group?: boolean;
  reactions?: { emoji: string; reactor_name?: string; mine?: boolean }[];
  onReact?: (emoji: string) => void;
  myReaction?: string;
  agentId?: number;
  mediaToken?: string;
}) {
  const WA = useInboxPalette();
  const isLeft = side === 'left';
  const delivery = deliveryPresentation(deliveryStatus || '', group);
  const star = !message.revoked && message.media_type !== 'view_once' ? starKey(message, !isLeft) : undefined;
  const tools = useContext(MessageTools);
  const starred = !!star && tools?.stars.has(star);
  const selecting = !!tools?.selection;
  const checked = !!star && !!tools?.selection?.has(star);
  const selectMessage = () => {
    if (star) tools?.select({ key: star, id: message.id, outgoing: !isLeft, text: copyText || '' });
  };
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const skipTap = useRef(false);
  const [hoverTarget, setHoverTarget] = useState<HTMLElement | null>(null);
  const documentCard = media && message.media_type === 'document';
  const audio = media && message.media_type === 'audio' && message.media_downloadable && !!mediaToken;
  const voice = audio && isVoiceNote(message);
  const sticker = media && message.media_type === 'sticker' && message.media_downloadable && !!mediaToken;
  const showReactions = !message.revoked && !!reactions?.length && isLeft !== isOutgoingHistoryMessage(message);
  const poll = message.media_type === 'poll' && !message.revoked && isLeft !== isOutgoingHistoryMessage(message);
  const inlineTime = Boolean(!poll && !message.edited_at && !media && copyText);
  const quoteText = replyPreview?.text || '';
  const quoteAccent = replyPreview?.fromHuman ? WA.quoteSelf : WA.greenDark;
  const quoteLabel = replyPreview?.fromHuman ? 'Anda' : replyPreview?.author || 'Pesan yang dibalas';
  const showThumb = Boolean(
    replyPreview?.localId
    && replyPreview.mediaDownloadable
    && mediaToken
    && agentId
    && (replyPreview.mediaType === 'image' || replyPreview.mediaType === 'sticker' || replyPreview.mediaType === 'video'),
  );
  return (
    <Box
      data-message-side={side}
      onPointerEnter={event => {
        if (!selecting && !event.buttons && event.pointerType !== 'touch' && window.matchMedia('(any-hover: hover)').matches) {
          setHoverTarget(event.currentTarget);
        }
      }}
      onPointerLeave={() => setHoverTarget(null)}
      onContextMenu={event => {
        if (selecting) return;
        if (!event.currentTarget.contains(event.target as Node)
          || (event.target as HTMLElement).closest('a,button,video,audio') || window.getSelection()?.toString()) return;
        const trigger = event.currentTarget.querySelector<HTMLButtonElement>('.message-actions');
        if (trigger) { event.preventDefault(); trigger.click(); }
      }}
      onTouchStart={event => {
        if (selecting) return;
        skipTap.current = false;
        const touch = event.touches[0];
        touchStart.current = onReply && event.touches.length === 1
          && !(event.target as HTMLElement).closest('button,a,input,video,audio,[role="button"]')
          ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchCancel={() => { touchStart.current = null; }}
      onTouchEnd={event => {
        const start = touchStart.current;
        touchStart.current = null;
        const last = event.changedTouches[0];
        if (!start || !last || event.touches.length) return;
        const dx = last.clientX - start.x;
        if (dx > 62 && Math.abs(last.clientY - start.y) < 30 && !window.getSelection()?.toString()) {
          skipTap.current = true;
          onReply?.();
        }
      }}
      onClick={event => {
        if (selecting) { selectMessage(); return; }
        if (!window.matchMedia('(pointer: coarse)').matches || skipTap.current || !event.currentTarget.contains(event.target as Node)) return;
        if ((event.target as HTMLElement).closest('button,a,input,video,audio,[role="button"]') || window.getSelection()?.toString()) return;
        event.currentTarget.querySelector<HTMLButtonElement>('.message-actions')?.click();
      }}
      sx={{
        alignSelf: selecting ? 'stretch' : isLeft ? 'flex-start' : 'flex-end',
        maxWidth: selecting ? undefined : { xs: '92%', sm: '82%', md: '75%', lg: 560 },
        ...(selecting && {
          position: 'relative', minHeight: 44, cursor: star ? 'pointer' : undefined, userSelect: 'none',
          pl: { xs: '56px', sm: 'max(76px, (100% - 860px) / 2 + 24px)' },
          pr: { xs: '18px', sm: 'max(24px, (100% - 860px) / 2 + 24px)' },
          bgcolor: checked ? alpha(WA.green, .14) : undefined,
          '@media (hover: hover)': { '&:hover': { bgcolor: star ? alpha(WA.green, checked ? .18 : .07) : undefined } },
        }),
        display: 'flex',
        flexDirection: isLeft ? 'row' : 'row-reverse',
        alignItems: selecting ? 'center' : 'flex-end',
        gap: 0.5,
      }}
    >
      {selecting && star && <Checkbox checked={checked} onChange={selectMessage} onClick={event => event.stopPropagation()}
        slotProps={{ input: { 'aria-label': `Pilih pesan ${isLeft ? 'masuk' : 'keluar'} ${time || ''}` } }}
        sx={{ position: 'absolute', left: { xs: '4px', sm: '10px' }, top: '50%', transform: 'translateY(-50%)',
          width: 44, height: 44, p: 0, color: WA.meta, '&.Mui-checked': { color: WA.green },
          '&.Mui-focusVisible': { outline: '2px solid', outlineColor: WA.green } }} />}
      {isLeft && name && !selecting && <Box data-group-avatar sx={{ width: 30, mr: 1, flexShrink: 0, alignSelf: 'flex-start' }}>
        {!compacted && <LazyContactAvatar agentId={agentId || 0} mediaToken={mediaToken || ''} isGroup={false}
          sender={participantPhoneFor(message) || ''}
          name={name === 'Anggota grup' ? undefined : name} small />}
      </Box>}
      <Box inert={selecting} sx={{ position: 'relative', minWidth: 0, mb: showReactions ? '22px' : 0, ...(selecting && {
        maxWidth: { xs: '100%', sm: 'min(90%, 560px)' }, pointerEvents: 'none',
        '& [data-media-download]': { display: 'none' },
      }) }}>
        <Box
          data-inbox-private={isLeft ? 'incoming' : 'outgoing'}
          sx={{
            position: 'relative',
            pl: media ? '4px' : 1.25,
            pr: media ? '4px' : 1.25,
            pt: media ? '4px' : 0.75,
            pb: media ? '4px' : 0.5,
            width: audio || poll || documentCard ? { xs: 318, sm: 336 } : media ? { xs: 260, sm: 300 } : undefined,
            maxWidth: '100%',
            borderRadius: '9px',
            bgcolor: isLeft ? WA.bubbleIn : WA.bubbleOut,
            '& a': { color: WA.link },
            ...((!media || voice || documentCard) && !compacted && {
              borderTopLeftRadius: isLeft ? 0 : '9px',
              borderTopRightRadius: isLeft ? '9px' : 0,
              '&::before': {
                content: '""', position: 'absolute', top: 0, width: 8, height: 11,
                ...(isLeft ? { left: -7 } : { right: -7 }),
                clipPath: isLeft ? 'polygon(0 0,100% 0,100% 100%)' : 'polygon(0 0,100% 0,0 100%)',
                bgcolor: 'inherit',
              },
            }),
            color: WA.text,
            whiteSpace: 'normal',
            wordBreak: 'break-word',
            ...(poll && {
              display: 'flex', flexDirection: 'column', padding: 0,
              bgcolor: (theme) => theme.palette.mode === 'dark' ? '#242626' : isLeft ? WA.bubbleIn : WA.bubbleOut,
              '& > [data-inbox-time]': { order: 1, mr: 1.5, mt: 0, mb: 1.5, '& .MuiTypography-root': { fontSize: 12 } },
              '& > [data-poll-footer]': { order: 2 },
              '& > [data-message-author], & > .MuiTypography-root': { px: 1.5, pt: 1 },
            }),
            ...(audio && tag !== 'Bot' && !message.edited_at && {
              '& > [data-audio-player]:nth-last-child(2) + [data-inbox-time]': {
                position: 'absolute', bottom: 5, right: voice && isLeft ? 74 : 9, m: 0,
                '& .MuiTypography-root': { fontSize: 12 },
              },
            }),
            ...(inlineTime && {
              '& > [data-inbox-text]:nth-last-child(2)::after': {
                content: '""', display: 'inline-block', width: (isLeft ? 40 : tag === 'Bot' ? 120 : 62) + (starred ? 16 : 0), height: 1,
              },
              '& > [data-inbox-text]:nth-last-child(2) + [data-inbox-time]': {
                position: 'absolute', bottom: 5, right: 8, mt: 0,
              },
            }),
            fontSize: '14.5px',
            lineHeight: 1.42,
            boxShadow: '0 1px 1px rgba(11,20,26,.15)',
            ...(sticker && {
              width: { xs: 152, sm: 174 }, bgcolor: 'transparent', boxShadow: 'none', p: 0,
              '& > [data-inbox-time], & > [data-message-author]': { width: 'fit-content', maxWidth: '100%',
                bgcolor: isLeft ? WA.bubbleIn : WA.bubbleOut, borderRadius: 5, px: 1, py: .5 },
              '& > [data-inbox-time]': { mt: .25, mr: 0, ml: isLeft ? 0 : 'auto' },
            }),
          }}
        >
          {name && !compacted && (
            <Typography data-message-author sx={{ fontSize: 12.5, fontWeight: 600, color: theme => theme.palette.mode === 'dark'
              ? avatarColor(message.participant_jid || name) : WA.greenDark, lineHeight: 1.35, mb: 0.25, px: media ? 0.75 : 0, pt: media ? 0.5 : 0, overflowWrap: 'anywhere' }}>
              {name}
            </Typography>
          )}
          {replyPreview && quoteText && (
            <Box
              data-message-quote
              role={onOpenReply ? 'button' : undefined}
              tabIndex={onOpenReply ? 0 : undefined}
              onClick={(event) => {
                event.stopPropagation();
                onOpenReply?.();
              }}
              onKeyDown={event => {
                if (onOpenReply && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  onOpenReply();
                }
              }}
              sx={{
                borderLeft: '4px solid',
                borderColor: quoteAccent,
                px: 1,
                py: .75,
                mx: media ? 0 : -.75,
                mt: media ? 0 : -.25,
                mb: 0.75,
                bgcolor: (theme) => alpha('#000', theme.palette.mode === 'dark' ? .20 : .055),
                borderRadius: '7px',
                fontSize: '0.8rem',
                lineHeight: 1.3,
                color: WA.meta,
                overflow: 'hidden',
                cursor: onOpenReply ? 'pointer' : 'default',
                transition: 'background-color 0.15s',
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                '&:hover, &:focus-visible': onOpenReply ? { bgcolor: alpha(WA.green, .12) } : undefined,
              }}
            >
              {showThumb && replyPreview.localId && agentId && mediaToken ? (
                <ReplyThumb
                  agentId={agentId}
                  messageId={replyPreview.localId}
                  token={mediaToken}
                  mediaType={replyPreview.mediaType}
                />
              ) : null}
              <Box sx={{ flex: 1, minWidth: 0 }}>
                {quoteLabel && (
                  <Typography
                    component="div"
                    sx={{
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      lineHeight: 1.25,
                      color: quoteAccent,
                      mb: 0.25,
                    }}
                  >
                    {quoteLabel}
                  </Typography>
                )}
                <Typography
                  component="div"
                  sx={{
                    fontSize: '0.8rem',
                    lineHeight: 1.45,
                    color: WA.meta,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    whiteSpace: 'pre-line',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {quoteText}
                </Typography>
              </Box>
            </Box>
          )}
          {!selecting && <MessageActions message={message} hoverTarget={hoverTarget} voiceURL={voice && agentId && mediaToken ? mediaURL(agentId, message.id, mediaToken) : undefined} id={message.id} star={star} onAnalyze={onAnalyze} analysisLabel={analysisLabel} onReply={onReply} onRevoke={onRevoke} text={copyText} outgoing={!isLeft} replyUnavailable={replyUnavailable} onReact={onReact} myReaction={myReaction} />}
          {message.forwarded && !message.revoked && <Typography sx={{ display: 'flex', alignItems: 'center', gap: .5, fontSize: 12, color: WA.meta, fontStyle: 'italic', px: media ? .75 : 0, mb: .5, mt: .25 }}>
            <ReplyAllRoundedIcon sx={{ fontSize: 16, transform: 'scaleX(-1)' }} /> Diteruskan
          </Typography>}
          {showReactions && <ReactionBadge reactions={reactions} remove={onReact && (() => onReact(''))} />}
          {children}
          <Stack
            data-inbox-time
            direction="row"
            sx={{ width: 'max-content', minWidth: 'max-content', justifyContent: 'flex-end', alignItems: 'center', mt: 0.25, mr: media ? 0.5 : 0, ml: 'auto', minHeight: 14, gap: 0.5, whiteSpace: 'nowrap', wordBreak: 'normal', flexWrap: 'nowrap', '& > *': { flexShrink: 0 } }}
          >
            {starred && <StarIcon titleAccess="Pesan berbintang" sx={{ fontSize: 13, color: WA.meta }} />}
            {tag === 'Bot' && <Typography component="span" sx={{ fontSize: 10, color: WA.greenDark, mr: 0.5 }}>Asisten AI</Typography>}
            {time && (
              <Typography component="span" sx={{ fontSize: 11, color: WA.meta, lineHeight: 1, userSelect: 'none' }}>
                {message.edited_at && !message.revoked && 'Diedit · '}{time}
              </Typography>
            )}
            {!isLeft && deliveryStatus && (
              <Box component="span" aria-label={delivery.label} title={delivery.label} sx={{ display: 'inline-flex', alignItems: 'center', lineHeight: 1, color: delivery.read ? WA.tick : delivery.icon === 'error' ? 'error.main' : WA.meta, '& svg': { width: 16, height: 16 } }}>
                {delivery.icon === 'double' ? <DoneAllIcon /> : delivery.icon === 'single' ? <DoneIcon /> : delivery.icon === 'error' ? <ErrorOutlineIcon /> : <AccessTimeIcon />}
              </Box>
            )}
          </Stack>
        </Box>
      </Box>
      {documentCard && !selecting && message.media_downloadable && tools && canForward(message, !isLeft) && (
        <IconButton aria-label="Teruskan dokumen" title="Teruskan" onClick={() => tools.relay([message])}
          sx={{ alignSelf: 'center', width: 32, height: 32, mx: .5, color: WA.text, bgcolor: alpha(WA.panel, .88),
            '&:hover': { bgcolor: WA.listHover }, flexShrink: 0, display: { xs: 'none', sm: 'inline-flex' } }}>
          <ReplyAllRoundedIcon sx={{ fontSize: 20, transform: 'scaleX(-1)' }} />
        </IconButton>
      )}
      {name ? <Box component="span" sx={{ display: 'none' }}>{name}</Box> : null}
    </Box>
  );
});

function TypingIndicator() {
  const WA = useInboxPalette();
  return (
    <Box
      sx={{
        alignSelf: 'flex-start',
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        px: 1.5,
        py: 1.1,
        bgcolor: WA.bubbleIn,
        border: '1px solid',
        borderColor: WA.bubbleBorderIn,
        borderRadius: '8px',
        boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
        maxWidth: 72,
      }}
    >
      {[0, 1, 2].map((i) => (
        <Box
          key={i}
          sx={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            bgcolor: '#90a4ae',
            animation: 'typingBounce 1.4s ease-in-out infinite',
            animationDelay: `${i * 0.2}s`,
            '@keyframes typingBounce': {
              '0%,60%,100%': { transform: 'translateY(0)', opacity: 0.4 },
              '30%': { transform: 'translateY(-5px)', opacity: 1 },
            },
          }}
        />
      ))}
    </Box>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  const WA = useInboxPalette();
  return (
    <Box sx={{ py: 0.25 }}>
      <Typography sx={{ fontSize: 12, color: WA.meta, mb: 0.25, fontWeight: 500 }}>{label}</Typography>
      <Typography
        noWrap
        title={value}
        sx={{ fontSize: 14, color: WA.text, lineHeight: 1.4 }}
      >
        {value}
      </Typography>
    </Box>
  );
}

/* ─── Contact row (memo) ────────────────────────────────────────────────── */

const ContactRow = memo(function ContactRow({
  ct, typing, hidePreview, selected, onSelect, onDelete, onArchive, onPin, onRead, onLabels, favorite, onFavorite, draft, deleting, leaving, agentId, mediaToken, aiEnabled,
}: {
  ct: Contact;
  typing: InboxTyping;
  hidePreview: boolean;
  favorite: boolean;
  onFavorite: (sender: string) => void;
  draft?: string;
  selected: boolean;
  onSelect: (sender: string) => void;
  onDelete?: (sender: string) => void;
  onArchive?: (sender: string, archived: boolean) => void;
  onPin?: (sender: string, pinned: boolean) => void;
  onRead?: (contact: Contact) => void;
  onLabels?: (sender: string) => void;
  deleting?: boolean;
  leaving?: boolean;
  agentId: number;
  mediaToken: string;
  aiEnabled: boolean;
}) {
  const WA = useInboxPalette();
  const isGroup = Boolean(ct.is_group || ct.sender.endsWith('@g.us'));
  const label = ct.name || (isGroup ? 'Grup WhatsApp' : displayNumber(ct.sender));
  const unreadCount = ct.unread_count ?? 0;
  const activity = useSyncExternalStore(typing.subscribe, () => typing.label(ct.sender));
  const preview = ct.last_msg || (isGroup ? 'Riwayat belum tersedia' : ct.name ? '+' + ct.sender : ' ');
  const previewText = ct.preview_stale && !ct.last_reaction ? '⚠ ' + preview + ' · riwayat belum lengkap' : preview;
  const reactionAudio = ct.last_reaction ? /^(.*pada: ")🎤 (.+")$/.exec(previewText) : null;
  const lastDelivery = ct.last_from_me ? deliveryPresentation(ct.last_delivery_status || '', isGroup) : null;
  const canDelete = Boolean(onDelete && !isGroup);
  const [actionsAnchor, setActionsAnchor] = useState<HTMLElement | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const holdTimer = useRef(0);
  const longPress = useRef(false);
  const cancelHold = useCallback(() => window.clearTimeout(holdTimer.current), []);
  useEffect(() => cancelHold, [cancelHold]);
  const showOptions = () => {
    cancelHold();
    longPress.current = true;
    setActionsAnchor(menuButton.current);
  };
  return (
    <Box
      sx={{
        width: '100%',
        borderRadius: '14px',
        bgcolor: selected ? WA.listActive : 'transparent',
        position: 'relative',
        contentVisibility: 'auto',
        containIntrinsicSize: ct.labels?.length ? '88px' : '72px',
        transition: 'opacity 180ms ease, transform 180ms ease, background-color 120ms ease',
        ...(leaving ? { opacity: 0, transform: 'translateX(24px)', pointerEvents: 'none' as const } : null),
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
        '@media (hover: hover) and (pointer: fine)': {
          '&:hover': { bgcolor: selected ? WA.listActive : WA.listHover },
          '&:hover .conversation-actions': { opacity: 1 },
          '&:hover .chat-preview': { pr: 3.75 },
        },
        '&:has(.conversation-actions:focus-visible) .conversation-actions': { opacity: 1 },
        '&:has(.conversation-actions:focus-visible) .chat-preview': { pr: 3.75 },
      }}
    >
      <Box
        component="button"
        type="button"
        onPointerDown={event => {
          cancelHold();
          longPress.current = false;
          if (event.pointerType === 'touch' && event.isPrimary) holdTimer.current = window.setTimeout(showOptions, 470);
        }}
        onPointerUp={cancelHold} onPointerMove={cancelHold} onPointerCancel={cancelHold}
        onTouchEnd={event => {
          // Suppress the compatibility click on the newly opened menu backdrop.
          if (longPress.current && event.cancelable) event.preventDefault();
        }}
        onContextMenu={event => { event.preventDefault(); showOptions(); }}
        onClick={event => {
          if (!longPress.current || !event.detail) onSelect(ct.sender);
          longPress.current = false;
        }}
        sx={{
          appearance: 'none',
          width: '100%',
          flex: 1,
          minWidth: 0,
          textAlign: 'left',
          border: 0,
          bgcolor: 'transparent',
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          pl: 1.5,
          pr: 1.5,
          WebkitTouchCallout: 'none', userSelect: 'none',
          py: ct.labels?.length ? 1.1 : 1.5,
          minHeight: ct.labels?.length ? 88 : 72,
          cursor: 'pointer',
          '&:focus-visible': { outline: `2px solid ${WA.green}`, outlineOffset: -2 },
        }}
      >
        <LazyContactAvatar
          agentId={agentId}
          sender={ct.sender}
          mediaToken={ct.profileToken || mediaToken}
          photoVersion={ct.photoVersion}
          name={ct.name}
          profileName={undefined}
          isGroup={isGroup}
        />
        <Box sx={{ minWidth: 0, flex: 1, border: 0 }}>
          <Stack direction="row" sx={{ width: '100%', justifyContent: 'space-between', alignItems: 'baseline', gap: 1.5, mb: 0.2 }}>
            <ContactText value={label}
              sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: unreadCount > 0 ? 600 : 500, fontSize: 16, color: WA.text, lineHeight: 1.3 }}
            >
              {!ct.name && !isGroup && <Box component="span" sx={{ position: 'absolute', width: 1, height: 1, clipPath: 'inset(50%)', overflow: 'hidden' }}>+{ct.sender}</Box>}
              <span aria-hidden={!ct.name && !isGroup || undefined}>{label}</span>
            </ContactText>
            <Typography
              className="inbox-time"
              sx={{ fontSize: 12, fontWeight: unreadCount > 0 ? 600 : 400, color: unreadCount > 0 || ct.needs_human ? WA.greenDark : WA.meta, flexShrink: 0, fontVariantNumeric: 'tabular-nums', transition: 'opacity 0.12s' }}
            >
              {fmtListTime(ct.last_at)}
            </Typography>
          </Stack>
          <Stack className="chat-preview" direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 0.75 }}>
            {lastDelivery && !draft && !activity && (
              <Box
                component="span"
                aria-label={lastDelivery.label}
                title={lastDelivery.label}
                sx={{
                  display: 'inline-flex',
                  flexShrink: 0,
                  color: lastDelivery.read ? WA.tick : lastDelivery.icon === 'error' ? 'error.main' : WA.meta,
                  '& svg': { width: 17, height: 17 },
                }}
              >
                {lastDelivery.icon === 'double' ? <DoneAllIcon /> : lastDelivery.icon === 'single' ? <DoneIcon /> : lastDelivery.icon === 'error' ? <ErrorOutlineIcon /> : <AccessTimeIcon />}
              </Box>
            )}
            <ContactText
              data-inbox-private="previews" hidden={hidePreview}
              value={activity || (draft ? 'Draf: ' + draft : previewText)}
              full={!activity && !draft && ct.preview_truncated ? { agentId, contact: ct } : undefined}
              sx={{ width: 0, fontSize: 14, fontWeight: activity || unreadCount > 0 ? 500 : 400, color: activity ? WA.greenDark : unreadCount > 0 ? WA.text : WA.meta, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.35 }}
            >
              {activity ? <span data-chat-activity>{activity}</span> :
                draft ? <><Box component="span" sx={{ color: WA.greenDark, fontWeight: 600 }}>Draf: </Box>{draft}</> :
                reactionAudio ? <>{reactionAudio[1]}<MicRoundedIcon titleAccess="Pesan suara" sx={{ fontSize: 18, verticalAlign: '-4px' }} /> {reactionAudio[2]}</> :
                /^(?:🌟 )?Stiker(?: dari riwayat WhatsApp)?$/i.test(previewText)
                  ? <><StickerIcon sx={{ fontSize: 17, verticalAlign: '-3px' }} /> Stiker</> : previewText}
            </ContactText>
            {favorite && <FavoriteIcon titleAccess="Chat favorit" sx={{ fontSize: 15, color: WA.meta, flexShrink: 0 }} />}
            {ct.pinned && <PushPinIcon titleAccess="Chat tersemat" sx={{ fontSize: 17, color: WA.meta, flexShrink: 0 }} />}
            {unreadCount > 0 && (
              <Box aria-label={unreadCount + " pesan belum dibaca"}
                sx={{
                  minWidth: 20,
                  height: 20,
                  px: 0.6,
                  borderRadius: 10,
                  bgcolor: WA.green,
                  color: WA.onGreen,
                  fontSize: 11,
                  fontWeight: 700,
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </Box>
            )}
            {ct.needs_human ? (
              <Box title="Butuh CS" aria-label="Butuh CS"
                sx={{
                  minWidth: 20,
                  height: 20,
                  px: 0.6,
                  borderRadius: 10,
                  bgcolor: WA.green,
                  color: WA.onGreen,
                  fontSize: 11,
                  fontWeight: 700,
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                !
              </Box>
            ) : aiEnabled && ct.manual_pause_until ? (
              <Chip size="small" label="AI off" sx={{ height: 18, fontSize: 10, bgcolor: alpha('#53bdeb', 0.15), color: '#0288d1' }} />
            ) : null}
          </Stack>
          {!!ct.labels?.length && (
            <Stack direction="row" data-chat-labels title={ct.labels.map(item => item.name).join(', ')}
              sx={{ gap: '4px', mt: '4px', minWidth: 0, overflow: 'hidden', alignItems: 'center' }}>
              {ct.labels.slice(0, 3).map(item => (
                <Typography key={item.label_id} component="span" noWrap sx={{
                  minWidth: 0, px: '5px', borderRadius: '4px', fontSize: 10.5, fontWeight: 600,
                  lineHeight: '16px', letterSpacing: '.35px', textTransform: 'uppercase',
                  bgcolor: alpha(waLabelColor(item.color), .19),
                  color: theme => theme.palette.mode === 'dark' ? waLabelColor(item.color) : `color-mix(in srgb, ${waLabelColor(item.color)} 49%, #111b21)`,
                }}>{item.name}</Typography>
              ))}
              {ct.labels.length > 3 && <Typography component="span" sx={{ color: WA.meta, fontSize: 11, flexShrink: 0 }}
                aria-label={ct.labels.slice(3).map(item => item.name).join(', ')}>+{ct.labels.length - 3}</Typography>}
            </Stack>
          )}
        </Box>
      </Box>
      <>
        <IconButton ref={menuButton} className="conversation-actions" aria-label={`Opsi chat ${label}`} aria-haspopup="menu" aria-expanded={Boolean(actionsAnchor)}
          disabled={deleting} onClick={event => { event.stopPropagation(); setActionsAnchor(event.currentTarget); }}
          sx={{ opacity: actionsAnchor ? 1 : 0, color: WA.meta, position: 'absolute', right: 1, top: 29, width: 36, height: 36,
            minWidth: '36px !important', minHeight: '36px !important', bgcolor: 'transparent', '@media (hover: none), (pointer: coarse)': { pointerEvents: 'none' } }}>
          {deleting ? <CircularProgress size={16} /> : <ExpandMoreIcon />}
        </IconButton>
        <Menu anchorEl={actionsAnchor} open={Boolean(actionsAnchor)} onClose={() => setActionsAnchor(null)}>
          <MenuItem onClick={() => { setActionsAnchor(null); onFavorite(ct.sender); }}>
            <ListItemIcon>{favorite ? <FavoriteIcon fontSize="small" /> : <FavoriteBorderIcon fontSize="small" />}</ListItemIcon>
            {favorite ? 'Hapus dari favorit' : 'Tambah ke favorit'}
          </MenuItem>
          {onRead && !ct.read_only && ct.last_at && (
            <MenuItem onClick={() => { setActionsAnchor(null); onRead(ct); }}>
              <ListItemIcon>{unreadCount ? <ReadIcon fontSize="small" /> : <UnreadIcon fontSize="small" />}</ListItemIcon>
              {unreadCount ? 'Tandai sudah dibaca' : 'Tandai belum dibaca'}
            </MenuItem>
          )}
          {onPin && !ct.archived && !ct.read_only && (
            <MenuItem onClick={() => { setActionsAnchor(null); onPin(ct.sender, !ct.pinned); }}>
              <ListItemIcon><PushPinOutlinedIcon fontSize="small" /></ListItemIcon>
              {ct.pinned ? 'Lepas sematan chat' : 'Sematkan chat'}
            </MenuItem>
          )}
          {onLabels && (
            <MenuItem onClick={() => { setActionsAnchor(null); onLabels(ct.sender); }}>
              <ListItemIcon><LabelOutlinedIcon fontSize="small" /></ListItemIcon>
              Label
            </MenuItem>
          )}
          {onArchive && (
            <MenuItem onClick={() => { setActionsAnchor(null); onArchive(ct.sender, !ct.archived); }}>
              <ListItemIcon>{ct.archived ? <UnarchiveOutlinedIcon fontSize="small" /> : <ArchiveOutlinedIcon fontSize="small" />}</ListItemIcon>
              {ct.archived ? 'Keluarkan dari arsip' : 'Arsipkan chat'}
            </MenuItem>
          )}
          {canDelete && onDelete && (
          <MenuItem onClick={() => { setActionsAnchor(null); onDelete(ct.sender); }} sx={{ color: 'error.main' }}>
            <ListItemIcon sx={{ color: 'inherit' }}><DeleteIcon fontSize="small" /></ListItemIcon>Hapus chat dari Inbox
          </MenuItem>
          )}
        </Menu>
      </>
    </Box>
  );
});

/* ─── Virtual contact list — DOM tetap sebesar viewport ─────────────────── */

const VirtualContactList = memo(function VirtualContactList({
  contacts, typing,
  hidePreview,
  favorites,
  drafts,
  onFavorite,
  parentRef,
  selectedSender,
  onSelect,
  onDelete,
  onArchive,
  onPin,
  onRead,
  onLabels,
  deletingSender,
  leavingSenders,
  agentId,
  mediaToken,
  aiEnabled,
}: {
  contacts: Contact[];
  typing: InboxTyping;
  hidePreview: boolean;
  favorites: ReadonlySet<string>;
  drafts: ReadonlyMap<string, string>;
  onFavorite: (sender: string) => void;
  parentRef: RefObject<HTMLDivElement | null>;
  selectedSender: string;
  onSelect: (sender: string) => void;
  onDelete?: (sender: string) => void;
  onArchive?: (sender: string, archived: boolean) => void;
  onPin?: (sender: string, pinned: boolean) => void;
  onRead?: (contact: Contact) => void;
  onLabels?: (sender: string) => void;
  deletingSender: string | null;
  leavingSenders: ReadonlySet<string>;
  agentId: number;
  mediaToken: string;
  aiEnabled: boolean;
}) {
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: contacts.length,
    getScrollElement: () => parentRef.current,
    estimateSize: index => contacts[index].labels?.length ? 88 : 72,
    getItemKey: (index) => contacts[index].sender,
    overscan: 10,
    useAnimationFrameWithResizeObserver: true,
  });
  return (
    <Box sx={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
      {virtualizer.getVirtualItems().map((item) => {
        const ct = contacts[item.index];
        return (
          <Box
            key={item.key}
            data-index={item.index}
            ref={virtualizer.measureElement}
            sx={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${item.start}px)`, willChange: 'transform' }}
          >
            <ContactRow
              typing={typing}
              ct={ct}
              hidePreview={hidePreview}
              selected={ct.sender === selectedSender}
              favorite={favorites.has(ct.sender)}
              onFavorite={onFavorite}
              draft={ct.sender === selectedSender ? undefined : drafts.get(ct.sender)}
              onSelect={onSelect}
              onLabels={onLabels}
              onDelete={onDelete}
              onArchive={onArchive}
              onPin={onPin}
              onRead={onRead}
              leaving={leavingSenders.has(ct.sender)}
              deleting={deletingSender === ct.sender}
              agentId={agentId}
              mediaToken={mediaToken}
              aiEnabled={aiEnabled}
            />
          </Box>
        );
      })}
    </Box>
  );
});

/* ─── Message list item ─────────────────────────────────────────────────── */

function SharedContact({ text }: { text: string }) {
  return <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
    <ContactPageOutlinedIcon color="primary" />
    <Box sx={{ minWidth: 0 }}><Typography variant="caption" color="text.secondary">Kartu kontak</Typography>
      <Typography variant="body2" sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{text}</Typography></Box>
  </Stack>;
}

// Older group events saved only this one-line label. A label alone never
// grants access to media, and never implies the file was forwarded.
function legacyGroupDocument(text: string) {
  return /^📄 ([^/\\\r\n]{1,240}\.[a-z0-9]{1,10})$/i.exec(text)?.[1];
}

const MessageBlock = memo(function MessageBlock({
  m: original,
  selecting,
  agentId,
  mediaToken,
  inboundQuote,
  outboundQuote,
  onReply,
  onNavigateReply,
  onRevoke,
  onReact,
  onVision,
  compacted,
}: {
  m: ChatMsg;
  selecting: boolean;
  agentId: number;
  mediaToken: string;
  compacted?: boolean;
  inboundQuote: ReplyPreview | null;
  outboundQuote: ReplyPreview | null;
  onReply: (id: string, text: string) => void;
  onNavigateReply: (id: string) => void;
  onRevoke: (msgId: string) => void;
  onReact: (msgId: string, emoji: string) => void;
  onVision: (m: ChatMsg) => void;
}) {
  const WA = useInboxPalette();
  const inboundActions = messageActions(original, 'left');
  const outboundActions = messageActions(original, 'right');
  const myReaction = original.reactions?.find((reaction) => reaction.mine)?.emoji;
  const outgoingMedia = isOutgoingHistoryMessage(original);
  const isGroup = original.sender.endsWith('@g.us');
  const participantPhone = participantPhoneFor(original);
  const author = isGroup ? (original.participant_name || (participantPhone ? `+${participantPhone}` : 'Anggota grup')) : undefined;
  let rawMessage = (original.message || '').trim();
  if (isGroup && original.media_type !== 'system') {
    // Legacy group text included a known author prefix. Never split arbitrary
    // colons in customer text or infer a profile name from message content.
    for (const label of [original.participant_name, participantPhone && `+${participantPhone}`]) {
      if (label && rawMessage.startsWith(`${label}: `)) { rawMessage = rawMessage.slice(label.length + 2); break; }
    }
  }
  let rawReply = (original.reply || '').trim();
  const legacy = isGroup && !original.media_type && !original.revoked && legacyGroupDocument(outgoingMedia ? rawReply : rawMessage);
  const m = legacy ? { ...original, media_type: 'document', file_name: legacy, media_downloadable: false } : original;
  if (m.media_type === 'document') {
    const label = m.file_name || 'Dokumen';
    const text = outgoingMedia ? rawReply : rawMessage;
    if (text === `📄 ${label}` || text === `📎 ${label}`) {
      if (outgoingMedia) rawReply = '';
      else rawMessage = '';
    }
  }
  if (m.media_type === 'audio' && ['🎵 Audio', '🎤 Pesan suara', '🎤 Voice note'].includes(rawReply)) rawReply = '';
  if (m.media_type === 'audio' && ['🎵 Audio', '🎤 Pesan suara', '🎤 Voice note'].includes(rawMessage)) rawMessage = '';
  if (m.media_type === 'sticker') {
    const placeholder = /^(?:🌟\s*)?(?:Stiker|\[sticker\])$/i;
    if (placeholder.test(rawMessage)) rawMessage = '';
    if (outgoingMedia && placeholder.test(rawReply)) rawReply = '';
  }
  const messageBody = cleanHistoryMediaText(rawMessage)
    || (!m.media_type && historyMediaPrefix.test(rawMessage) ? rawMessage : '');
  const replyBody = cleanHistoryMediaText(rawReply)
    || (!m.media_type && historyMediaPrefix.test(rawReply) ? rawReply : '');
  const mentions = isGroup ? m.mention_names : undefined;
  const visibleMessage = displayMentions(messageBody, mentions);
  const visibleReply = displayMentions(replyBody, mentions);
  const hasDownloadableAttachment = (
    m.media_type === 'image'
    || m.media_type === 'sticker'
    || m.media_type === 'video'
    || m.media_type === 'audio'
    || m.media_type === 'document'
  );
  const openInboundQuote = inboundQuote
    ? () => onNavigateReply(
      inboundQuote.localId
        ? `local:${inboundQuote.localId}`
        : (inboundQuote.id || m.reply_to || ''),
    )
    : undefined;
  const openOutboundQuote = outboundQuote
    ? () => onNavigateReply(
      outboundQuote.localId
        ? `local:${outboundQuote.localId}`
        : (outboundQuote.id || m.reply_to || ''),
    )
    : undefined;

  if (m.media_type === 'system') {
    return (
      <Box data-message-id={m.wa_msg_id || String(m.id)} data-wa-msg-id={m.wa_msg_id || ''} data-local-message-id={String(m.id)} sx={{ display: 'flex', justifyContent: 'center', px: 2, py: 1.25 }}>
        <Box data-group-activity sx={{ display: 'flex', gap: 0.75, alignItems: 'center', maxWidth: '100%', px: 1.5, py: 0.75, bgcolor: WA.dayChipBg, border: '1px solid', borderColor: WA.border, color: WA.meta, borderRadius: '8px', boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)' }}>
          <InfoOutlinedIcon sx={{ fontSize: 15, flexShrink: 0 }} />
          <Typography sx={{ fontSize: 12.5, lineHeight: 1.4, overflowWrap: 'anywhere', minWidth: 0 }}>{m.message || m.reply}</Typography>
          <Typography component="time" sx={{ fontSize: 10.5, whiteSpace: 'nowrap', flexShrink: 0 }}>{fmtTime(m.created_at)}</Typography>
        </Box>
      </Box>
    );
  }

  return (
    <Box
      data-message-id={m.wa_msg_id || String(m.id)}
      data-wa-msg-id={m.wa_msg_id || ''}
      data-local-message-id={String(m.id)}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        pt: compacted ? 0.25 : 0.75,
        pb: 0.25,
        px: selecting ? 0 : { xs: 2.25, sm: 3, lg: 4 },
        borderRadius: selecting ? 0 : 1,
      }}
    >
      {m.media_type === 'call' && <CallMessage message={m} time={fmtTime(m.created_at)} />}
      {m.media_type !== 'call' && (m.message || (m.media_type && !outgoingMedia)) && (
        <Bubble
          message={m}
          side="left"
          compacted={compacted}
          name={author}
          media={hasDownloadableAttachment && !outgoingMedia && !m.revoked}
          onAnalyze={(m.media_type === 'image' || m.media_type === 'sticker') && m.media_available && !outgoingMedia && !m.revoked ? () => onVision(m) : undefined}
          analysisLabel={m.image_analysis ? 'Analisis ulang' : 'Analisis gambar'}
          time={fmtTime(m.created_at)}
          replyPreview={inboundQuote}
          agentId={agentId}
          mediaToken={mediaToken}
          onOpenReply={openInboundQuote}
          onReply={inboundActions.canReply ? () => onReply(m.wa_msg_id!, visibleMessage || mediaPreviewLabel(m)) : undefined}
          onReact={inboundActions.canReact ? (emoji) => onReact(m.wa_msg_id!, emoji) : undefined}
          myReaction={myReaction}
          copyText={!m.revoked && m.media_type !== 'view_once' ? visibleMessage : undefined}
          replyUnavailable={!m.revoked && !inboundActions.canReply ? 'Sinkronkan riwayat untuk melengkapi identitas pesan ini.' : undefined}
          reactions={m.reactions}
        >
          {m.revoked ? (
            <Typography sx={{ fontStyle: 'italic', color: WA.meta, fontSize: 13 }}>Pesan ini dihapus</Typography>
          ) : m.media_type === 'poll' && !outgoingMedia ? <InboxPollBubble agentId={agentId} message={m} token={mediaToken} /> : m.media_type === 'view_once' ? <ViewOnceNotice text={visibleMessage} /> : (
            <>
              {m.ad_referral && !m.from_human && <AdMessageSource ad={m.ad_referral} />}
              {hasDownloadableAttachment && !outgoingMedia && <InboxAttachment agentId={agentId} m={m} token={mediaToken} />}
              {m.media_type === 'contact' && !outgoingMedia && <SharedContact text={visibleMessage} />}
              {visibleMessage && (m.media_type !== 'contact' || outgoingMedia) && (
                <Box data-inbox-text sx={{ mt: hasDownloadableAttachment ? 0.5 : 0, px: hasDownloadableAttachment ? 0.75 : 0, fontSize: 'inherit', lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>
                  {!m.link_preview_disabled && <LinkPreviewCard agentId={agentId} text={messageBody} />}
                  <LinkifiedText text={messageBody} mentions={mentions} />
                </Box>
              )}
              {m.image_analysis && (
                <Box
                  sx={{
                    mt: 0.75,
                    p: 0.75,
                    borderRadius: 1,
                    bgcolor: m.image_analysis_status === 'completed' ? alpha(WA.green, 0.08) : alpha('#ed6c02', 0.08),
                    border: '1px solid',
                    borderColor: m.image_analysis_status === 'completed' ? alpha(WA.green, 0.25) : alpha('#ed6c02', 0.25),
                  }}
                >
                  <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', mb: 0.3 }}>
                    <SmartToyIcon sx={{ fontSize: 13, color: WA.greenDark }} />
                    <Typography sx={{ fontSize: 11, fontWeight: 700 }}>Analisis gambar</Typography>
                  </Stack>
                  <Typography sx={{ fontSize: 12, lineHeight: 1.4 }}>{m.image_analysis}</Typography>
                </Box>
              )}

              {m.media_read_summary && (
                <Box sx={{ mt: 0.75, p: 1, borderRadius: 1, bgcolor: alpha(m.media_read_status === 'completed' ? WA.green : '#ed6c02', 0.08) }}>
                  <Typography sx={{ fontSize: 11, fontWeight: 700, mb: 0.3 }}>{m.media_type === 'audio' || m.media_read_model === 'whisper-small-q5_1' ? 'Transkrip suara' : m.media_type === 'video' || m.media_read_model?.endsWith(' + local-media') ? 'Pembacaan video' : 'Pembacaan dokumen'}</Typography>
                  <Typography sx={{ fontSize: 12, lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>{m.media_read_summary}</Typography>
                  {m.media_read_note && <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.5 }}>{m.media_read_note}</Typography>}
                </Box>
              )}

            </>
          )}
        </Bubble>
      )}

      {m.media_type !== 'call' && (m.reply || (m.media_type && outgoingMedia)) && (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
          <Bubble
            message={m}
            side="right"
            compacted={compacted && !m.message}
            group={isGroup}
            name={isGroup && m.media_type !== 'document' ? 'Anda' : undefined}
            media={hasDownloadableAttachment && outgoingMedia && !m.revoked}
            tag={m.from_human ? 'CS' : 'Bot'}
            time={fmtTime(m.created_at)}
            deliveryStatus={!m.revoked && !m.message ? (m.delivery_status || 'unknown') : undefined}
            reactions={m.reactions}
            replyPreview={outboundQuote}
            agentId={agentId}
            mediaToken={mediaToken}
            onOpenReply={openOutboundQuote}
            onReply={outboundActions.canReply ? () => onReply(m.wa_msg_id!, visibleReply || mediaPreviewLabel(m)) : undefined}
            onReact={outboundActions.canReact ? (emoji) => onReact(m.wa_msg_id!, emoji) : undefined}
            myReaction={myReaction}
            onRevoke={outboundActions.canRevoke ? () => onRevoke(m.wa_msg_id!) : undefined}
            copyText={!m.revoked && m.media_type !== 'view_once' ? visibleReply : undefined}
            replyUnavailable={!m.revoked && !outboundActions.canReply ? 'Balasan tersedia setelah pesan terkirim dan ID WhatsApp tercatat.' : undefined}
          >
            {m.revoked ? (
              <Typography sx={{ fontStyle: 'italic', color: WA.meta, fontSize: 13 }}>Pesan ini dihapus</Typography>
            ) : m.media_type === 'poll' && outgoingMedia ? <InboxPollBubble agentId={agentId} message={m} token={mediaToken} /> : m.media_type === 'view_once' ? <ViewOnceNotice text={visibleReply} outgoing /> : (
              <>
                {hasDownloadableAttachment && outgoingMedia && <InboxAttachment agentId={agentId} m={m} token={mediaToken} />}
                {m.media_type === 'contact' && outgoingMedia && <SharedContact text={visibleReply} />}
                {visibleReply && (m.media_type !== 'contact' || !outgoingMedia) && (
                  <Box data-inbox-text sx={{ whiteSpace: 'pre-wrap', mt: hasDownloadableAttachment ? 0.5 : 0, px: hasDownloadableAttachment ? 0.75 : 0 }}>
                    {!m.link_preview_disabled && <LinkPreviewCard agentId={agentId} text={replyBody} />}
                    <LinkifiedText text={replyBody} mentions={mentions} />
                  </Box>
                )}
              </>
            )}
          </Bubble>

        </Box>
      )}
    </Box>
  );
});

/* ─── Message thread (memo) — tidak ikut re-render saat mengetik ───────── */

const MessageThread = memo(function MessageThread({
  messages,
  groupIntro,
  selecting,
  agentId,
  mediaToken,
  resolveReplyPreview,
  onReply,
  onNavigateReply,
  onRevoke,
  onReact,
  onVision,
  showTyping,
  chatRef,
  bottomRef,
  onScrollPosition,
  onUserScrollStart,
  hasOlder,
  onLoadOlder,
  loadingOlder,
  revealMessageRef,
}: {
  messages: ChatMsg[];
  groupIntro?: GroupIntroProps;
  selecting: boolean;
  agentId: number;
  mediaToken: string;
  resolveReplyPreview: (replyTo?: string, replyText?: string) => ReplyPreview | null;
  onReply: (id: string, text: string) => void;
  onNavigateReply: (id: string) => void;
  onRevoke: (msgId: string) => void;
  onReact: (msgId: string, emoji: string) => void;
  onVision: (m: ChatMsg) => void;
  showTyping: boolean;
  chatRef: RefObject<HTMLDivElement | null>;
  bottomRef: RefObject<HTMLDivElement | null>;
  onScrollPosition: () => void;
  onUserScrollStart: () => void;
  hasOlder: boolean;
  onLoadOlder: () => void;
  loadingOlder: boolean;
  revealMessageRef: RefObject<(id: string) => boolean>;
}) {
  'use no memo';
  const WA = useInboxPalette();
  useEffect(() => {
    sampleInboxComponentCommit('MessageThread', {
      message_count: messages.length,
      show_typing: showTyping,
    });
  });

  // Identitas kanonik adalah stanza ID WhatsApp. Data lama tanpa stanza ID hanya
  // boleh dideduplikasi lewat primary key lokal yang sama. Jangan pernah menebak
  // duplikat dari isi/jenis/waktu karena dua stiker atau teks sama tetap dua pesan.
  const visibleMessages = useMemo(() => {
    type CanonicalMessage = { message: ChatMsg; firstIndex: number };
    const byIdentity = new Map<string, CanonicalMessage>();
    const richness = (message: ChatMsg) =>
      (message.media_available ? 16 : 0)
      + (message.media_downloadable ? 8 : 0)
      + (message.media_type ? 4 : 0)
      + (cleanHistoryMediaText(message.message) ? 2 : 0)
      + (cleanHistoryMediaText(message.reply) ? 2 : 0)
      + (message.reply_to ? 1 : 0)
      + (message.revoked ? 32 : 0);

    messages.forEach((message, index) => {
      const waID = (message.wa_msg_id || '').trim();
      const identity = waID ? `wa:${waID}` : `local:${message.id}`;
      const current = byIdentity.get(identity);
      if (!current) {
        byIdentity.set(identity, { message, firstIndex: index });
        return;
      }

      const preferred = richness(message) >= richness(current.message) ? message : current.message;
      const other = preferred === message ? current.message : message;
      byIdentity.set(identity, {
        firstIndex: current.firstIndex,
        message: {
          ...other,
          ...preferred,
          message: preferred.message || other.message,
          reply: preferred.reply || other.reply,
          media_type: preferred.media_type || other.media_type,
          file_name: preferred.file_name || other.file_name,
          mimetype: preferred.mimetype || other.mimetype,
          reply_to: preferred.reply_to || other.reply_to,
          reply_text: preferred.reply_text || other.reply_text,
          media_available: Boolean(preferred.media_available || other.media_available),
          media_downloadable: Boolean(preferred.media_downloadable || other.media_downloadable),
          revoked: Boolean(preferred.revoked || other.revoked),
        },
      });
    });

    const entries = Array.from(byIdentity.values());
    // Fast path: pages arrive chronologically, so a full sort on every poll
    // is wasted work on long histories. Only sort when order is actually off.
    let ordered = true;
    for (let i = 1; i < entries.length; i++) {
      const prevTime = parseMsgDate(entries[i - 1].message.created_at)?.getTime();
      const curTime = parseMsgDate(entries[i].message.created_at)?.getTime();
      if (prevTime !== undefined && curTime !== undefined && curTime < prevTime) { ordered = false; break; }
      if (prevTime === undefined && curTime !== undefined) { ordered = false; break; }
    }
    if (ordered) return entries.map((entry) => entry.message);
    return entries
      .sort((left, right) => {
        const leftTime = parseMsgDate(left.message.created_at)?.getTime();
        const rightTime = parseMsgDate(right.message.created_at)?.getTime();
        if (leftTime !== undefined && rightTime !== undefined && leftTime !== rightTime) {
          return leftTime - rightTime;
        }
        if (leftTime !== undefined && rightTime === undefined) return -1;
        if (leftTime === undefined && rightTime !== undefined) return 1;
        if (left.message.id !== right.message.id) return left.message.id - right.message.id;
        return left.firstIndex - right.firstIndex;
      })
      .map((entry) => entry.message);
  }, [messages]);

  // Group consecutive messages from the same side (WA-style) — hanya burst singkat.
  // Jangan compact lintas hari; window 90s (bukan 5 menit) biar bubble tidak mepet.
  const compactedFlags = useMemo(() => {
    const flags = new Array(visibleMessages.length).fill(false);
    const isOutbound = isOutgoingHistoryMessage;
    for (let i = 1; i < visibleMessages.length; i++) {
      const prev = visibleMessages[i - 1];
      const cur = visibleMessages[i];
      if (dayKey(prev.created_at) !== dayKey(cur.created_at)) continue;
      if (['call', 'system'].includes(prev.media_type) || ['call', 'system'].includes(cur.media_type) || isOutbound(prev) !== isOutbound(cur)) continue;
      if (cur.sender.endsWith('@g.us') && !isOutbound(cur) && (!cur.participant_jid || prev.participant_jid !== cur.participant_jid)) continue;
      const prevTime = new Date(prev.created_at || '').getTime();
      const curTime = new Date(cur.created_at || '').getTime();
      if (Number.isFinite(prevTime) && Number.isFinite(curTime) && Math.abs(curTime - prevTime) < 90_000) {
        flags[i] = true;
      }
    }
    return flags;
  }, [visibleMessages]);

  // Virtualize early: DOM stays ~viewport-sized even with thousands of
  // messages, so long histories scroll at 60fps without mounting every bubble.
  const virtualized = visibleMessages.length > 80;
  // This component opts out of compiler memoization above; the virtualizer must stay mutable.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: visibleMessages.length,
    getScrollElement: () => chatRef.current,
    estimateSize: () => 96,
    getItemKey: index => visibleMessages[index].wa_msg_id || visibleMessages[index].id,
    overscan: 8,
    enabled: virtualized,
    // Measure on animation frames and auto-correct scroll when a bubble
    // above the viewport changes height (image finishes loading), so the
    // reading position never jumps. Follow appends only while at the end.
    useAnimationFrameWithResizeObserver: true,
    followOnAppend: true,
    scrollEndThreshold: 40,
  });
  useEffect(() => {
    revealMessageRef.current = id => {
      const index = visibleMessages.findIndex(m => id.startsWith('local:') ? `local:${m.id}` === id : m.wa_msg_id === id);
      if (!virtualized || index < 0) return false;
      virtualizer.scrollToIndex(index, { align: 'center' });
      return true;
    };
    return () => { revealMessageRef.current = () => false; };
  }, [revealMessageRef, visibleMessages, virtualized, virtualizer]);
  const renderedItems = virtualized ? virtualizer.getVirtualItems() : visibleMessages.map((m, index) => ({ index, key: m.id, start: 0 }));

  return (
    <Box
      ref={chatRef}
      data-inbox-timeline
      data-virtualized={virtualized || undefined}
      onScroll={onScrollPosition}
      onWheel={onUserScrollStart}
      onTouchStart={onUserScrollStart}
      onPointerDown={onUserScrollStart}
      sx={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        containerType: 'inline-size',
        // Virtual rows are transformed. Raise the hovered row above the adjacent message.
        '& [data-index]:has([data-message-toolbar])': { zIndex: 2 },
        py: { xs: 1.5, md: 2 },
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        overscrollBehavior: 'contain',
        overflowAnchor: 'none',
        scrollbarGutter: 'stable',
        touchAction: 'pan-y',
        WebkitOverflowScrolling: 'touch',
        scrollPaddingTop: 8,
        scrollbarWidth: 'thin',
        scrollbarColor: `${WA.border} transparent`,
        '&::-webkit-scrollbar': { width: 6 },
        '&::-webkit-scrollbar-thumb': { bgcolor: WA.border, borderRadius: 3 },
        '&::-webkit-scrollbar-track': { bgcolor: 'transparent' },
      }}
    >
      {(hasOlder || loadingOlder) && (
        <Box
          aria-live="polite"
          sx={{
            width: '100%',
            maxWidth: 860,
            minHeight: 28,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 0.75,
            px: 2,
            pb: 1,
            color: WA.meta,
          }}
        >
          {loadingOlder && <CircularProgress size={13} sx={{ color: WA.green }} />}
          <Button size="small" disabled={loadingOlder} onClick={onLoadOlder}
            sx={{ color: WA.greenDark, bgcolor: WA.dayChipBg, borderRadius: '20px', px: 2, minHeight: 30,
              boxShadow: '0 1px 2px #0001', '&:hover': { bgcolor: WA.listHover } }}>
            {loadingOlder ? 'Memuat…' : 'Muat pesan sebelumnya'}
          </Button>
        </Box>
      )}
      <Box sx={{ width: '100%', maxWidth: selecting || groupIntro ? '100%' : 860,
        ...(groupIntro && { mt: !hasOlder && !loadingOlder ? 'auto' : 0, flexShrink: 0 }),
        ...(virtualized && { height: virtualizer.getTotalSize(), position: 'relative', flexShrink: 0 }) }}>
      {renderedItems.map(item => {
        const idx = item.index;
        const m = visibleMessages[idx];
        const prev = idx > 0 ? visibleMessages[idx - 1] : null;
        const intro = idx === 0 && !hasOlder && !loadingOlder ? groupIntro : undefined;
        const creation = intro && m.media_type === 'system' && / membuat grup(?: "|$)/.test(m.message);
        const curDay = dayKey(m.created_at);
        const showDayChip = Boolean(curDay && (!prev || dayKey(prev.created_at) !== curDay));
        const dayLabel = showDayChip ? fmtDayChip(m.created_at) : '';
        // Preview dihitung di thread. MessageBlock tanpa quote menerima `null`
        // yang stabil, sehingga penambahan satu bubble tidak merender ulang
        // ratusan bubble lama hanya karena fungsi lookup berubah identitas.
        const inboundQuote = !isOutgoingHistoryMessage(m)
          ? resolveReplyPreview(m.reply_to, m.reply_text)
          : null;
        const outboundQuote = isOutgoingHistoryMessage(m)
          ? resolveReplyPreview(m.reply_to, m.reply_text)
          : null;
        return (
          <Box key={item.key} data-index={idx} ref={virtualized ? virtualizer.measureElement : undefined} sx={virtualized ? { position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${item.start}px)`, willChange: 'transform' } : undefined}>
            {showDayChip && dayLabel && (
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'center',
                  pt: 2,
                  pb: 1,
                  px: { xs: 1.5, sm: 2 },
                }}
              >
                <Box
                  component="span"
                  sx={{
                    px: 1.25,
                    py: 0.5,
                    borderRadius: '6px',
                    bgcolor: WA.dayChipBg,
                    border: '1px solid',
                    borderColor: WA.border,
                    color: WA.meta,
                    fontSize: 12,
                    fontWeight: 600,
                    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
                    userSelect: 'none',
                  }}
                >
                  {dayLabel}
                </Box>
              </Box>
            )}
            {intro && <Box {...(creation ? { 'data-local-message-id': m.id, 'data-wa-msg-id': m.wa_msg_id } : {})}>
              <GroupIntroCard key={intro.group} {...intro} activity={creation ? m.message : undefined} />
            </Box>}
            {!creation && <MessageBlock
              m={m}
              selecting={selecting}
              agentId={agentId}
              mediaToken={mediaToken}
              inboundQuote={inboundQuote}
              outboundQuote={outboundQuote}
              onReply={onReply}
              onNavigateReply={onNavigateReply}
              onRevoke={onRevoke}
              onReact={onReact}
              onVision={onVision}
              compacted={compactedFlags[idx]}
            />}
          </Box>
        );
      })}
      </Box>
      {showTyping && (
        <Box data-thread-typing sx={{ width: '100%', maxWidth: 860, px: { xs: 1.5, sm: 2 } }}>
          <TypingIndicator />
        </Box>
      )}
      <div ref={bottomRef} />
    </Box>
  );
});

/* ─── Composer (state teks lokal) — mengetik tidak re-render daftar chat ─ */

const ChatComposer = memo(function ChatComposer({
  agentId,
  canManageInbox,
  canSchedule,
  openSchedule,
  allowAI,
  sender,
  drafts,
  receipts,
  mentionDrafts,
  dismissedLinks,
  recentStickers,
  selectedName,
  onRetryConnection,
  sendUnavailable,
  replyTo,
  onClearReply,
  onSend,
  dropTargetRef,
  onInputNode,
}: {
  agentId: number;
  canManageInbox: boolean;
  canSchedule: boolean;
  openSchedule: RefObject<(() => void) | null>;
  allowAI: boolean;
  sender: string;
  drafts: Map<string, string>;
  receipts: InboxAttempts;
  mentionDrafts: Map<string, MentionDraft>;
  dismissedLinks: Map<string, string>;
  recentStickers: File[];
  selectedName?: string;
  sendUnavailable: string;
  onRetryConnection: () => void;
  replyTo: { id: string; text: string; author?: string } | null;
  onClearReply: () => void;
  onSend: (payload: {
    text: string;
    file: File | null;
    contact?: ContactCard;
    voiceNote?: boolean;
    sticker?: 'custom' | 'preset';
    viewOnce?: boolean;
    audioSeconds?: number;
    disableLinkPreview?: boolean;
    mentions?: string[];
    replyTo: { id: string; text: string; author?: string } | null;
  }) => Promise<void>;
  dropTargetRef: RefObject<HTMLDivElement | null>;
  onInputNode: (node: HTMLTextAreaElement | null) => void;
}) {
  const WA = useInboxPalette();
  // Draft disimpan di ref/uncontrolled textarea: karakter biasa tidak memicu
  // render React. State hanya berubah saat transisi kosong <-> berisi agar
  // tombol Kirim dapat diperbarui.
  const [initialDraft] = useState(() => drafts.get(sender) || '');
  const { url: draftLink, update: updateDraftLink, dismiss: dismissDraftLink } = useDraftLink(sender, initialDraft, dismissedLinks);
  const [hasText, setHasText] = useState(Boolean(initialDraft.trim()));
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [selectedFile, setSelectedFile] = useState<number | null>(null);
  const attachment = attachments.find(entry => entry.id === selectedFile) ?? attachments[0];
  const captions = useRef(new Map<number, string>());
  const attachmentSeq = useRef(0);
  const queueRef = useRef<ComposerAttachment[]>([]);
  const sendCurrent = useRef(onSend);
  useLayoutEffect(() => { sendCurrent.current = onSend; }, [onSend]);
  const [dragActive, setDragActive] = useState(false);
  const [dragHint, setDragHint] = useState('Gambar, video, atau dokumen');
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [attachAnchor, setAttachAnchor] = useState<HTMLElement | null>(null);
  const [interactiveOpen, setInteractiveOpen] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState<string | null>(null);
  const [extra, setExtra] = useState<'location' | 'poll' | null>(null);
  const [sharingContact, setSharingContact] = useState(false);
  const [stickersOpen, setStickersOpen] = useState(false);
  const [emojiAnchor, setEmojiAnchor] = useState<HTMLElement | null>(null);
  const closePicker = useCallback(() => setEmojiAnchor(null), []);
  usePreviewEscape(closePicker, !emojiAnchor);
  const fileInput = useRef<HTMLInputElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const captionInput = useRef<HTMLTextAreaElement>(null);
  const resizeFrame = useRef(0);
  const resizeDraft = useCallback(() => {
    if (resizeFrame.current) return;
    resizeFrame.current = requestAnimationFrame(() => {
      resizeFrame.current = 0;
      for (const input of [messageInput.current, captionInput.current]) {
        if (!input || !input.isConnected) continue;
        input.style.height = '42px';
        input.style.height = `${Math.min(132, Math.max(42, input.scrollHeight))}px`;
      }
    });
  }, []);
  useEffect(() => {
    resizeDraft();
    let previousWidth = 0;
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width || 0;
      if (width !== previousWidth) { previousWidth = width; resizeDraft(); }
    });
    if (messageInput.current) observer.observe(messageInput.current);
    return () => { observer.disconnect(); cancelAnimationFrame(resizeFrame.current); resizeFrame.current = 0; };
  }, [resizeDraft, sender, attachment]);

  const draftRef = useRef(initialDraft);
  const draftRevision = useRef(0);
  const hasTextRef = useRef(hasText);
  const dragDepth = useRef(0);
  const typingActive = useRef(false);
  const typingNotifiedAt = useRef(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingDeadline = useRef(0);
  const activityOwner = inboxOwner(useQueryClient(), agentId);
  const typingRequest = useRef<AbortController | null>(null);
  const senderRef = useRef(sender);
  const file = attachment?.file || null;

  useEffect(() => {
    if (replyTo) messageInput.current?.focus();
  }, [replyTo]);

  useEffect(() => {
    sampleInboxComponentCommit('ChatComposer', {
      has_text: hasText,
      sending,
      has_attachment: Boolean(attachment),
    });
  });

  const bindCaptionInput = useCallback((node: HTMLTextAreaElement | null) => {
    captionInput.current = node;
    if (node && attachment) {
      node.value = attachment.usesDraft ? draftRef.current : captions.current.get(attachment.id) || '';
      node.setSelectionRange(node.value.length, node.value.length);
      resizeDraft();
    }
  }, [attachment, resizeDraft]);

  const pickFiles = (accept = FILE_ACCEPT) => {
    if (!fileInput.current) return;
    fileInput.current.accept = accept;
    fileInput.current.click();
  };

  const bindMessageInput = useCallback((node: HTMLTextAreaElement | null) => {
    messageInput.current = node;
    onInputNode(node);
  }, [onInputNode]);

  const syncDraftAvailability = useCallback((value: string) => {
    const available = Boolean(value.trim());
    if (mentionDrafts.has(sender)) {
      const next = editMentionDraft(mentionDrafts.get(sender), value);
      if (next) mentionDrafts.set(sender, next);
      else mentionDrafts.delete(sender);
    }
    if (available) drafts.set(sender, value);
    else drafts.delete(sender);
    updateDraftLink(value);
    if (hasTextRef.current === available) return;
    hasTextRef.current = available;
    setHasText(available);
  }, [drafts, mentionDrafts, sender, updateDraftLink]);

  const writeDraftValue = useCallback((nextValue: string) => {
    const value = nextValue.slice(0, MAX_COMPOSER_TEXT_LENGTH);
    draftRef.current = value;
    draftRevision.current += 1;
    if (messageInput.current && messageInput.current.value !== value) {
      messageInput.current.value = value;
    }
    if (captionInput.current && captionInput.current.value !== value) {
      captionInput.current.value = value;
    }
    syncDraftAvailability(value);
    resizeDraft();
  }, [syncDraftAvailability, resizeDraft]);

  const sendTypingPresence = useCallback((to: string, active: boolean, recording = false) => {
    if (!to) return;
    // Hanya satu request presence boleh hidup. Request lama dibatalkan supaya
    // koneksi lambat tidak menumpuk ketika operator berpindah fokus/chat.
    typingRequest.current?.abort();
    const controller = new AbortController();
    typingRequest.current = controller;
    const requestStartedAt = window.performance.now();
    inboxDebugLog('composer.presence.start', { active });
    void postAgentTyping(agentId, to, active, controller.signal, recording, activityOwner).finally(() => {
      inboxDebugLog('composer.presence.finish', {
        active,
        aborted: controller.signal.aborted,
        duration_ms: Math.round(window.performance.now() - requestStartedAt),
      });
      if (typingRequest.current === controller) typingRequest.current = null;
    });
  }, [agentId, activityOwner]);

  const removeAttachment = useCallback((item?: ComposerAttachment) => {
    const previous = queueRef.current;
    const next = item ? previous.filter(entry => entry !== item) : [];
    for (const entry of previous) {
      if (item && entry !== item) continue;
      if (entry.previewURL) URL.revokeObjectURL(entry.previewURL);
      captions.current.delete(entry.id);
    }
    queueRef.current = next;
    setAttachments(next);
    setSelectedFile(current => current === item?.id || !item ? null : current);
    if (!next.length) {
      setEmojiAnchor(null);
      window.requestAnimationFrame(() => messageInput.current?.focus({ preventScroll: true }));
    }
  }, []);

  const toggleViewOnce = () => {
    if (!attachment || sendingRef.current || !['image', 'video'].includes(attachment.kind)) return;
    // Keep the private caption in this attachment only. Cancelling it must
    // never turn that caption into a normal text draft.
    if (attachment.usesDraft) {
      captions.current.set(attachment.id, draftRef.current);
      writeDraftValue('');
    }
    queueRef.current = queueRef.current.map(entry => entry === attachment
      ? { ...entry, viewOnce: !entry.viewOnce, usesDraft: false } : entry);
    setAttachments(queueRef.current);
    requestAnimationFrame(() => captionInput.current?.focus({ preventScroll: true }));
  };

  const acceptAttachments = useCallback((files: File[], voiceSeconds?: number): boolean => {
    if (!files.length || sendingRef.current) return false;
    const normalized = files.map(normalizeComposerFile);
    for (const candidate of normalized) {
      const sizeError = attachmentError(candidate);
      if (sizeError || !composerFileAllowed(candidate)) {
        swalToast(sizeError || 'Pilih foto, video, audio, atau dokumen yang didukung.', 'error');
        return false;
      }
    }
    const extra = normalized.map((file, index): ComposerAttachment => {
      const kind = composerAttachmentKind(file);
      return {
        id: ++attachmentSeq.current, file, kind,
        previewURL: kind === 'document' ? '' : URL.createObjectURL(file),
        voiceNote: voiceSeconds !== undefined, audioSeconds: voiceSeconds,
        usesDraft: !queueRef.current.length && index === 0 && kind !== 'audio',
      };
    });
    queueRef.current = [...queueRef.current, ...extra];
    setAttachments(queueRef.current);
    setSelectedFile(extra[0].id);
    return true;
  }, []);

  useEffect(() => {
    const mountedSender = sender;
    inboxDebugLog('composer.mount', {
      agent_id: agentId,
      sender_kind: sender.endsWith('@g.us') ? 'group' : 'customer',
    });
    return () => {
      inboxDebugLog('composer.unmount', {
        agent_id: agentId,
        sender_kind: sender.endsWith('@g.us') ? 'group' : 'customer',
      });
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = null;
      typingRequest.current?.abort();
      typingRequest.current = null;
      if (typingActive.current && mountedSender) {
        // Best effort saat komponen dilepas; tidak menunggu respons jaringan.
        void postAgentTyping(agentId, mountedSender, false, undefined, false, activityOwner);
      }
      typingActive.current = false;
      for (const item of queueRef.current) {
        if (item.previewURL) URL.revokeObjectURL(item.previewURL);
      }
      queueRef.current = [];
    };
  }, [agentId, sender, activityOwner]);

  useEffect(() => {
    const target = dropTargetRef.current;
    if (!target) return undefined;
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types || []).includes('Files');
    const hintFor = (event: DragEvent) => {
      const items = Array.from(event.dataTransfer?.items || []).filter((item) => item.kind === 'file');
      if (!items.length) return 'Gambar, video, atau dokumen';
      const kinds = new Set(items.map((item) => item.type.split('/')[0] || 'file'));
      const count = items.length > 1 ? `${items.length} berkas · ` : '';
      if (kinds.has('image')) return `${count}Lepaskan untuk melihat preview gambar`;
      if (kinds.has('video')) return `${count}Lepaskan untuk melihat preview video`;
      if (kinds.has('audio')) return `${count}Lepaskan untuk melampirkan audio`;
      return `${count}Lepaskan untuk melampirkan berkas`;
    };
    const resetDrag = () => {
      dragDepth.current = 0;
      setDragActive(false);
    };
    const handleDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current += 1;
      setDragHint(hintFor(event));
      setDragActive(true);
    };
    const handleDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const handleDragLeave = (event: DragEvent) => {
      if (dragDepth.current === 0) return;
      event.preventDefault();
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragActive(false);
    };
    const handleDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      resetDrag();
      const files = Array.from(event.dataTransfer?.files || []);
      if (!files.length) return;
      acceptAttachments(files);
    };

    target.addEventListener('dragenter', handleDragEnter);
    target.addEventListener('dragover', handleDragOver);
    target.addEventListener('dragleave', handleDragLeave);
    target.addEventListener('drop', handleDrop);
    window.addEventListener('dragend', resetDrag);
    window.addEventListener('drop', resetDrag);
    return () => {
      target.removeEventListener('dragenter', handleDragEnter);
      target.removeEventListener('dragover', handleDragOver);
      target.removeEventListener('dragleave', handleDragLeave);
      target.removeEventListener('drop', handleDrop);
      window.removeEventListener('dragend', resetDrag);
      window.removeEventListener('drop', resetDrag);
    };
  }, [acceptAttachments, dropTargetRef]);

  const handlePasteFiles = useCallback((event: ReactClipboardEvent) => {
    const files = Array.from(event.clipboardData?.files || []);
    if (!files.length) return;
    event.preventDefault();
    acceptAttachments(files);
  }, [acceptAttachments]);

  const stopTyping = useCallback(() => {
    if (typingTimer.current) {
      clearTimeout(typingTimer.current);
      typingTimer.current = null;
    }
    typingDeadline.current = 0;
    if (typingActive.current) {
      typingActive.current = false;
      sendTypingPresence(senderRef.current, false);
    }
  }, [sendTypingPresence]);

  const recordingRef = useRef(false);
  const signalRecording = useCallback((active: boolean) => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = null;
    typingActive.current = false;
    recordingRef.current = active;
    sendTypingPresence(sender, active, true);
  }, [sendTypingPresence, sender]);

  // Deadline scheduler: keystroke hanya memperpanjang deadline pada ref.
  // Tidak ada clearTimeout/setTimeout baru pada setiap karakter; maksimal satu
  // timer dan satu request presence aktif untuk seluruh burst pengetikan.
  const pulseTyping = useCallback(() => {
    if (recordingRef.current) return;
    const to = senderRef.current;
    if (!to) return;
    const now = window.performance.now();
    typingDeadline.current = now + COMPOSER_TYPING_IDLE_MS;
    // Keep the six-second CS pause alive for a long reply, only on real input.
    if (!typingActive.current || now - typingNotifiedAt.current >= COMPOSER_TYPING_IDLE_MS) {
      typingActive.current = true;
      typingNotifiedAt.current = now;
      sendTypingPresence(to, true);
    }
    if (typingTimer.current) return;

    const finishWhenIdle = () => {
      const remaining = typingDeadline.current - window.performance.now();
      if (remaining > 0) {
        typingTimer.current = setTimeout(finishWhenIdle, Math.max(80, remaining));
        return;
      }
      typingTimer.current = null;
      if (!typingActive.current) return;
      typingActive.current = false;
      sendTypingPresence(senderRef.current, false);
    };
    typingTimer.current = setTimeout(finishWhenIdle, COMPOSER_TYPING_IDLE_MS);
  }, [sendTypingPresence]);

  const handleDraftInput = useCallback((source: HTMLTextAreaElement) => {
    const value = source.value;
    draftRef.current = value;
    draftRevision.current += 1;
    const mirror = source === messageInput.current ? captionInput.current : messageInput.current;
    if (mirror && mirror.value !== value) mirror.value = value;
    syncDraftAvailability(value);
    resizeDraft();
    sampleComposerInput({
      input: source === messageInput.current ? 'message' : 'caption',
      length: value.length,
      has_attachment: Boolean(queueRef.current.length),
      typing_active: typingActive.current,
    });
    pulseTyping();
  }, [pulseTyping, syncDraftAvailability, resizeDraft]);

  const handleTemplatePick = useCallback((body: string, attachment?: File) => {
    const filled = body.replace(/\{nama\}/g, selectedName || 'kak');
    const current = draftRef.current;
    writeDraftValue(current ? `${current} ${filled}` : filled);
    if (attachment) acceptAttachments([attachment]);
  }, [acceptAttachments, selectedName, writeDraftValue]);

  const templates = useInboxTemplates(agentId, canManageInbox);
  const [newTemplate, setNewTemplate] = useState<string | null>(null);
  const mentions = useGroupMentions(agentId, sender, messageInput, mentionDrafts, writeDraftValue);
  const templateShortcuts = useTemplateShortcuts({
    agentId, templates, onAdd: setNewTemplate,
    inputRef: messageInput,
    onPick: (body, templateAttachment, shortcut) => {
      if (draftRef.current !== shortcut.value) return;
      if (templateAttachment && !acceptAttachments([templateAttachment])) return;
      const filled = body.replace(/\{nama\}/g, selectedName || 'kak');
      writeDraftValue(`${shortcut.value.slice(0, shortcut.start)}${filled}${shortcut.value.slice(shortcut.end)}`);
      const revision = draftRevision.current;
      pulseTyping();
      window.requestAnimationFrame(() => {
        if (draftRevision.current !== revision) return;
        const input = templateAttachment ? captionInput.current : messageInput.current;
        const cursor = Math.min(shortcut.start + filled.length, draftRef.current.length);
        input?.focus({ preventScroll: true });
        input?.setSelectionRange(cursor, cursor);
      });
    },
  });

  const insertEmoji = useCallback((emoji: string) => {
    const caption = captionInput.current;
    if (caption) {
      if (caption.value.length + emoji.length > MAX_COMPOSER_TEXT_LENGTH) return;
      caption.setRangeText(emoji, caption.selectionStart, caption.selectionEnd, 'end');
      caption.dispatchEvent(new Event('input', { bubbles: true }));
      setEmojiAnchor(null);
      window.requestAnimationFrame(() => caption.focus());
      return;
    }
    const input = messageInput.current;
    const current = draftRef.current;
    const start = input?.selectionStart ?? current.length;
    const end = input?.selectionEnd ?? start;
    const next = `${current.slice(0, start)}${emoji}${current.slice(end)}`;
    writeDraftValue(next);
    pulseTyping();
    window.requestAnimationFrame(() => {
      const cursor = start + emoji.length;
      input?.focus();
      input?.setSelectionRange(cursor, cursor);
    });
  }, [pulseTyping, writeDraftValue]);

  const showSchedule = useCallback(() => {
    stopTyping();
    setScheduleDraft(draftRef.current);
  }, [stopTyping]);
  useImperativeHandle(openSchedule, () => showSchedule, [showSchedule]);

  const doSend = useCallback(async () => {
    if (sendingRef.current || sendUnavailable) return;
    const sentDraft = draftRef.current;
    const tagged = mentionDrafts.get(sender);
    const omittedLink = dismissedLinks.get(sender);
    const disableLinkPreview = !!omittedLink && omittedLink === firstInboxLink(sentDraft);
    const pending = queueRef.current;
    if (!pending.length && !sentDraft.trim()) return;
    stopTyping();
    setEmojiAnchor(null);
    sendingRef.current = true;
    setSending(true);
    const diagnostics = { text_length: sentDraft.length, has_file: !!pending.length };
    activateInboxDebugWindow('composer.send', {
      sender_kind: sender.endsWith('@g.us') ? 'group' : 'customer', ...diagnostics,
    });
    inboxDebugLog('composer.send.start', diagnostics);
    if (!pending.length) {
      writeDraftValue('');
      window.requestAnimationFrame(() => messageInput.current?.focus({ preventScroll: true }));
    }
    const clearedRevision = draftRevision.current;
    try {
      if (pending.length) {
        // One acknowledged request per file. Stop on error or chat switch.
        // An explicit retry can only see files still in the queue.
        for (const [index, entry] of pending.entries()) {
          if (!queueRef.current.includes(entry)) return;
          setSelectedFile(entry.id);
          const caption = entry.usesDraft ? sentDraft : captions.current.get(entry.id) || '';
          await sendCurrent.current({
            file: entry.file, text: entry.kind === 'audio' ? '' : caption.trim(),
            viewOnce: entry.viewOnce, voiceNote: entry.voiceNote, audioSeconds: entry.audioSeconds,
            replyTo: index === 0 ? replyTo : null,
          });
          if (entry.usesDraft && draftRevision.current === clearedRevision &&
              (messageInput.current || drafts.get(sender) === sentDraft)) writeDraftValue('');
          removeAttachment(entry);
        }
      } else {
        await onSend({ ...mentionPayload(sentDraft, tagged), file: null, replyTo, disableLinkPreview });
      }
      inboxDebugLog('composer.send.success');
    } catch (error) {
      const message = composerSendErrorMessage(error, !!pending.length);
      inboxDebugLog('composer.send.error', { message });
      if (!pending.length && draftRevision.current === clearedRevision && (messageInput.current || !drafts.has(sender))) {
        if (disableLinkPreview) dismissedLinks.set(sender, omittedLink);
        writeDraftValue(sentDraft);
        if (tagged) mentionDrafts.set(sender, tagged);
      }
      swalToast(message, 'error');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }, [drafts, mentionDrafts, dismissedLinks, onSend, removeAttachment, replyTo, sender, sendUnavailable, stopTyping, writeDraftValue]);

  const sendSticker = async (file: File, custom: boolean) => {
    if (sendingRef.current || queueRef.current.length) throw new Error('Selesaikan pengiriman sebelumnya.');
    sendingRef.current = true;
    setSending(true);
    stopTyping();
    try {
      // A sticker has no caption. Leave any draft (including its link preview) intact.
      await sendCurrent.current({ text: '', file, sticker: custom ? 'custom' : 'preset', replyTo });
      setEmojiAnchor(null);
    } catch (err) {
      throw new Error(composerSendErrorMessage(err, true), { cause: err });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const isBusy = sending;
  const canSend = Boolean(file || hasText) && !isBusy && !sendUnavailable;

  const clearConfirmedDraft = (data: RetryPayload) => {
    if (data.to !== sender || data.contact || !messageInput.current || queueRef.current.length) return;
    const text = mentionPayload(draftRef.current, mentionDrafts.get(sender)).text;
    if (text && text === (data.message || data.caption)) writeDraftValue('');
    if (replyTo && data.reply_to === replyTo.id) onClearReply();
  };

  async function retrySubmission(data: RetryPayload, attachment?: File) {
    if (sendingRef.current || sendUnavailable || data.to !== sender || queueRef.current.length) return;
    sendingRef.current = true;
    setSending(true);
    const revision = draftRevision.current;
    try {
      await onSend({
        text: data.message || data.caption || '', file: attachment || null,
        replyTo: data.reply_to ? { id: data.reply_to, text: '' } : null,
        mentions: data.mentions, contact: data.contact, disableLinkPreview: data.disable_link_preview,
        viewOnce: data.view_once, voiceNote: data.voice_note, audioSeconds: data.audio_seconds,
        sticker: data.sticker ? 'custom' : undefined,
      });
      if (revision === draftRevision.current) clearConfirmedDraft(data);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  return (
    <>
      {!file && <DeliveryNotice agentId={agentId} sender={sender} receipts={receipts}
        disabled={!!sendUnavailable || isBusy} retry={retrySubmission} resolved={clearConfirmedDraft}
        notify={message => swalToast(message, 'info')} />}
      {dragActive && (
        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            inset: 0,
            zIndex: 20,
            display: 'grid',
            placeItems: 'center',
            p: 2,
            bgcolor: alpha(WA.chatBg, 0.78),
            pointerEvents: 'none',
          }}
        >
          <Box
            sx={{
              width: '100%',
              maxWidth: 440,
              px: 3,
              py: 3.5,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              bgcolor: WA.panel,
              border: `2px dashed ${WA.green}`,
              borderRadius: '8px',
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.16)',
              animation: 'inboxDropIn 160ms ease-out',
              '@keyframes inboxDropIn': {
                from: { opacity: 0, transform: 'scale(0.98) translateY(4px)' },
                to: { opacity: 1, transform: 'scale(1) translateY(0)' },
              },
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          >
            <Box
              sx={{
                width: 56,
                height: 56,
                mb: 1.5,
                display: 'grid',
                placeItems: 'center',
                borderRadius: '8px',
                bgcolor: alpha(WA.green, 0.12),
                border: '1px solid',
                borderColor: alpha(WA.green, 0.22),
                color: WA.greenDark,
              }}
            >
              <ImageOutlinedIcon sx={{ fontSize: 28 }} />
            </Box>
            <Typography sx={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', color: WA.text, lineHeight: 1.3 }}>
              Lepaskan di sini untuk melampirkan
            </Typography>
            <Typography sx={{ mt: 0.5, fontSize: 13, color: WA.meta, lineHeight: 1.5 }}>
              {dragHint}
            </Typography>
            <Stack direction="row" spacing={0.75} sx={{ mt: 2, flexWrap: 'wrap', justifyContent: 'center', gap: 0.75 }}>
              {['JPG · PNG · WebP', 'Video', 'Dokumen', 'Maks. 64 MB'].map((label) => (
                <Chip
                  key={label}
                  size="small"
                  label={label}
                  sx={{ height: 24, fontSize: 11, fontWeight: 500, bgcolor: WA.panelAlt, color: WA.meta, border: '1px solid', borderColor: WA.border, borderRadius: '6px' }}
                />
              ))}
            </Stack>
          </Box>
        </Box>
      )}

      {attachment && (
        <AttachmentPreview item={attachment} items={attachments} container={dropTargetRef}
          destination={selectedName || (sender.endsWith('@g.us') ? 'Grup WhatsApp' : displayNumber(sender))}
          unavailable={sendUnavailable} onRetry={onRetryConnection} busy={isBusy}
          onClose={() => removeAttachment()} onRemove={() => removeAttachment(attachment)}
          onAdd={() => pickFiles()} onSelect={item => setSelectedFile(item.id)} onSend={() => void doSend()}
          caption={
            <Stack direction="row" sx={{ bgcolor: WA.panel, borderRadius: '26px', px: 1, py: .4, alignItems: 'flex-end', gap: .6 }}>
              <IconButton aria-label="Emoji keterangan" onClick={event => setEmojiAnchor(event.currentTarget)}
                disabled={isBusy} sx={{ color: WA.meta, mb: .15 }}><InsertEmoticonIcon /></IconButton>
              <ComposerTextarea key={attachment.id} ref={bindCaptionInput} autoFocus rows={1}
                maxLength={MAX_COMPOSER_TEXT_LENGTH} aria-label="Caption lampiran" placeholder="Tambahkan keterangan"
                onInput={event => {
                  if (attachment.usesDraft) handleDraftInput(event.currentTarget);
                  else {
                    captions.current.set(attachment.id, event.currentTarget.value);
                    resizeDraft();
                  }
                }}
                onPaste={handlePasteFiles}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void doSend();
                  }
                }}
                onBlur={stopTyping} disabled={isBusy}
                sx={{ minWidth: 0, pr: 1.5, flex: 1, color: WA.text, WebkitTextFillColor: WA.text,
                  '&::placeholder': { color: WA.meta, WebkitTextFillColor: WA.meta } }} />
              {(attachment.kind === 'image' || attachment.kind === 'video') &&
                <Tooltip title={attachment.viewOnce ? 'Nonaktifkan sekali lihat' : 'Sekali lihat'}>
                  <IconButton aria-label="Sekali lihat" aria-pressed={!!attachment.viewOnce} disabled={isBusy}
                    onClick={toggleViewOnce} sx={{ color: attachment.viewOnce ? WA.onGreen : WA.meta,
                      bgcolor: attachment.viewOnce ? WA.green : undefined, mb: .15,
                      '&:hover': { bgcolor: attachment.viewOnce ? WA.greenDark : WA.listHover } }}>
                    <ViewOnceIcon active={attachment.viewOnce} />
                  </IconButton>
                </Tooltip>}
            </Stack>
          }
        />
      )}

      {!file && draftLink && <DraftPreview agentId={agentId} url={draftLink} onDismiss={dismissDraftLink} />}
      {replyTo && (
        <Stack
          direction="row"
          sx={{
            mx: 'auto',
            width: 'calc(100% - 32px)',
            maxWidth: 860,
            mt: 1,
            px: 1.25,
            py: 0.75,
            alignItems: 'center',
            gap: 1,
            bgcolor: WA.composerBg,
            border: '1px solid',
            borderColor: WA.border,
            borderRadius: '8px',
            borderLeft: `3px solid ${WA.green}`,
            boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
          }}
        >
          {/📷|🎥|🎵|🌟|📄|Foto|Video|Audio|Stiker|Dokumen/i.test(replyTo.text) && (
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: 1,
                bgcolor: alpha(WA.green, 0.1),
                color: WA.greenDark,
                display: 'grid',
                placeItems: 'center',
                fontSize: 18,
                flexShrink: 0,
              }}
              aria-hidden
            >
              {/🎥|Video/i.test(replyTo.text) ? '🎥'
                : /🎵|🎤|Audio|suara/i.test(replyTo.text) ? '🎵'
                  : /📄|Dokumen/i.test(replyTo.text) ? '📄'
                    : /🌟|Stiker/i.test(replyTo.text) ? '🌟'
                      : '📷'}
            </Box>
          )}
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: 12, fontWeight: 700, color: WA.greenDark }}>Membalas{replyTo.author ? ` ${replyTo.author}` : ''}</Typography>
            <Typography noWrap sx={{ fontSize: 13, color: WA.meta }}>
              {replyTo.text}
            </Typography>
          </Box>
          <IconButton size="small" onClick={onClearReply} aria-label="Batalkan balasan">
            <CloseIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Stack>
      )}

      <Stack
        direction="row"
        data-inbox-composer
        sx={{
          p: '5px 6px',
          mb: 'max(10px, env(safe-area-inset-bottom))',
          mt: 0.5,
          alignItems: 'center',
          bgcolor: WA.composerBg,
          flexShrink: 0,
          width: { xs: 'calc(100% - 16px)', sm: 'calc(100% - 32px)' },
          maxWidth: 1060,
          borderRadius: '27px',
          boxShadow: '0 1px 5px rgba(11,20,26,.13)',
          mx: 'auto',
          '&:focus-within': { boxShadow: '0 1px 8px rgba(11,20,26,.18)' },
          // Jangan memakai CSS paint containment di sini. Safari/WebKit dapat
          // gagal menginvalidasi layer glyph textarea saat input sangat cepat,
          // sehingga value DOM ada tetapi area composer terlihat kosong.
        }}
      >
        <input
          ref={fileInput}
          type="file"
          accept={FILE_ACCEPT}
          multiple hidden
          onChange={event => {
            acceptAttachments(Array.from(event.target.files || []));
            event.target.value = '';
          }}
        />
        <IconButton
          onClick={e => setAttachAnchor(e.currentTarget)}
          disabled={isBusy}
          title="Lampiran dan kontak"
          aria-label="Lampiran dan kontak" aria-haspopup="menu" aria-expanded={!!attachAnchor}
          sx={{ color: WA.text, flexShrink: 0, height: 40, width: 40, borderRadius: '50% !important' }}
        >
          <AddRoundedIcon sx={{ fontSize: 27, transform: attachAnchor ? 'rotate(45deg)' : undefined, transition: 'transform .15s' }} />
        </IconButton>
        <Menu anchorEl={attachAnchor} open={!!attachAnchor} onClose={() => setAttachAnchor(null)}
          anchorOrigin={{ vertical: 'top', horizontal: 'left' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
          <MenuItem onClick={() => { setAttachAnchor(null); pickFiles('.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip'); }}><ListItemIcon><InsertDriveFileOutlinedIcon sx={{ color: '#a08cf8' }} /></ListItemIcon>Dokumen</MenuItem>
          <MenuItem onClick={() => { setAttachAnchor(null); pickFiles('image/*,video/*'); }}><ListItemIcon><ImageOutlinedIcon sx={{ color: '#478cf7' }} /></ListItemIcon>Foto dan video</MenuItem>
          <MenuItem onClick={() => { setEmojiAnchor(attachAnchor); setStickersOpen(true); setAttachAnchor(null); }}><ListItemIcon><StickerIcon sx={{ color: '#45b39c' }} /></ListItemIcon>Stiker</MenuItem>
          <MenuItem onClick={() => { setAttachAnchor(null); pickFiles(AUDIO_FILE_ACCEPT); }}><ListItemIcon><MusicNoteIcon sx={{ color: '#ec7a42' }} /></ListItemIcon>Audio</MenuItem>
          <MenuItem onClick={() => { setAttachAnchor(null); setSharingContact(true); }}><ListItemIcon><ContactPageOutlinedIcon fontSize="small" /></ListItemIcon>Kartu kontak</MenuItem>
          <MenuItem onClick={() => { setAttachAnchor(null); setExtra('location'); }}><ListItemIcon><LocationIcon fontSize="small" /></ListItemIcon>Lokasi</MenuItem>
          <MenuItem onClick={() => { setAttachAnchor(null); setExtra('poll'); }}><ListItemIcon><PollIcon fontSize="small" /></ListItemIcon>Polling</MenuItem>
          {canSchedule && <MenuItem disabled={!!replyTo || !!sendUnavailable} onClick={() => { setAttachAnchor(null); setInteractiveOpen(true); }}>
            <ListItemIcon><TapIcon fontSize="small" /></ListItemIcon>Pesan interaktif</MenuItem>}
          {canSchedule && <MenuItem disabled={!!replyTo || !!sendUnavailable} onClick={() => { setAttachAnchor(null); showSchedule(); }}>
            <ListItemIcon><ScheduleRounded fontSize="small" /></ListItemIcon>Kirim nanti
          </MenuItem>}
        </Menu>
        {interactiveOpen && canSchedule && <Suspense fallback={<LoadingInboxTool />}><InboxInteractiveDialog agentId={agentId}
          sender={sender} name={selectedName || sender} disabled={sendUnavailable} close={() => setInteractiveOpen(false)} /></Suspense>}
        {scheduleDraft !== null && <Suspense fallback={<LoadingInboxTool />}><InboxScheduleDialog agentId={agentId} sender={sender} name={selectedName || sender}
          initial={scheduleDraft} allowAI={allowAI} canSchedule={canSchedule && !sendUnavailable} close={() => setScheduleDraft(null)}
          onScheduled={text => { if (text === draftRef.current) writeDraftValue(''); }} /></Suspense>}
        {extra && <ExtraMessageDialog agentId={agentId} sender={sender} name={selectedName || sender} kind={extra} disabled={sendUnavailable} close={() => setExtra(null)} />}
        {sharingContact && <InboxContactDialog agentId={agentId} destination={selectedName || sender} sendUnavailable={sendUnavailable}
          onClose={() => setSharingContact(false)} onSend={async card => {
            try { await onSend({ contact: card, text: '', file: null, replyTo }); }
            catch (err) { throw new Error(composerSendErrorMessage(err, false), { cause: err }); }
          }} />}
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center' }}>
          <IconButton
            size="small"
            onClick={event => { setStickersOpen(false); setEmojiAnchor(event.currentTarget); }}
            title="Emoji dan stiker"
            sx={{
              width: 36,
              height: 36,
              minWidth: 36,
              minHeight: 36,
              p: 0,
              display: 'grid',
              placeItems: 'center',
              lineHeight: 0,
              flexShrink: 0,
              color: emojiAnchor ? WA.greenDark : WA.meta,
              borderRadius: '50% !important',
              '&:hover': { bgcolor: alpha(WA.green, 0.08), color: WA.greenDark },
            }}
            aria-label="Pilih emoji"
            aria-haspopup="dialog"
            aria-expanded={emojiAnchor ? 'true' : undefined}
          >
            <InsertEmoticonIcon fontSize="small" />
          </IconButton>
          <Popover
            open={!!emojiAnchor}
            anchorEl={emojiAnchor}
            onClose={closePicker}
            anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
            transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
            slotProps={{
              paper: {
                role: 'dialog', 'aria-label': attachment ? 'Emoji keterangan' : 'Emoji dan stiker',
                sx: {
                  width: 352, bgcolor: WA.panel, color: WA.text, backgroundImage: 'none',
                  maxWidth: 'calc(100vw - 32px)', maxHeight: 'min(440px, 76dvh)',
                  p: 1, border: '1px solid ' + WA.border, borderRadius: '20px',
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.10)',
                },
              },
            }}
          >
            {!attachment && <Stack direction="row" sx={{ gap: .5, p: .5, bgcolor: WA.panel, position: 'sticky', top: -8, zIndex: 1 }}>
              {[false, true].map(isSticker => <Button key={String(isSticker)} aria-pressed={isSticker === stickersOpen}
                startIcon={isSticker ? <StickerIcon /> : <InsertEmoticonIcon />}
                onClick={() => setStickersOpen(isSticker)} disabled={sending}
                sx={{ flex: 1, borderRadius: 6, textTransform: 'none', color: WA.meta,
                  '&[aria-pressed=true]': { color: WA.greenDark, bgcolor: WA.chipActive } }}>
                {isSticker ? 'Stiker' : 'Emoji'}
              </Button>)}
              <IconButton aria-label="Tutup emoji dan stiker" onClick={closePicker}><CloseIcon fontSize="small" /></IconButton>
            </Stack>}
            {stickersOpen && !attachment && emojiAnchor ?
              <Suspense fallback={<Box sx={{ textAlign: 'center', p: 4 }}><CircularProgress size={20} /></Box>}>
                <StickerPicker onSend={sendSticker} unavailable={sendUnavailable} recent={recentStickers} />
              </Suspense> :
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 0.25 }}>
              {CHAT_EMOJIS.map((emoji) => (
                <IconButton
                  key={emoji}
                  size="small"
                  onClick={() => insertEmoji(emoji)}
                  aria-label={`Emoji ${emoji}`}
                  sx={{ width: '100%', height: 44, fontSize: 21, borderRadius: 1.25 }}
                >
                  {emoji}
                </IconButton>
              ))}
            </Box>}
          </Popover>
          <ComposerTextarea
            ref={bindMessageInput}
            {...templateShortcuts.inputProps}
            {...mentions.inputProps}
            data-chatloop-role="composer-input"
            rows={1}
            maxLength={MAX_COMPOSER_TEXT_LENGTH}
            aria-label="Pesan WhatsApp"
            placeholder={file ? 'Caption (opsional)' : 'Ketik pesan'}
            defaultValue={initialDraft}
            onInput={(event) => {
              handleDraftInput(event.currentTarget);
              templateShortcuts.syncInput(event.currentTarget);
              mentions.syncInput(event.currentTarget);
            }}
            onSelect={(event) => { templateShortcuts.syncInput(event.currentTarget); mentions.syncInput(event.currentTarget); }}
            onPaste={handlePasteFiles}
            onKeyDown={(event) => {
              if (mentions.handleKeyDown(event) || templateShortcuts.handleKeyDown(event)) return;
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void doSend();
              }
            }}
            onFocus={() => {
              activateInboxDebugWindow('composer.focus', {
                agent_id: agentId,
                sender_kind: sender.endsWith('@g.us') ? 'group' : 'customer',
              });
              inboxDebugLog('composer.focus', {
                length: messageInput.current?.value.length || 0,
              });
              captureInboxDebugSnapshot('composer-focus');
            }}
            onBlur={() => {
              templateShortcuts.close();
              mentions.close();
              inboxDebugLog('composer.blur', {
                length: messageInput.current?.value.length || 0,
              });
              stopTyping();
              window.requestAnimationFrame(() => captureInboxDebugSnapshot('composer-after-blur'));
            }}
            sx={{
              height: 42,
              minHeight: 42,
              maxHeight: 132,
              px: 0.65,
              py: '10px',
              fontSize: 14.5,
            }}
          />
          {mentions.popup}
          {templateShortcuts.popup}
          {newTemplate !== null && canManageInbox && <AddInboxTemplate agentId={agentId} templates={templates}
            initialTitle={newTemplate} onClose={saved => {
              setNewTemplate(null);
              if (saved) window.requestAnimationFrame(templateShortcuts.reopen);
            }} />}
        </Box>
        <Box sx={{ flexShrink: 0,
          '& .MuiButton-root': { width: 38, height: 38, minWidth: 38, p: 0, color: WA.meta, borderRadius: '50% !important' },
          '& .MuiButton-startIcon': { m: 0 },
        }}>
          <TemplatePicker
            agentId={agentId}
            inbox={templates}
            label="Pilih template atau ketik /"
            onAdd={() => setNewTemplate('')}
            variant="text"
            supportsAttachment
            iconOnly
            onPick={handleTemplatePick}
          />
        </Box>
        {!file && !hasText && !isBusy ? (
          <Box sx={{ display: 'flex', flexShrink: 0, alignItems: 'center', '& .MuiIconButton-root': { width: 40, height: 40, color: WA.text } }}>
        <VoiceNoteRecorder disabled={isBusy} onRecording={signalRecording} onRecorded={(recorded, seconds) => { acceptAttachments([recorded], seconds); }} />
          </Box>
        ) : <IconButton
          onClick={() => void doSend()}
          disabled={!canSend}
          aria-label="Kirim pesan"
          sx={{
            bgcolor: WA.green,
            color: WA.onGreen,
            width: 40,
            height: 40,
            minWidth: 40,
            minHeight: 40,
            p: 0,
            display: 'grid',
            placeItems: 'center',
            lineHeight: 0,
            flexShrink: 0,
            alignSelf: 'center',
            borderRadius: '50% !important',
            boxShadow: 'none',
            '&:hover': { bgcolor: WA.greenDark },
            '&.Mui-disabled': { bgcolor: alpha(WA.green, 0.35), color: '#fff' },
            '& svg': { display: 'block' },
          }}
        >
          {isBusy ? <CircularProgress size={20} color="inherit" /> : <SendIcon sx={{ fontSize: 20, transform: 'translate(1px, -1px)' }} />}
        </IconButton>}
      </Stack>
    </>
  );
});

/* ─── Main panel ────────────────────────────────────────────────────────── */

export default function InboxPanel({
  agentId,
  agentName,
  agentSwitcher,
  aiEnabled,
  seed,
  canManageInbox = true,
  preferenceScope,
  onOpenMenu,
  onActiveSenderChange,
  typing,
  revokedMessageIDs = EMPTY_REVOKED_MESSAGE_IDS,
  hiddenMessageIDs = EMPTY_REVOKED_MESSAGE_IDS,
}: {
  agentId: number;
  agentName: string;
  agentSwitcher?: ReactNode;
  aiEnabled: boolean;
  seed?: { value: string; n: number; filter?: 'unread' } | null;
  canManageInbox?: boolean;
  preferenceScope: string;
  onOpenMenu: () => void;
  onActiveSenderChange?: (sender: string) => void;
  typing: InboxTyping;
  revokedMessageIDs?: string[];
  hiddenMessageIDs?: string[];
}) {
  const inboxPrivacy = useInboxPrivacy();
  const WA = useInboxPalette();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const wideInbox = useMediaQuery(theme.breakpoints.up('lg'));
  useEffect(() => () => onActiveSenderChange?.(''), [onActiveSenderChange]);
  useEffect(() => {
    configureInboxDebugAgent(agentId);
  }, [agentId]);

  const {
    data: contactRows,
    isLoading,
    isPaused: contactsPaused, page: contactPage, expand: expandContacts, isFetching: contactsFetching,
    isError: contactsError,
    refetch: refetchContacts,
  } = useContacts(agentId);
  // A successful photo edit also invalidates the browser's cached 204 (no photo).
  const [photoVersions, setPhotoVersions] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!agentId) return;
    // Share the existing event stream. Only change the affected avatar URL.
    return subscribeInboxEvents(agentId, event => {
      if (event.kind !== 'group_photo' || !event.sender?.endsWith('@g.us')) return;
      const key = preferenceScope + ':' + event.sender;
      const version = Date.now();
      setPhotoVersions(prev => ({ ...prev, [key]: version }));
    }, () => {});
  }, [agentId, preferenceScope]);
  const contacts = useMemo(() => !Object.keys(photoVersions).length ? contactRows : contactRows?.map(row => {
    const version = photoVersions[preferenceScope + ':' + row.sender];
    return version ? { ...row, photoVersion: version } : row;
  }), [contactRows, photoVersions, preferenceScope]);
  const workQuery = useConversationWork(agentId);
  const workBySender = useMemo(() => new Map((workQuery.data?.data || []).map(row => [row.sender, row])), [workQuery.data]);
  const [workFilter, setWorkFilter] = useState<WorkFilter>('all');
  const [sender, setSender] = useState('');
  const { marks: favorites, toggle: toggleFavorite } = useInboxMarks(preferenceScope, 'favorites');
  const { marks: localStars, setMany: setLocalStars } = useInboxMarks(preferenceScope, 'stars');
  const { mutateAsync: setSharedStars, isPending: savingStars } = useSetInboxStars(agentId);
  const [relaying, setRelaying] = useState<ChatMsg[] | null>(null);
  const [changeRequest, setChangeRequest] = useState<MessageChange | null>(null);
  const [forwarding, setForwarding] = useState<ForwardText[] | null>(null);
  const [picked, setPicked] = useState<Map<string, SelectedMessage> | null>(null);
  const selectMessage = useCallback((item: SelectedMessage) => {
    setPicked(previous => {
      const next = new Map(previous);
      if (next.has(item.key)) next.delete(item.key);
      else next.set(item.key, item);
      return next;
    });
  }, []);
  // Text drafts and unfinished sends are scoped to this operator, number and tab.
  // The Inbox is keyed by operator and WhatsApp account. No sticker bytes are persisted.
  const [recentStickers, setRecentStickers] = useState<File[]>([]);
  const rememberSticker = useCallback((file: File) => {
    setRecentStickers(current => [file, ...current.filter(entry =>
      entry !== file && (file.name === 'stiker.webp' || entry.name !== file.name))].slice(0, 8));
  }, []);
  const [drafts] = useState(() => new InboxDrafts(preferenceScope));
  const [receipts] = useState(() => new InboxAttempts(preferenceScope));
  const mentionDrafts = drafts.mentions;
  const dismissedLinks = drafts.dismissed;
  useEffect(() => drafts.connect(), [drafts]);
  useEffect(() => receipts.connect(), [receipts]);
  const [newChat, setNewChat] = useState<'chat' | 'group' | null>(null);
  const [newContact, setNewContact] = useState<{ number: string; name?: string }>();
  const openSchedule = useRef<(() => void) | null>(null);
  const [callsOpen, setCallsOpen] = useState(false);
  const [inboxMenu, setInboxMenu] = useState<HTMLElement | null>(null);
  const [accountTool, setAccountTool] = useState<'profile' | 'channels' | 'calls' | 'notifications'>();
  const [leaveTarget, setLeaveTarget] = useState('');
  const [detail, setDetail] = useState<ChatMsg>();
  const [chatTool, setChatTool] = useState<{ sender: string; kind: 'expiry' | 'group' | 'schedule'; shortcut?: GroupShortcut } | null>(null);
  const [inviteCode, setInviteCode] = useState('');
  const [forget, setForget] = useState<ChatMsg | null>(null);
  const [chatMenu, setChatMenu] = useState<HTMLElement | null>(null);
  const [briefOpen, setBriefOpen] = useState(false);
  const { change: changeWork } = useConversationWorkActions(agentId);
  const [showLatest, setShowLatest] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const selectedWork = workBySender.get(sender);
  const ownedByOtherCS = Boolean(selectedWork?.assigned_user_id && selectedWork.assigned_user_id !== workQuery.data?.current_user_id && selectedWork.status === 'open');
  const workPausesAI = Boolean(selectedWork?.assigned_user_id && selectedWork.status === 'open');
  useEffect(() => {
    sampleInboxComponentCommit('InboxPanel', {
      sender_kind: sender.endsWith('@g.us') ? 'group' : sender ? 'customer' : 'none',
    });
  });
  const statusQuery = useAgentStatus(agentId);
  const agentStatus = statusQuery.data;
  const browserOnline = useInboxOnline();
  const waStatus = !browserOnline ? 'offline' : statusQuery.isError || statusQuery.isPaused ? 'unavailable' : agentStatus?.status || 'checking';
  const whatsappConnected = waStatus === 'connected';
  const disconnectedAt = useRef<number | null>(null);
  useEffect(() => {
    if (['offline', 'disconnected', 'unavailable'].includes(waStatus)) disconnectedAt.current ??= Date.now();
    // navigator.onLine can recover before the server or the WA session.
    if (waStatus !== 'connected' || disconnectedAt.current === null || statusQuery.dataUpdatedAt <= disconnectedAt.current) return;
    disconnectedAt.current = null;
    void refetchContacts();
    swalToast('Terhubung kembali. Memperbarui chat…', 'success');
  }, [waStatus, statusQuery.dataUpdatedAt, refetchContacts]);
  const historySyncUnavailable = !whatsappConnected;
  const senderIsGroup = sender.endsWith('@g.us');
  const senderIsReadOnly = sender === '0' || sender === '16505361212';
  const chatVisible = !isMobile || !!sender;
  const [search, setSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchDate, setSearchDate] = useState<string | null>(null);
  const [searchKind, setSearchKind] = useState<InboxSearchKind>('chat');
  const [anchor, setAnchor] = useState<number>();
  const searchingMessages = searchKind !== 'chat';
  const showSearchTabs = searchFocused || !!search || searchingMessages;
  const closeSearch = useCallback(() => {
    setSearch('');
    setSearchKind('chat');
    setSearchDate(null);
    setSearchFocused(false);
    searchInput.current?.blur();
  }, []);
  // Filtering runs on the debounced value so typing never re-sorts the
  // whole contact list on every keystroke.
  const debouncedSearch = useDebouncedValue(search, 160);
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>(seed?.filter ?? 'all');
  const [labelFilter, setLabelFilter] = useState('');
  const [filterMenu, setFilterMenu] = useState<HTMLElement | null>(null);
  const [archivedView, setArchivedView] = useState(false);
  // Target dialog label: bisa dibuka dari header, panel detail, maupun menu
  // baris daftar tanpa harus membuka percakapannya dulu.
  const [labelsTarget, setLabelsTarget] = useState<{ sender: string; name: string } | null>(null);
  const openLabelsFor = useCallback((targetSender: string) => {
    const ct = contacts?.find((c) => c.sender === targetSender);
    const isGroupChat = Boolean(ct?.is_group || targetSender.endsWith('@g.us'));
    setLabelsTarget({
      sender: targetSender,
      name: ct?.name || (isGroupChat ? 'Grup WhatsApp' : `+${targetSender}`),
    });
  }, [contacts]);
  const setInboxArchived = useSetInboxArchived(agentId);
  const { mutate: updatePin, isPending: savingPin } = useSetInboxPinned(agentId);
  const handlePinContact = useCallback((sender: string, pinned: boolean) => {
    if (savingPin) return;
    updatePin({ sender, pinned }, {
      onError: error => swalToast((error as { response?: { data?: { error?: string } } }).response?.data?.error
        || 'Sematan belum berhasil diubah.', 'error'),
    });
  }, [savingPin, updatePin]);
  // Baris yang sedang diarsipkan/dikeluarkan beranimasi keluar dulu (fade +
  // geser singkat) sebelum mutasi optimistis memindahkannya antar daftar.
  const [leavingArchiveSenders, setLeavingArchiveSenders] = useState<ReadonlySet<string>>(new Set());
  const archiveTimersRef = useRef<number[]>([]);
  useEffect(() => () => {
    archiveTimersRef.current.forEach((timer) => window.clearTimeout(timer));
  }, []);
  const [olderHistory, setOlderHistory] = useState<ConversationHistoryWindow>({
    sender: '',
    messages: [],
    hasMore: false,
  });
  // Tunda brief sedikit agar request chat utama tidak berebut bandwidth.
  const [secondaryReadySender, setSecondaryReadySender] = useState('');
  const secondaryReady = Boolean(sender) && secondaryReadySender === sender;

  const {
    data: latestConvo,
    isLoading: convoLoading,
    isError: convoError,
    isPlaceholderData: convoPlaceholder,
    refetch: refetchConversation,
  } = useConversation(agentId, sender, anchor);
  const loadOlderConversation = useLoadOlderConversation(agentId);
  const loadOlderConversationAsync = loadOlderConversation.mutateAsync;
  const historySyncQ = useHistorySyncStatus(agentId);
  const requestHistorySync = useRequestHistorySync(agentId);
  const markConversationRead = useMarkConversationRead(agentId);
  const briefQ = useConversationBrief(
    agentId,
    senderIsGroup || senderIsReadOnly ? '' : sender,
    secondaryReady && !!sender && !senderIsGroup && !senderIsReadOnly,
  );
  const refreshBrief = useRefreshConversationBrief(agentId);
  const revokeMsg = useRevokeMessage(agentId);
  const revokeMessage = revokeMsg.mutateAsync;
  const sendReaction = useSendReaction(agentId);
  const sendReactionMutate = sendReaction.mutate;
  const revokingMessage = useRef(false);
  const sendMsg = useSendMessage(agentId, receipts);
  const sendMedia = useSendMedia(agentId, receipts);
  const sendMessage = sendMsg.mutateAsync;
  const sendMediaMessage = sendMedia.mutateAsync;
  const markConversationReadNow = markConversationRead.mutate;
  const resumeBot = useResumeBot(agentId);
  const claimHandoff = useClaimHandoff(agentId);
  const revealMessageRef = useRef<(id: string) => boolean>(() => false);
  const reanalyzeImage = useReanalyzeImage(agentId);
  const deleteConvo = useDeleteInboxConversation(agentId);
  const deleteConversationNow = deleteConvo.mutateAsync;
  const syncLabels = useLabels(agentId);
  const [deletingSender, setDeletingSender] = useState<string | null>(null);

  const [replyTo, setReplyTo] = useState<{ id: string; text: string; author?: string } | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const observedHistorySyncFinishRef = useRef('');
  const historySyncObserverReadyRef = useRef(false);
  const setComposerInputNode = useCallback((node: HTMLTextAreaElement | null) => {
    composerInputRef.current = node;
  }, []);
  const [visionTarget, setVisionTarget] = useState<ChatMsg | null>(null);
  const [visionInstruction, setVisionInstruction] = useState('');
  const [visionError, setVisionError] = useState('');
  const [contactSidePanel, setContactSidePanel] = useState<ContactSidePanel>(null);
  const [pinnedDialogKey, setPinnedDialogKey] = useState('');
  // Panel sekunder benar-benar null saat ditutup.
  const panelTab = contactSidePanel;
  const selectedContact = useMemo(
    () => contacts?.find((ct) => ct.sender === sender),
    [contacts, sender],
  );
  const groupState = useInboxInfo<GroupIntro>(agentId, 'group-intro', { group: sender }, senderIsGroup && chatVisible && whatsappConnected);
  const group = senderIsGroup && groupState.data?.group === sender ? groupState.data : undefined;
  const selectedName = group?.name || selectedContact?.name || (newContact?.number === sender ? newContact.name : undefined);
  const selectedInitial = contactInitial(selectedName);
  const [peerAction, setPeerAction] = useState<PeerAction | null>(null);
  const { marks: ignoredNumbers, setMany: ignoreNumbers } = useInboxMarks(preferenceScope, 'ignored');
  const directChat = !!selectedContact && !senderIsGroup && !senderIsReadOnly && !selectedContact.read_only;
  const peerQuery = useInboxPeer(agentId, sender, directChat && chatVisible && whatsappConnected);
  const peer = directChat && peerQuery.data?.sender === sender ? peerQuery.data : undefined;
  const blocked = !!peer?.blocked;
  const typingLabel = useSyncExternalStore(typing.subscribe, () => typing.label(sender));
  const customerTyping = !!typingLabel && !blocked && !senderIsReadOnly;
  const groupBlocked = group?.send_blocked || '';
  const sendUnavailable = blocked ? 'Nomor diblokir di WhatsApp.' : whatsappConnected ? groupBlocked : connectionDescription(waStatus);
  const showCalls = canManageInbox ? () => setCallsOpen(true) : undefined;
  const customerQuery = useInboxInfo<Customer>(agentId, 'customer', { sender },
    directChat && chatVisible && whatsappConnected && !blocked && !!peer, 10_000);
  const customer = !directChat || !peer || !whatsappConnected || blocked || customerQuery.isError ? undefined : customerQuery.data;
  const presence = presenceLabel(customer);
  const showBlocklist = canManageInbox ? () => setPeerAction({ kind: 'list' }) : undefined;
  const openContactForm = () => {
    setChatMenu(null);
    setPeerAction({ kind: 'contact', sender, name: peer?.crm_name || '' });
  };
  const changeBlock = canManageInbox && whatsappConnected && peer?.block_known ? () => {
    setChatMenu(null);
    setPeerAction({ kind: 'block', sender, name: selectedName || '', blocked: !blocked });
  } : undefined;
  const [copyHint, setCopyHint] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const chatPaneRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const contactListRef = useRef<HTMLDivElement>(null);
  const olderLoadInFlight = useRef(false);
  const historyWindowRevision = useRef(0);
  const olderScrollAnchor = useRef<{
    sender: string;
    scrollHeight: number;
    scrollTop: number;
  } | null>(null);
  const didFirstScroll = useRef(false);
  const stickToBottom = useRef(true);
  const autoScrollUntil = useRef(0);
  const initialScrollCancelled = useRef(false);
  const jumpFrame = useRef(0);
  const cancelMessageJump = useCallback(() => {
    window.cancelAnimationFrame(jumpFrame.current);
    jumpFrame.current = 0;
  }, []);
  useLayoutEffect(() => cancelMessageJump, [sender, anchor, cancelMessageJump]);
  const revokedMessageIDSet = useMemo(
    () => new Set(revokedMessageIDs.map((messageID) => messageID.trim()).filter(Boolean)),
    [revokedMessageIDs],
  );
  const activeOlderHistory = olderHistory.sender === sender ? olderHistory : undefined;
  const convo = useMemo(() => {
    if (!latestConvo) return undefined;
    const combined = [
      ...(activeOlderHistory?.messages || []),
      ...latestConvo.data,
    ];
    const hidden = new Set(hiddenMessageIDs);
    const byIdentity = new Map<string, ChatMsg>();
    for (const message of combined) {
      const waID = (message.wa_msg_id || '').trim();
      if (hidden.has(waID)) continue;
      const resolvedMessage = waID && revokedMessageIDSet.has(waID)
        ? { ...message, revoked: true }
        : message.reply_to && hidden.has(message.reply_to) ? { ...message, reply_text: 'Pesan dihapus' } : message;
      byIdentity.set(waID ? `wa:${waID}` : `local:${message.id}`, resolvedMessage);
    }
    return {
      ...latestConvo,
      data: Array.from(byIdentity.values()),
      has_more: activeOlderHistory?.hasMore ?? latestConvo.has_more,
      loaded_count: byIdentity.size,
      next_before_at: activeOlderHistory
        ? activeOlderHistory.nextBeforeAt
        : latestConvo.next_before_at,
      next_before_id: activeOlderHistory
        ? activeOlderHistory.nextBeforeID
        : latestConvo.next_before_id,
    };
  }, [activeOlderHistory, latestConvo, revokedMessageIDSet, hiddenMessageIDs]);
  // Recheck the currently loaded history. A revoked message cannot be
  // starred, copied or forwarded from a stale selection. Preserve chat order.
  const selection = useMemo(() => {
    if (!picked) return null;
    const selected = new Map<string, SelectedMessage>();
    if (picked.size && convo?.sender === sender) {
      for (const message of convo.data) {
        if (message.revoked || message.media_type === 'view_once') continue;
        for (const outgoing of [false, true]) {
          const item = picked.get(starKey(message, outgoing));
          if (item && item.id === message.id) selected.set(item.key, item);
        }
      }
    }
    return selected;
  }, [picked, sender, convo]);
  const { stars, ids: starIDs } = useMemo(() => whatsappStars(convo?.data || [], localStars, canManageInbox),
    [convo?.data, localStars, canManageInbox]);
  const markStars = useCallback(async (keys: string[], marked: boolean) => {
    if (savingStars || !sender) return;
    const shared = keys.flatMap(key => starIDs.get(key) || []);
    const personal = keys.filter(key => !starIDs.has(key));
    if (shared.length) {
      try {
        await setSharedStars({ sender, message_ids: shared, starred: marked });
      } catch (error) {
        swalToast((error as { response?: { data?: { error?: string } } }).response?.data?.error
          || 'Bintang belum tersinkron. Periksa koneksi WhatsApp.', 'error');
        return;
      }
      const changed = new Set(shared);
      setOlderHistory(previous => previous.sender === sender ? { ...previous,
        messages: previous.messages.map(m => m.wa_msg_id && changed.has(m.wa_msg_id) ? { ...m, starred: marked } : m),
      } : previous);
    }
    if (personal.length) {
      setLocalStars(personal, marked);
      swalToast(shared.length ? 'Pesan tanpa ID WhatsApp ditandai di browser ini.' : 'Bintang diperbarui di browser ini.');
    }
    setPicked(current => current === picked ? null : current);
  }, [picked, savingStars, sender, setLocalStars, setSharedStars, starIDs]);
  const pins = usePinnedMessages(agentId, sender);
  const pinned = useMemo(() => new Set((pins.data?.data || []).map(pin => pin.message_id)), [pins.data]);
  const manage = canManageInbox && !senderIsReadOnly && !selectedContact?.read_only && !ownedByOtherCS;
  const downloadSelection = !selection?.size || convo?.sender !== sender ? [] : convo.data.filter(row =>
    row.sender === sender && canDownload(row) && selection.get(starKey(row, isOutgoingHistoryMessage(row)))?.id === row.id);
  const relaySelection = (() => {
    if (!selection?.size || !convo) return [];
    const byID = new Map(convo.data.map(row => [row.id, row]));
    const rows: ChatMsg[] = [];
    for (const part of selection.values()) {
      const row = byID.get(part.id);
      if (!row || !canForward(row, part.outgoing)) return [];
      rows.push(row);
    }
    return rows;
  })();
  const photoVersion = photoVersions[preferenceScope + ':' + sender];
  const groupIntro = useMemo<GroupIntroProps | undefined>(() => senderIsGroup && chatVisible ? {
    agentId, group: sender, name: selectedName, photoVersion, mediaToken: convo?.media_token || '', connected: whatsappConnected,
    selecting: !!selection,
    onAction: manage ? shortcut => setChatTool({ sender, kind: 'group', shortcut }) : undefined,
  } : undefined, [agentId, sender, senderIsGroup, selectedName, photoVersion, chatVisible, convo?.media_token, whatsappConnected, manage, selection]);
  const canVote = !sendUnavailable && !senderIsReadOnly && !selectedContact?.read_only && !ownedByOtherCS;
  const messageTools = useMemo(() => ({ stars, pinned, canVote, info: setDetail, rememberSticker, change: manage ? setChangeRequest : undefined,
    openInvite: manage ? setInviteCode : undefined,
    forget: manage && canVote ? setForget : undefined, relay: setRelaying, toggle: (key: string) => void markStars([key], !stars.has(key)),
    updateOlderPoll: (message: ChatMsg, poll_json: string) => setOlderHistory(previous =>
      previous.sender === message.sender && previous.messages.some(m => m.id === message.id) ? {
        ...previous, messages: previous.messages.map(m => m.id === message.id && !m.revoked ? { ...m, poll_json } : m),
      } : previous),
    select: selectMessage, selection, forward: (item: ForwardText) => setForwarding([item]) }),
    [stars, pinned, canVote, rememberSticker, manage, markStars, selectMessage, selection]);

  // Event contact harus mempunyai identitas stabil. Jika callback berganti pada
  // setiap perubahan sender/query, React.memo pada seluruh ContactRow menjadi
  // tidak berguna dan satu perpindahan chat merender ulang banyak baris.
  const contactActionRuntimeRef = useRef({
    sender,
    contacts,
    onActiveSenderChange,
    deleteConversation: deleteConversationNow,
  });
  useLayoutEffect(() => {
    contactActionRuntimeRef.current = {
      sender,
      contacts,
      onActiveSenderChange,
      deleteConversation: deleteConversationNow,
    };
  }, [
    contacts,
    deleteConversationNow,
    onActiveSenderChange,
    sender,
  ]);

  const loadOlderMessages = useCallback(async () => {
    if (
      !sender
      || olderLoadInFlight.current
      || !convo?.has_more
      || !convo.next_before_at
      || !convo.next_before_id
    ) return;

    const el = chatRef.current;
    if (el) {
      olderScrollAnchor.current = {
        sender,
        scrollHeight: el.scrollHeight,
        scrollTop: el.scrollTop,
      };
    }
    olderLoadInFlight.current = true;
    const revision = historyWindowRevision.current;
    try {
      const page = await loadOlderConversationAsync({
        sender,
        before_at: convo.next_before_at,
        before_id: convo.next_before_id,
      });
      if (revision !== historyWindowRevision.current || page.sender !== sender || contactActionRuntimeRef.current.sender !== sender) return;
      setOlderHistory((previous) => {
        const previousMessages = previous.sender === sender ? previous.messages : [];
        return {
          sender,
          messages: [...page.data, ...previousMessages],
          nextBeforeAt: page.next_before_at,
          nextBeforeID: page.next_before_id,
          hasMore: page.has_more,
        };
      });
    } catch (error: unknown) {
      if (revision !== historyWindowRevision.current) return;
      olderScrollAnchor.current = null;
      const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      swalToast(message || 'Pesan lama belum dapat dimuat.', 'error');
    } finally {
      olderLoadInFlight.current = false;
    }
  }, [convo, loadOlderConversationAsync, sender]);
  // Hanya identitas pesan terakhir yang boleh memicu auto-scroll. Panjang array
  // berubah ketika pesan lama ditambahkan di atas dan object convo berubah pada
  // polling meski isinya sama; keduanya tidak boleh menarik viewport pengguna.
  const lastMessage = convo?.data?.length ? convo.data[convo.data.length - 1] : undefined;
  const lastMessageKey = lastMessage
    ? (lastMessage.wa_msg_id || `local:${lastMessage.id}`)
    : 'empty';
  const conversationReady = Boolean(convo && !convoPlaceholder);
  const sourceAd = conversationReady && convo?.sender === sender && !senderIsGroup && !senderIsReadOnly
    ? convo.ad_referral : undefined;

  const lastReadRequest = useRef('');
  const manualUnread = useRef('');
  const activePosition = chatVisible && sender ? `${agentId}/${sender}/${selectedContact?.last_at}` : '';
  const { mutate: updateRead, isPending: savingRead } = useSetInboxRead(agentId);
  const handleReadContact = useCallback((contact: Contact) => {
    if (savingRead) return;
    const read = (contact.unread_count || 0) > 0;
    const position = `${agentId}/${contact.sender}/${contact.last_at}`;
    if (position === activePosition) manualUnread.current = read ? '' : position;
    updateRead({ sender: contact.sender, last_at: contact.last_at, read }, {
      onError: error => {
        if (manualUnread.current === position) manualUnread.current = '';
        swalToast((error as { response?: { data?: { error?: string } } }).response?.data?.error
          || 'Status baca belum berhasil diubah.', 'error');
      },
    });
  }, [agentId, activePosition, savingRead, updateRead]);
  useEffect(() => {
    // Keep a manual reminder until the chat is reopened or a newer message arrives.
    if (manualUnread.current && manualUnread.current === activePosition) return;
    manualUnread.current = '';
    if (anchor || !chatVisible || !lastMessage?.id || convo?.sender !== sender || !conversationReady || convoError) {
      lastReadRequest.current = '';
      return;
    }
    const needsRead = (selectedContact?.unread_count || 0) > 0 || (whatsappConnected && selectedContact?.read_sync_pending);
    if (!needsRead) return;
    const key = `${agentId}/${sender}/${lastMessage.id}/${whatsappConnected}`;
    const markVisible = () => {
      if (document.visibilityState !== 'visible' || lastReadRequest.current === key || manualUnread.current === activePosition) return;
      lastReadRequest.current = key;
      markConversationReadNow({ sender, last_message_id: lastMessage.id });
    };
    markVisible();
    document.addEventListener('visibilitychange', markVisible);
    return () => document.removeEventListener('visibilitychange', markVisible);
  }, [anchor, agentId, activePosition, sender, selectedContact, chatVisible, lastMessage?.id, convo?.sender, conversationReady, convoError, whatsappConnected, markConversationReadNow]);

  useEffect(() => {
    didFirstScroll.current = false;
    stickToBottom.current = true;
    initialScrollCancelled.current = false;
    olderScrollAnchor.current = null;
  }, [sender, chatVisible, anchor]);

  useLayoutEffect(() => {
    const anchor = olderScrollAnchor.current;
    const el = chatRef.current;
    if (!anchor || !el || anchor.sender !== sender) return;
    const applyAnchor = () => {
      const addedHeight = el.scrollHeight - anchor.scrollHeight;
      autoScrollUntil.current = window.performance.now() + 150;
      el.scrollTop = anchor.scrollTop + Math.max(0, addedHeight);
      return el.scrollTop;
    };
    const target = applyAnchor();
    stickToBottom.current = false;
    // Virtual rows finish measuring a frame later; re-apply the same anchor
    // once so prepending older messages never visibly jumps. A user scroll
    // in between (position moved away from target) cancels the correction.
    const settleFrame = window.requestAnimationFrame(() => {
      if (olderScrollAnchor.current !== anchor) return;
      olderScrollAnchor.current = null;
      if (Math.abs(el.scrollTop - target) > 4) return;
      applyAnchor();
    });
    return () => {
      window.cancelAnimationFrame(settleFrame);
      if (olderScrollAnchor.current === anchor) olderScrollAnchor.current = null;
    };
  }, [activeOlderHistory?.hasMore, activeOlderHistory?.messages.length, sender]);

  useEffect(() => {
    if (!sender || senderIsGroup || !convo || convoPlaceholder) return;
    // Brief baru dimuat setelah thread utama sudah tampil. Ini mencegah
    // request berat berebut saat operator baru membuka Inbox/chat.
    const timer = window.setTimeout(() => setSecondaryReadySender(sender), 600);
    return () => window.clearTimeout(timer);
  }, [convo, convoPlaceholder, sender, senderIsGroup]);

  useEffect(() => {
    const el = chatRef.current;
    if (!el) return;
    if (anchor || (!didFirstScroll.current && !conversationReady)) return;
    let releaseTimer = 0;
    let verifyTimer = 0;
    let secondFrame = 0;
    const frame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        if (!didFirstScroll.current) {
          autoScrollUntil.current = window.performance.now() + 500;
          // Scroll pertama harus instan. Smooth scroll pada ratusan/ribuan bubble
          // membuat Inbox terlihat macet walaupun datanya sudah selesai dimuat.
          el.scrollTop = el.scrollHeight;
          didFirstScroll.current = true;
          stickToBottom.current = true;
          // Thread pertama kadang baru mencapai tinggi final setelah bubble/media
          // selesai dilukis. Konfirmasi sekali lagi, kecuali user sudah scroll manual.
          verifyTimer = window.setTimeout(() => {
            if (initialScrollCancelled.current) return;
            const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
            if (distance > 4) {
              el.scrollTop = el.scrollHeight;
            }
            stickToBottom.current = true;
          }, 350);
          releaseTimer = window.setTimeout(() => {
            autoScrollUntil.current = 0;
          }, 500);
        } else if (stickToBottom.current) {
          // Pesan baru saat operator berada di dasar: tempel instan. Animasi
          // smooth programatik beradu dengan wheel/trackpad dan terasa bergetar.
          autoScrollUntil.current = window.performance.now() + 120;
          el.scrollTop = el.scrollHeight;
          releaseTimer = window.setTimeout(() => {
            autoScrollUntil.current = 0;
          }, 120);
        }
      });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
      if (releaseTimer) window.clearTimeout(releaseTimer);
      if (verifyTimer) window.clearTimeout(verifyTimer);
    };
  }, [conversationReady, lastMessageKey, sender, chatVisible, anchor]);

  // The typing bubble is inserted after the measured message wrapper.
  // Follow it only if the operator is already reading the newest messages.
  useLayoutEffect(() => {
    const el = chatRef.current;
    if (customerTyping && el && conversationReady && chatVisible && didFirstScroll.current && stickToBottom.current && !olderScrollAnchor.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [customerTyping, conversationReady, chatVisible]);

  // Late summary/media loads and composer growth can shrink the viewport after
  // the initial scroll. Follow actual layout changes only while already at bottom.
  useLayoutEffect(() => {
    const el = chatRef.current;
    if (!el || !conversationReady || !chatVisible) return;
    const observer = new ResizeObserver(() => {
      if (!didFirstScroll.current || !stickToBottom.current || olderScrollAnchor.current) return;
      // A draft card may collapse just before the sent bubble grows. Anchor
      // before paint so the resulting scroll event can't cancel following.
      autoScrollUntil.current = window.performance.now() + 120;
      el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    // The message wrapper also grows when an image/video obtains dimensions.
    Array.from(el.children).forEach(child => observer.observe(child));
    return () => observer.disconnect();
  }, [conversationReady, sender, agentId, chatVisible]);

  const handleChatScroll = useCallback(() => {
    const el = chatRef.current;
    if (!el) return;
    if (window.performance.now() < autoScrollUntil.current) return;
    // Ambang kecil: ketika operator baru naik sedikit, pesan/refetch baru tidak
    // boleh memaksa viewport kembali ke bawah.
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottom.current = distance < 40;
    setShowLatest(distance > 140);
    if (
      didFirstScroll.current
      // A short thread can be near the top and at the bottom simultaneously.
      // Closing a draft card must not prepend history and detach the last row.
      && !stickToBottom.current
      && !jumpFrame.current
      && el.scrollTop <= 140
      && el.scrollHeight > el.clientHeight + 20
      && convo?.has_more
      && !loadOlderConversation.isPending
    ) {
      void loadOlderMessages();
    }
  }, [convo?.has_more, loadOlderConversation.isPending, loadOlderMessages]);

  const handleUserScrollStart = useCallback(() => {
    cancelMessageJump();
    autoScrollUntil.current = 0;
    initialScrollCancelled.current = true;
  }, [cancelMessageJump]);

  // Index pesan untuk quote preview + navigasi (wa_msg_id, id lokal, lowercase, local:).
  const replyIndex = useMemo(() => {
    const byKey = new Map<string, ChatMsg>();
    const msgs = convo?.data || [];
    for (const m of msgs) {
      byKey.set(`local:${m.id}`, m);
      const wa = (m.wa_msg_id || '').trim();
      if (wa) {
        byKey.set(wa, m);
      }
    }
    return byKey;
  }, [convo?.data]);

  const resolveReplyPreview = useCallback((replyTo?: string, replyText?: string): ReplyPreview | null => {
    const rawId = (replyTo || '').trim();
    if (!rawId && !replyText) return null;
    const hit =
      (rawId && (replyIndex.get(rawId)))
      || undefined;
    if (hit) {
      return {
        id: hit.wa_msg_id || `local:${hit.id}`,
        text: hit.revoked ? 'Pesan ini dihapus' : displayMentions(mediaPreviewLabel(hit) || (replyText || '').trim() || '💬 Pesan', hit.mention_names),
        mediaType: hit.media_type || undefined,
        localId: hit.id,
        mediaDownloadable: !hit.revoked && Boolean(hit.media_downloadable),
        fromHuman: !hit.message?.trim() && Boolean(hit.reply?.trim() || hit.from_human),
        author: hit.sender.endsWith('@g.us') ? hit.participant_name || 'Anggota grup' : selectedName || 'Pelanggan',
      };
    }
    const text = (replyText || '').trim() || '💬 Pesan';
    const mediaGuess = /^📷|^🎥|^🎵|^🌟|^📄|Foto|Video|Audio|Stiker|Dokumen/i.test(text)
      ? (/video/i.test(text) ? 'video' : /audio|suara/i.test(text) ? 'audio' : /dokumen|📄/i.test(text) ? 'document' : /stiker|🌟/i.test(text) ? 'sticker' : 'image')
      : undefined;
    return {
      id: rawId,
      text,
      mediaType: mediaGuess,
    };
  }, [replyIndex, selectedName]);

  // Handler navigasi diteruskan ke setiap bubble. Simpan data lookup terbaru
  // di ref agar identitas handler tetap stabil ketika satu pesan ditambahkan;
  // tanpa ini React.memo pada seluruh MessageBlock menjadi tidak efektif.
  const replyNavigationRef = useRef(replyIndex);
  useLayoutEffect(() => {
    replyNavigationRef.current = replyIndex;
  }, [replyIndex]);

  const handleNavigateReply = useCallback((messageID: string) => {
    const key = messageID.trim();
    if (!key || !chatRef.current) return;
    const resolved = replyNavigationRef.current.get(key);
    const localID = resolved ? String(resolved.id) : key.startsWith('local:') ? key.slice(6) : '';
    const matches = (node: HTMLElement) => localID
      ? node.dataset.localMessageId === localID
      : node.dataset.waMsgId === key;
    const timeline = chatRef.current;
    const findNode = () => Array.from(timeline.querySelectorAll<HTMLElement>('[data-local-message-id]')).find(matches);
    let target = findNode();
    const reveal = () => revealMessageRef.current(localID ? `local:${localID}` : key);
    cancelMessageJump();
    if (!target && !reveal()) {
      swalToast('Pesan yang dibalas belum tersedia di riwayat yang dimuat. Muat pesan lama atau sinkronkan riwayat.', 'info');
      return;
    }
    initialScrollCancelled.current = true;
    stickToBottom.current = false;
    autoScrollUntil.current = 0;
    // Virtual rows can change height after scrollToIndex. Keep the target
    // centered only while measurements settle, never after user input.
    const virtual = timeline.dataset.virtualized === 'true';
    const smooth = !virtual && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const deadline = performance.now() + 900;
    let stableSince = 0;
    let lastTop: number | undefined;
    const position = (now: number) => {
      jumpFrame.current = 0;
      if (timeline !== chatRef.current) return;
      if (!target?.isConnected) target = findNode();
      if (target) {
        const top = target.getBoundingClientRect().top;
        if (lastTop === undefined || Math.abs(top - lastTop) > 2) {
          target.scrollIntoView({ behavior: smooth ? 'smooth' : 'instant', block: 'center' });
          if (lastTop === undefined) {
            target.animate([{ backgroundColor: 'rgba(0, 168, 132, .26)' }, { backgroundColor: 'transparent' }],
              { duration: 1400, easing: 'ease-out' });
          }
          lastTop = target.getBoundingClientRect().top;
          stableSince = now;
        }
      } else {
        stableSince = 0;
        reveal();
      }
      if (virtual && now < deadline && (!stableSince || now - stableSince < 400)) {
        jumpFrame.current = window.requestAnimationFrame(position);
      }
    };
    jumpFrame.current = window.requestAnimationFrame(position);
  }, [cancelMessageJump]);

  // Position once per result, even if the search opened a different chat.
  // Subsequent refreshes and user scrolling must not drag the view back.
  useEffect(() => {
    if (!anchor || !conversationReady || convoError || !chatVisible) return;
    const frame = window.requestAnimationFrame(() => {
      if (didFirstScroll.current) return;
      didFirstScroll.current = true;
      handleNavigateReply('local:' + anchor);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [anchor, conversationReady, convoError, chatVisible, sender, handleNavigateReply]);

  useEffect(() => {
    const finishedAt = historySyncQ.data?.finished_at || '';
    // Status `completed` tetap dipolling dan `finished_at` lama tersimpan di
    // response. Tanpa guard, perubahan sender menjalankan effect ini lagi lalu
    // menembakkan refetch kedua bersamaan dengan fetch chat yang baru dipilih.
    if (!historySyncObserverReadyRef.current) {
      historySyncObserverReadyRef.current = true;
      observedHistorySyncFinishRef.current = finishedAt;
      return;
    }
    if (!finishedAt || observedHistorySyncFinishRef.current === finishedAt) return;
    observedHistorySyncFinishRef.current = finishedAt;
    inboxDebugLog('history-sync.finish-refresh', {
      sync_sender_matches_active: Boolean(
        !historySyncQ.data?.sender || historySyncQ.data.sender === sender,
      ),
    });
    void refetchContacts();
    if (sender && (!historySyncQ.data?.sender || historySyncQ.data.sender === sender)) {
      // Imported history can insert messages inside an already cached page.
      olderScrollAnchor.current = null;
      void refetchConversation().then(() => {
        setOlderHistory(previous => previous.sender === sender
          ? { sender: '', messages: [], hasMore: false } : previous);
      });
    }
  }, [
    historySyncQ.data?.finished_at,
    historySyncQ.data?.sender,
    refetchContacts,
    refetchConversation,
    sender,
  ]);

  const availableLabels = useMemo(() => {
    const map = new Map<string, { label_id: string; name: string; color: number; count: number }>();
    for (const contact of contacts || []) {
      for (const label of contact.labels || []) {
        const current = map.get(label.label_id);
        map.set(label.label_id, { ...label, count: (current?.count || 0) + 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [contacts]);

  const filterCounts = useMemo(() => {
    const list = (contacts || []).filter(c => Boolean(c.archived) === archivedView
      && matchesWorkFilter(workBySender.get(c.sender), workFilter, workQuery.data?.current_user_id || 0)
      && (!labelFilter || c.labels?.some(label => label.label_id === labelFilter)));
    return {
      read: list.filter((contact) => contact.unread_known !== false && (contact.unread_count || 0) === 0).length,
      handoff: list.filter((contact) => contact.needs_human).length,
    };
  }, [contacts, archivedView, workBySender, workFilter, workQuery.data?.current_user_id, labelFilter]);

  const archivedChats = useMemo(() => (contacts || []).filter((c) => c.archived), [contacts]);
  // Seperti WhatsApp: angka di baris Diarsipkan = jumlah chat arsip yang
  // punya pesan belum dibaca (bukan total chat, bukan total pesan).
  const loadedArchivedUnread = useMemo(() => archivedChats.filter((c) => (c.unread_count || 0) > 0).length, [archivedChats]);

  // Sort once per contact refresh. Stable sort preserves WhatsApp's tie order.
  const contactIndex = useMemo(() => (contacts || []).map(c => ({
    c,
    time: parseMsgDate(c.last_at)?.getTime() ?? Number.NEGATIVE_INFINITY,
    name: (c.name || '').toLowerCase(), number: c.sender.toLowerCase(), preview: (c.last_msg || '').toLowerCase(),
  })).sort((a, b) => {
    if (Boolean(a.c.pinned) !== Boolean(b.c.pinned)) return a.c.pinned ? -1 : 1;
    return a.time === b.time ? 0 : b.time - a.time;
  }), [contacts]);

  const filteredContacts = useMemo(() => {
    if (searchingMessages) return [];
    const q = debouncedSearch.trim().toLowerCase();
    const phoneQuery = normalizePhone(debouncedSearch);
    return contactIndex.filter(({ c, name, number, preview }) => {
      if (archivedView !== Boolean(c.archived)) return false;
      if (!matchesWorkFilter(workBySender.get(c.sender), workFilter, workQuery.data?.current_user_id || 0)) return false;
      const unread = c.unread_count || 0;
      if (inboxFilter === 'unread' && unread === 0) return false;
      if (inboxFilter === 'read' && (c.unread_known === false || unread > 0)) return false;
      if (inboxFilter === 'handoff' && !c.needs_human) return false;
      if (inboxFilter === 'groups' && !(c.is_group || c.sender.endsWith('@g.us'))) return false;
      if (inboxFilter === 'favorites' && !favorites.has(c.sender)) return false;
      if (labelFilter && !(c.labels || []).some((label) => label.label_id === labelFilter)) return false;
      if (!q) return true;
      return name.includes(q) || number.includes(q) || (!!phoneQuery && number.includes(phoneQuery)) || preview.includes(q);
    }).map(({ c }) => c);
  }, [contactIndex, searchingMessages, favorites, inboxFilter, labelFilter, debouncedSearch, workBySender, workFilter, workQuery.data?.current_user_id, archivedView]);
  const hasAdditionalFilters = Boolean((!searchingMessages && debouncedSearch.trim()) || inboxFilter !== 'all' || labelFilter);
  const archivedUnreadChats = contactPage.has_more ? contactPage.archive_unread || 0 : loadedArchivedUnread;
  const needDirectory = Boolean(hasAdditionalFilters || workFilter !== 'all' || archivedView || filterMenu ||
    newChat || forwarding || relaying || (sender && !selectedContact && sender !== newContact?.number));
  useEffect(() => {
    if (needDirectory && !contactsError) expandContacts(true);
  }, [needDirectory, expandContacts, contactsError]);
  const virtualContacts = filteredContacts.length >= 60 || !!contactPage.has_more;
  useLayoutEffect(() => {
    if (contactListRef.current) contactListRef.current.scrollTop = 0;
  }, [debouncedSearch, searchKind, archivedView, inboxFilter, labelFilter, workFilter]);

  const handleArchiveContact = useCallback((targetSender: string, nextArchived: boolean) => {
    setLeavingArchiveSenders((prev) => new Set(prev).add(targetSender));
    archiveTimersRef.current.push(window.setTimeout(() => {
      setLeavingArchiveSenders((prev) => {
        const next = new Set(prev);
        next.delete(targetSender);
        return next;
      });
      void setInboxArchived.mutateAsync({ sender: targetSender, archived: nextArchived })
        .then(() => {
          swalToast(nextArchived ? 'Chat diarsipkan dan dikeluarkan dari daftar utama.' : 'Chat dikeluarkan dari arsip.', 'success');
          if (nextArchived && targetSender === sender) setArchivedView(true);
        })
        .catch(() => swalToast('Perubahan arsip belum bisa dikirim ke WhatsApp.', 'error'));
    }, 190));
  }, [sender, setInboxArchived]);

  const headerSubtitle = useMemo(() => {
    if (customerTyping) return typingLabel;
    if (historySyncUnavailable) return selectedName && !senderIsGroup && !senderIsReadOnly ? displayNumber(sender) : '';
    if (presence) return presence;
    if (historySyncQ.data?.state === 'syncing' && (!historySyncQ.data.sender || historySyncQ.data.sender === sender)) {
      return 'menyinkronkan chat lama…';
    }
    if (senderIsReadOnly) return 'Layanan resmi WhatsApp';
    if (senderIsGroup) return 'Grup WhatsApp · AI tidak membalas otomatis';
    return selectedName || sourceAd ? `+${sender}` : '';
  }, [customerTyping, typingLabel, presence, sourceAd, historySyncQ.data, historySyncUnavailable, selectedName, sender, senderIsGroup, senderIsReadOnly]);

  const syncStatusForChat = useMemo(() => {
    const status = historySyncQ.data;
    if (!status || (status.sender && status.sender !== sender)) return undefined;
    return status;
  }, [historySyncQ.data, sender]);

  const startHistorySync = useCallback(async () => {
    if (!sender) return;
    if (historySyncUnavailable) {
      swalToast(connectionDescription(waStatus), 'warning');
      return;
    }
    try {
      const res = await requestHistorySync.mutateAsync(sender) as {
        message?: string;
        data?: HistorySyncStatus;
      };
      const st = res?.data;
      const msg = st?.error || st?.message || res?.message;
      if (st?.state === 'failed') {
        swalToast(msg || 'Sinkronisasi gagal.', 'error');
      } else if ((st?.imported || 0) > 0) {
        swalToast(msg || `${st?.imported} pesan ditambahkan.`);
      } else if (msg && !st?.still_stale) {
        swalToast(msg, 'info');
      }
      // still_stale: cukup banner singkat di header (auto-hide), jangan toast menakutkan.
    } catch (error: unknown) {
      const msg = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      swalToast(msg || 'Sinkronisasi chat belum dapat dimulai.', 'error');
    }
  }, [historySyncUnavailable, requestHistorySync, sender, waStatus]);

  const copyNumber = useCallback(async () => {
    if (!sender) return;
    try {
      await navigator.clipboard.writeText(senderIsGroup ? sender : (sender.startsWith('+') ? sender : `+${sender}`));
      setCopyHint(senderIsGroup ? 'ID grup disalin' : 'Nomor disalin');
      window.setTimeout(() => setCopyHint(''), 1800);
    } catch {
      setCopyHint('Gagal menyalin');
      window.setTimeout(() => setCopyHint(''), 1800);
    }
  }, [sender, senderIsGroup]);

  const resetHistoryWindow = useCallback(() => {
    historyWindowRevision.current++;
    setAnchor(undefined);
    setOlderHistory({ sender: '', messages: [], hasMore: false });
    olderScrollAnchor.current = null;
  }, []);

  const jumpToLatest = useCallback(() => {
    cancelMessageJump();
    const el = chatRef.current;
    if (!el) return;
    initialScrollCancelled.current = false;
    stickToBottom.current = true;
    setShowLatest(false);
    autoScrollUntil.current = window.performance.now() + 250;
    el.scrollTop = el.scrollHeight;
    window.requestAnimationFrame(() => {
      if (stickToBottom.current && el === chatRef.current) el.scrollTop = el.scrollHeight;
    });
  }, [cancelMessageJump]);

  const selectContact = useCallback((s: string) => {
    resetHistoryWindow();
    const runtime = contactActionRuntimeRef.current;
    const debugDetails = {
      changed: s !== runtime.sender,
      from_kind: runtime.sender.endsWith('@g.us') ? 'group' : runtime.sender ? 'customer' : 'none',
      to_kind: s.endsWith('@g.us') ? 'group' : 'customer',
    };
    activateInboxDebugWindow('contact.select', debugDetails);
    inboxDebugLog('contact.select', debugDetails);
    if (s === runtime.sender && chatRef.current) {
      setContactSidePanel(null);
      jumpToLatest();
      return;
    }
    setShowLatest(false);
    setPicked(null);
    setForwarding(null);
    setChangeRequest(null);
    setInviteCode('');
    setForget(null);
    setChatTool(null);
    setDetail(undefined);
    setLeaveTarget('');
    setRelaying(null);
    setChatMenu(null);
    setPeerAction(null);
    setBriefOpen(false);
    // UI dulu — request menyusul; terasa instan.
    setSender(s);
    runtime.onActiveSenderChange?.(s);
    setReplyTo(null);
    setContactSidePanel(null);
    setPinnedDialogKey('');
  }, [jumpToLatest, resetHistoryWindow]);

  const openSearchHit = useCallback((chat: string, id: number) => {
    if ((!anchor || anchor === id) && sender === chat && convo?.data.some(row => row.id === id)) {
      setContactSidePanel(null);
      window.requestAnimationFrame(() => handleNavigateReply('local:' + id));
      return;
    }
    selectContact(chat);
    setAnchor(id);
  }, [anchor, sender, convo?.data, handleNavigateReply, selectContact]);

  useEffect(() => {
    if (!seed?.value) return;
    const timer = window.setTimeout(() => selectContact(seed.value), 0);
    return () => window.clearTimeout(timer);
  }, [seed?.n, seed?.value, selectContact]);

  const deleteConversation = useCallback(async (target: string) => {
    const startRuntime = contactActionRuntimeRef.current;
    const label = startRuntime.contacts?.find((c) => c.sender === target)?.name || `+${target}`;
    const ok = await swalConfirm(
      `Hapus chat ${label}?`,
      'Riwayat, media, dan jadwal kirim di chat ini akan dihapus. Kontak CRM tetap tersimpan. Tindakan ini tidak bisa dibatalkan.',
    );
    if (!ok) return;
    setDeletingSender(target);
    try {
      await startRuntime.deleteConversation(target);
      drafts.delete(target);
      receipts.forget(target);
      dismissedLinks.delete(target);
      setOlderHistory((previous) => previous.sender === target
        ? { sender: '', messages: [], hasMore: false }
        : previous);
      const latestRuntime = contactActionRuntimeRef.current;
      if (latestRuntime.sender === target) {
        setSender('');
        setPicked(null);
        latestRuntime.onActiveSenderChange?.('');
        setContactSidePanel(null);
        setReplyTo(null);
      }
      swalToast('Chat dihapus dari inbox.');
    } catch (error: unknown) {
      const msg = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      swalToast(msg || 'Gagal menghapus chat.', 'error');
    } finally {
      setDeletingSender(null);
    }
  }, [drafts, receipts, dismissedLinks]);

  const handleReply = useCallback((id: string, t: string) => {
    const quoted = resolveReplyPreview(id, t);
    setReplyTo({ id, text: t, author: quoted?.fromHuman ? 'Anda' : quoted?.author });
  }, [resolveReplyPreview]);

  const handleRevoke = useCallback(
    async (msgId: string) => {
      if (!sender || revokingMessage.current) return;
      revokingMessage.current = true;
      try {
        const confirmed = await swalConfirm('Hapus pesan untuk semua orang?', 'Pesan ini akan dihapus dari percakapan WhatsApp jika permintaan diterima WhatsApp. Tindakan ini tidak dapat dibatalkan.', 'Hapus pesan');
        if (!confirmed) return;
        const result = await revokeMessage({ msgId, to: sender });
        setReplyTo(current => current?.id === msgId ? null : current);
        swalToast(result.warning || 'Permintaan hapus pesan berhasil dikirim.', result.warning ? 'warning' : 'success');
      } catch (error: unknown) {
        const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
        swalToast(message || 'Pesan belum berhasil dihapus. Silakan coba lagi.', 'error');
      } finally {
        revokingMessage.current = false;
      }
    },
    [revokeMessage, sender],
  );

  const handleReact = useCallback((msgId: string, emoji: string) => {
    if (!sender || !msgId) return;
    sendReactionMutate(
      { msgId, to: sender, emoji },
      {
        onError: (error: unknown) => {
          const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
          swalToast(message || 'Reaksi belum berhasil dikirim. Periksa koneksi WhatsApp, lalu coba lagi.', 'error');
        },
      },
    );
  }, [sender, sendReactionMutate]);

  const handleVision = useCallback((m: ChatMsg) => {
    setVisionTarget(m);
    setVisionInstruction('');
    setVisionError('');
  }, []);

  const clearReply = useCallback(() => setReplyTo(null), []);

  const handleComposerSend = useCallback(async (payload: {
    text: string;
    file: File | null;
    contact?: ContactCard;
    voiceNote?: boolean;
    sticker?: 'custom' | 'preset';
    viewOnce?: boolean;
    audioSeconds?: number;
    disableLinkPreview?: boolean;
    mentions?: string[];
    replyTo: { id: string; text: string; author?: string } | null;
  }) => {
    if (!sender || sendUnavailable || ownedByOtherCS || senderIsReadOnly || selectedContact?.read_only) {
      throw new Error(sendUnavailable || 'Chat ini tidak dapat dibalas.');
    }
    const reply = payload.replyTo;
    if (stickToBottom.current && !olderScrollAnchor.current) {
      // The textarea and draft card resize on submit, before the network reply.
      // A wheel/touch gesture immediately cancels this guard.
      autoScrollUntil.current = window.performance.now() + 200;
    }
    const result = payload.file
      ? await sendMediaMessage({ to: sender, file: payload.file, caption: payload.text, sticker: !!payload.sticker, reply_to: reply?.id, view_once: payload.viewOnce, voice_note: payload.voiceNote, audio_seconds: payload.audioSeconds })
      : await sendMessage({ to: sender, message: payload.contact ? undefined : payload.text, mentions: payload.mentions, contact: payload.contact, disable_link_preview: payload.disableLinkPreview || undefined, reply_to: reply?.id });
    if (anchor && sender === contactActionRuntimeRef.current.sender) resetHistoryWindow();
    const custom = payload.sticker === 'custom' && payload.file;
    if (custom) rememberSticker(custom);
    if (result.recorded === false || result.warning) {
      swalToast(result.warning || 'WhatsApp menerima pesan. Riwayat Inbox belum berhasil diperbarui.', 'warning');
    }
    if (reply) setReplyTo(current => current?.id === reply.id ? null : current);
  }, [sender, sendUnavailable, ownedByOtherCS, senderIsReadOnly, selectedContact?.read_only, sendMediaMessage, sendMessage, rememberSticker, anchor, resetHistoryWindow]);

  const runReanalysis = async () => {
    if (!visionTarget) return;
    setVisionError('');
    try {
      await reanalyzeImage.mutateAsync({ messageId: visionTarget.id, instruction: visionInstruction.trim() });
      setVisionTarget(null);
      setVisionInstruction('');
    } catch (error: unknown) {
      const msg = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setVisionError(msg || 'Analisis ulang belum berhasil.');
    }
  };

  const resetFilters = () => {
    setInboxFilter('all');
    setLabelFilter('');
    setWorkFilter('all');
    closeSearch();
  };
  const openNewChat = (number: string, name?: string) => {
    setNewChat(null);
    setNewContact({ number, name });
    resetFilters();
    setArchivedView(Boolean(contacts?.find(contact => contact.sender === number)?.archived));
    selectContact(number);
  };
  const workLabels = { all: 'Semua chat', unassigned: 'Belum ditangani', mine: 'Chat saya', overdue: 'Terlambat', resolved: 'Selesai' };
  const advancedFilter = inboxFilter === 'read' || inboxFilter === 'handoff' || !!labelFilter || workFilter !== 'all';
  const showList = !sender || (!isMobile && (!contactSidePanel || wideInbox));
  const showChat = chatVisible;
  const canWork = !senderIsGroup && !senderIsReadOnly && !selectedContact?.read_only;
  const handleWork = (action: 'claim' | 'resolve') => {
    setChatMenu(null);
    if (!sender || changeWork.isPending) return;
    changeWork.mutate({ sender, action, version: selectedWork?.version ?? 0 }, {
      onError: error => swalToast(followUpError(error), 'error'),
      onSuccess: () => swalToast(action === 'claim' ? 'Anda menangani chat ini' : 'Chat selesai'),
    });
  };
  const closeChat = useCallback(() => {
    resetHistoryWindow();
    setPicked(null);
    setForwarding(null);
    setChangeRequest(null);
    setRelaying(null);
    setSender('');
    onActiveSenderChange?.('');
    setContactSidePanel(null);
    setChatMenu(null);
    setPinnedDialogKey('');
    setReplyTo(null);
    setBriefOpen(false);
    setShowLatest(false);
  }, [onActiveSenderChange, resetHistoryWindow]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || document.querySelector('.MuiModal-root, .swal2-container, [role="listbox"]')) return;
      if (!sender && chatVisible && event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey &&
          !(event.target instanceof Element && event.target.closest('input,textarea,[contenteditable="true"],[role="textbox"]'))) {
        event.preventDefault();
        searchInput.current?.focus();
      }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'f' && sender && chatVisible) {
        event.preventDefault();
        setContactSidePanel('search');
      }
      if (event.key === 'Escape' && showSearchTabs && !contactSidePanel && !selection && !replyTo && (!isMobile || !sender)) {
        closeSearch();
        return;
      }
      if (event.key !== 'Escape' || !sender || !chatVisible) return;
      if (contactSidePanel) {
        setContactSidePanel(null);
        composerInputRef.current?.focus({ preventScroll: true });
      } else if (selection) {
        setPicked(null);
      } else if (replyTo) {
        setReplyTo(null);
      } else if (!document.querySelector('[aria-label="Batalkan lampiran"]')) {
        closeChat();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sender, chatVisible, contactSidePanel, selection, replyTo, closeChat, showSearchTabs, isMobile, closeSearch]);

  const syncTarget = historySyncQ.data?.sender;
  const syncingList = historySyncQ.data?.state === 'syncing' && (!syncTarget || syncTarget !== sender);
  const loadingList = (!contacts && (isLoading || contactsPaused)) || (syncingList && !contacts?.length && !contactsError);

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        position: 'relative',
        bgcolor: WA.chatBg,
        overflow: 'hidden',
        ...inboxPrivacy.styles,
      }}
    >
      {/* ── Sidebar ───────────────────────────────────────────────────── */}
      {showList && (
        <Box
          sx={{
            width: { xs: '100%', md: 360, lg: 'clamp(390px, 30vw, 470px)' },
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            bgcolor: WA.panel,
            borderRight: { sm: `1px solid ${WA.border}` },
            minHeight: 0,
          }}
        >
          <Stack direction="row" sx={{ pl: { xs: 1, md: 2.25 }, pr: 1.25, gap: .5, alignItems: 'center', minHeight: 62, flexShrink: 0,
            '& .MuiIconButton-root:not(.MuiAutocomplete-popupIndicator)': { width: 36, height: 36, color: WA.text },
            '@media (max-width: 359px)': { px: .5, gap: 0, '& .MuiIconButton-root': { minWidth: '38px !important' } } }}>
            {archivedView ? <IconButton aria-label="Kembali ke daftar chat"
              onClick={() => { setArchivedView(false); resetFilters(); }}><ArrowBackIcon /></IconButton> :
              <IconButton sx={{ [SIDEBAR_DESKTOP_MEDIA]: { display: 'none' } }} aria-label="Buka menu" onClick={onOpenMenu}>
                <MenuRoundedIcon />
              </IconButton>}
            <Typography component="h2" sx={{ fontWeight: 650, fontSize: 23, letterSpacing: '-.55px', color: WA.text }}>
              {archivedView ? 'Arsip' : 'Chat'}
            </Typography>
            <Box sx={{ flex: 1, minWidth: 0, ml: .5, display: 'flex', justifyContent: 'flex-start' }}>{agentSwitcher}</Box>
            <Tooltip title="Chat baru"><IconButton aria-label="Chat baru" onClick={() => setNewChat('chat')}>
              <AddCommentOutlinedIcon sx={{ fontSize: 22 }} />
            </IconButton></Tooltip>
            <InboxPrivacySettings privacy={inboxPrivacy.privacy} toggle={inboxPrivacy.toggle} onBlocked={showBlocklist} onCalls={showCalls} />
            <Tooltip title="Menu Inbox"><IconButton aria-label="Menu Inbox" aria-haspopup="menu" onClick={e => setInboxMenu(e.currentTarget)}>
              <MoreVertRoundedIcon />
            </IconButton></Tooltip>
            <Menu anchorEl={inboxMenu} open={!!inboxMenu} onClose={() => setInboxMenu(null)}
              slotProps={{ paper: { sx: { borderRadius: '18px', minWidth: 220, px: .75, '& .MuiMenuItem-root': { borderRadius: '12px', minHeight: 43 } } } }}>
              <MenuItem onClick={() => { setInboxMenu(null); setAccountTool('calls'); }}>
                <ListItemIcon><PhoneOutlinedIcon fontSize="small" /></ListItemIcon>Riwayat panggilan
              </MenuItem>
              <MenuItem onClick={() => { setInboxMenu(null); setAccountTool('notifications'); }}>
                <ListItemIcon><NotificationsNoneRounded fontSize="small" /></ListItemIcon>Notifikasi desktop
              </MenuItem>
              {canManageInbox && <MenuItem onClick={() => { setInboxMenu(null); setAccountTool('profile'); }}>
                <ListItemIcon><PersonOutlineIcon fontSize="small" /></ListItemIcon>Profil WhatsApp
              </MenuItem>}
              {canManageInbox && <MenuItem onClick={() => { setInboxMenu(null); setAccountTool('channels'); }}>
                <ListItemIcon><ChannelIcon fontSize="small" /></ListItemIcon>Saluran WhatsApp
              </MenuItem>}
            </Menu>
          </Stack>

          <WhatsAppConnectionNotice status={waStatus} retry={() => { void statusQuery.refetch(); }} />

          {historySyncQ.data && historySyncQ.data.state !== 'idle' && !syncTarget &&
            <HistorySyncNotice status={historySyncQ.data} />}
          {syncingList && syncTarget && historySyncQ.data && <SyncProgress status={historySyncQ.data}
            name={contacts?.find(row => row.sender === syncTarget)?.name || 'Riwayat chat'} open={() => selectContact(syncTarget)} />}

          <Box sx={{ px: { xs: 1.5, sm: 2 }, pb: 1, flexShrink: 0 }}>
            <TextField fullWidth size="small" inputRef={searchInput}
              placeholder={searchingMessages ? 'Cari di riwayat tersimpan' : archivedView ? 'Cari di arsip' : 'Cari atau mulai chat baru'}
              onFocus={() => setSearchFocused(true)}
              onBlur={event => {
                if (!event.relatedTarget?.closest('[aria-label="Jenis pencarian"]')) setSearchFocused(false);
              }}
              value={search} onChange={event => setSearch(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Escape') { event.stopPropagation(); closeSearch(); }
                if (event.key === 'Enter' && !event.nativeEvent.isComposing && !searchingMessages && search.trim()) setSearchKind('message');
              }}
              slotProps={{
                htmlInput: { 'aria-label': 'Cari chat, nama, atau nomor', maxLength: 250 },
                input: {
                  startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 21, color: WA.meta }} /></InputAdornment>,
                  endAdornment: showSearchTabs && <>
                  {searchingMessages && <DateButton active={searchDate !== null} toggle={() => setSearchDate(prev => prev === null ? '' : null)} />}
                  <IconButton size="small" aria-label="Hapus pencarian" onClick={closeSearch}>
                    <CloseIcon fontSize="small" />
                  </IconButton></>,
                },
              }}
              sx={{ '& .MuiInputBase-input': { px: .5, fontSize: 14.5, '&::placeholder': { color: WA.meta, opacity: 1 } },
                '& .MuiOutlinedInput-root': {
                  bgcolor: WA.searchBg, borderRadius: '24px', height: 40,
                  '& fieldset': { borderColor: 'transparent' },
                  '&:hover fieldset': { borderColor: WA.border },
                  '&.Mui-focused': { bgcolor: WA.panel },
                  '&.Mui-focused fieldset': { borderColor: WA.green, borderWidth: 1.5 },
                } }}
            />
            {searchingMessages && searchDate !== null &&
              <DateFilter value={searchDate} change={setSearchDate} close={() => setSearchDate(null)} />}
            {showSearchTabs ? <InboxSearchTabs kind={searchKind} change={value => {
              if (value === 'chat') setSearchDate(null);
              setSearchKind(value);
              searchInput.current?.focus();
            }} /> : <>
            <Stack direction="row" spacing={.5} sx={{ alignItems: 'center', mt: 1.25 }}>
              {([['all', 'Semua'], ['unread', 'Belum dibaca'], ['favorites', 'Favorit'], ['groups', 'Grup']] as const).map(([value, label]) => {
                const active = inboxFilter === value && (value !== 'all' || !advancedFilter);
                return <Chip key={value} label={label} aria-pressed={active} variant="outlined"
                  onClick={() => {
                    setInboxFilter(value === inboxFilter ? 'all' : value);
                    if (value === 'all') { setLabelFilter(''); setWorkFilter('all'); }
                  }}
                  sx={{ height: 31, borderRadius: '20px', fontSize: 13, fontWeight: 500,
                    color: active ? WA.greenDark : WA.meta, bgcolor: active ? WA.chipActive : WA.panel,
                    borderColor: active ? WA.chipActive : WA.border, '& .MuiChip-label': { px: 1.25 },
                    '@media (max-width: 389px), (min-width: 900px) and (max-width: 1199px)': {
                      fontSize: 12, '& .MuiChip-label': { px: .85 } } }} />;
              })}
              <Tooltip title="Filter lainnya">
                <IconButton size="small" aria-label="Filter lainnya" aria-haspopup="dialog" aria-expanded={Boolean(filterMenu)}
                  onClick={event => setFilterMenu(event.currentTarget)}
                  sx={{ ml: 'auto !important', width: 32, height: 32, color: advancedFilter ? WA.greenDark : WA.meta, bgcolor: advancedFilter ? WA.chipActive : 'transparent' }}>
                  <Badge color="warning" variant="dot" invisible={!filterCounts.handoff}><FilterListOutlinedIcon fontSize="small" /></Badge>
                </IconButton>
              </Tooltip>
            </Stack>
            {advancedFilter && <Stack direction="row" sx={{ gap: .5, mt: 1, flexWrap: 'wrap' }}>
              {workFilter !== 'all' && <Chip size="small" label={workLabels[workFilter]} onDelete={() => setWorkFilter('all')} />}
              {labelFilter && <Chip size="small" label={availableLabels.find(label => label.label_id === labelFilter)?.name || 'Label'} onDelete={() => setLabelFilter('')} />}
              {(inboxFilter === 'handoff' || inboxFilter === 'read') &&
                <Chip size="small" label={inboxFilter === 'handoff' ? 'Butuh CS' : 'Sudah dibaca'} onDelete={() => setInboxFilter('all')} />}
            </Stack>}
            <Popover anchorEl={filterMenu} open={Boolean(filterMenu)} onClose={() => setFilterMenu(null)}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
              slotProps={{ paper: { role: 'dialog', 'aria-label': 'Filter chat', sx: { mt: .75, p: 1, width: 296,
                bgcolor: WA.panel, borderRadius: '16px', '& .MuiMenuItem-root': { borderRadius: '10px' } } } }}>
              <Stack direction="row" sx={{ px: 1, alignItems: 'center', justifyContent: 'space-between' }}>
                <Typography sx={{ fontWeight: 600 }}>Filter chat</Typography>
                <IconButton aria-label="Tutup filter" size="small" onClick={() => setFilterMenu(null)}><CloseIcon fontSize="small" /></IconButton>
              </Stack>
              <Box sx={{ p: 1, pt: 2 }}>
                <ConversationWorkFilter agentId={agentId} value={workFilter} onChange={filter => { setWorkFilter(filter); setFilterMenu(null); }} data={workQuery.data} />
              </Box>
              <MenuList dense disablePadding>
              {([['handoff', 'Butuh CS', filterCounts.handoff], ['read', 'Sudah dibaca', filterCounts.read]] as const).map(([value, label, count]) =>
                <MenuItem key={value} selected={inboxFilter === value} onClick={() => { setInboxFilter(inboxFilter === value ? 'all' : value); setFilterMenu(null); }}>
                  <ListItemIcon>{value === 'handoff' ? <SupportAgentOutlinedIcon fontSize="small" /> : <DoneAllIcon fontSize="small" />}</ListItemIcon>
                  {label}{count ? ` (${count})` : ''}
                </MenuItem>)}
              {availableLabels.map(label => <MenuItem key={label.label_id} selected={labelFilter === label.label_id}
                onClick={() => { setLabelFilter(labelFilter === label.label_id ? '' : label.label_id); setFilterMenu(null); }}>
                <ListItemIcon><LabelOutlinedIcon fontSize="small" sx={{ color: waLabelColor(label.color) }} /></ListItemIcon>
                <Typography noWrap>{label.name} ({label.count})</Typography>
              </MenuItem>)}
              <MenuItem disabled={!whatsappConnected || syncLabels.isPending} onClick={() => {
                setFilterMenu(null);
                void syncLabels.mutateAsync().then(() => refetchContacts())
                  .catch(() => swalToast('Label WhatsApp belum dapat disinkronkan.', 'warning'));
              }}><ListItemIcon><SyncIcon fontSize="small" /></ListItemIcon>Sinkron label</MenuItem>
              </MenuList>
            </Popover>
            </>}
            {whatsappConnected && ['recovering', 'waiting', 'failed'].includes(agentStatus?.inbox_sync?.state || '') && (
              <Tooltip title={agentStatus?.inbox_sync?.error || 'Meminta pemulihan status sematan dari WhatsApp.'}>
                <Stack role="status" direction="row" spacing={0.75} sx={{ mt: 1, alignItems: 'center', color: WA.meta }}>
                  <PushPinOutlinedIcon sx={{ fontSize: 15, flexShrink: 0 }} />
                  <Typography sx={{ fontSize: 12, lineHeight: 1.5 }}>
                    {agentStatus?.inbox_sync?.state === 'recovering' ? 'Memulihkan status sematan…' : 'Sematan chat belum tersinkron'}
                  </Typography>
                </Stack>
              </Tooltip>
            )}
          </Box>

          {!searchingMessages && !archivedView && (archivedChats.length > 0 || !!contactPage.archive_count) && !hasAdditionalFilters && workFilter === 'all' &&
            <Button aria-label="Buka chat diarsipkan" onClick={() => setArchivedView(true)}
              sx={{ mx: { xs: .5, sm: 1 }, px: 3, mb: .5, borderRadius: '14px', fontSize: 15, fontWeight: 500, color: WA.meta, justifyContent: 'flex-start', gap: 3, minHeight: 42 }}>
              <ArchiveOutlinedIcon sx={{ fontSize: 21, color: WA.meta }} />Diarsipkan
              {archivedUnreadChats > 0 && <Box component="span" sx={{ ml: 'auto', color: WA.greenDark }}>{archivedUnreadChats}</Box>}
            </Button>}
          {contactsError && contacts && <Alert severity="warning" sx={{ py: 0 }} action={<Button size="small" onClick={() => void refetchContacts()}>Coba lagi</Button>}>Daftar chat belum terbarui. Menampilkan data terakhir.</Alert>}
          {contacts && !syncingList && !contactsPaused && <ChatRefresh agentId={agentId} />}
          {browserOnline && contacts && contactsPaused && <Typography role="status" sx={{ px: 2, py: .5, fontSize: 13, color: WA.meta }}>Menunggu koneksi internet…</Typography>}
          <Box
            aria-busy={loadingList}
            ref={contactListRef}
            data-inbox-chat-list
            onScroll={event => {
              const el = event.currentTarget;
              if (!searchingMessages && contactPage.has_more && !contactsError && el.scrollHeight - el.scrollTop - el.clientHeight < 480) expandContacts();
            }}
            sx={{
              flex: 1, px: { xs: .5, sm: 1 }, pb: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain',
              scrollbarWidth: 'thin', scrollbarColor: `${WA.border} transparent`,
              '&::-webkit-scrollbar': { width: 6 },
              '&::-webkit-scrollbar-thumb': { bgcolor: WA.border, borderRadius: 3 },
              '&::-webkit-scrollbar-track': { bgcolor: 'transparent' },
            }}
          >
            {searchingMessages ? <InboxSearchResults agentId={agentId} kind={searchKind} query={search} date={searchDate || undefined} archived={archivedView}
              contacts={contacts} onOpen={openSearchHit} formatDate={time => fmtDayChip(time) + ' · ' + fmtTime(time)} />
            : loadingList ? <ChatListLoading syncing={syncingList} paused={contactsPaused} /> : contactsError && !contacts ? (
              <Stack spacing={1} sx={{ alignItems: 'center', px: 2, py: 3, textAlign: 'center' }}>
                <Typography sx={{ color: WA.meta, fontSize: 13.5 }}>
                  Inbox belum dapat dimuat. Tampilan tetap aktif dan bisa dicoba kembali.
                </Typography>
                <Button size="small" variant="outlined" onClick={() => void refetchContacts()}>
                  Coba lagi
                </Button>
              </Stack>
            ) : workFilter !== 'all' && workQuery.isPending ? (
              <Typography role="status" sx={{ p: 3, color: WA.meta, fontSize: 14, textAlign: 'center' }}>
                Memuat penugasan chat…
              </Typography>
            ) : workFilter !== 'all' && workQuery.isError && !workQuery.data ? (
              <Stack spacing={1} sx={{ alignItems: 'center', px: 2, py: 3, textAlign: 'center' }}>
                <Typography sx={{ color: WA.meta, fontSize: 13.5 }}>Penugasan chat belum dapat dimuat.</Typography>
                <Button size="small" variant="outlined" onClick={() => void workQuery.refetch()}>Coba lagi</Button>
              </Stack>
            ) : filteredContacts.length === 0 && contactPage.has_more && !contactsError ? (
              <ChatListLoading syncing={syncingList} paused={contactsPaused} />
            ) : filteredContacts.length === 0 ? (
              <Stack role="status" spacing={1} sx={{ p: 3, alignItems: 'center', textAlign: 'center', overflowWrap: 'anywhere' }}>
                <WorkspaceIllustration kind={hasAdditionalFilters ? 'search' : 'people'} size={132} />
                <Typography sx={{ color: WA.meta, fontSize: 14 }}>
                  {archivedView && !hasAdditionalFilters
                    ? 'Belum ada chat yang diarsipkan.'
                    : hasAdditionalFilters
                    ? 'Tidak ada chat yang cocok dengan filter.'
                    : workFilter === 'mine'
                      ? `Belum ada chat untuk Anda di ${agentName}.`
                      : workFilter !== 'all'
                        ? 'Belum ada chat dengan status penanganan ini.'
                        : 'Belum ada percakapan.'}
                </Typography>
                {debouncedSearch.trim() && <Button onClick={() => setNewChat('chat')} sx={{ color: WA.greenDark }}>Chat baru</Button>}
                {hasAdditionalFilters && (
                  <Button size="small" variant="outlined" onClick={() => {
                    setSearch('');
                    setInboxFilter('all');
                    setLabelFilter('');
                  }}>
                    Hapus filter
                  </Button>
                )}
              </Stack>
            ) : virtualContacts ? (
              <VirtualContactList
                typing={typing}
                contacts={filteredContacts}
                hidePreview={inboxPrivacy.privacy.previews}
                drafts={drafts}
                favorites={favorites}
                onFavorite={toggleFavorite}
                parentRef={contactListRef}
                selectedSender={chatVisible ? sender : ''}
                onSelect={selectContact}
                onLabels={openLabelsFor}
                onDelete={canManageInbox ? deleteConversation : undefined}
                onArchive={canManageInbox ? handleArchiveContact : undefined}
                onPin={canManageInbox && whatsappConnected ? handlePinContact : undefined}
                onRead={canManageInbox && whatsappConnected && !savingRead ? handleReadContact : undefined}
                deletingSender={deletingSender}
                leavingSenders={leavingArchiveSenders}
                agentId={agentId}
                mediaToken={convo?.media_token || ''}
                aiEnabled={aiEnabled}
              />
            ) : (
              <>
                {filteredContacts.map((ct) => (
                  <ContactRow
                    typing={typing}
                    key={ct.sender}
                    ct={ct}
                    hidePreview={inboxPrivacy.privacy.previews}
                    favorite={favorites.has(ct.sender)}
                    onFavorite={toggleFavorite}
                    draft={ct.sender === sender && chatVisible ? undefined : drafts.get(ct.sender)}
                    selected={ct.sender === sender}
                    onSelect={selectContact}
                    onLabels={openLabelsFor}
                    onDelete={canManageInbox ? deleteConversation : undefined}
                    onArchive={canManageInbox ? handleArchiveContact : undefined}
                    onPin={canManageInbox && whatsappConnected ? handlePinContact : undefined}
                    onRead={canManageInbox && whatsappConnected && !savingRead ? handleReadContact : undefined}
                    leaving={leavingArchiveSenders.has(ct.sender)}
                    deleting={deletingSender === ct.sender}
                    agentId={agentId}
                    mediaToken={convo?.media_token || ''}
                    aiEnabled={aiEnabled}
                  />
                ))}
              </>
            )}
            {!searchingMessages && contactPage.has_more && !needDirectory && <Button fullWidth disabled={contactsFetching}
              onClick={() => expandContacts()} sx={{ color: WA.greenDark, textTransform: 'none' }}>
              {contactsFetching ? 'Memuat chat…' : 'Muat chat lainnya'}
            </Button>}
          </Box>
        </Box>
      )}

      {/* ── Chat pane ─────────────────────────────────────────────────── */}
      {showChat && (
        <Box
          ref={chatPaneRef}
          sx={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            position: 'relative',
            bgcolor: sender ? WA.chatBg : WA.panelAlt,
            ...(anchor && !selection && {
              [`& [data-local-message-id="${anchor}"]`]: {
                bgcolor: alpha(WA.green, .12), boxShadow: `inset 3px 0 ${WA.green}`,
              },
            }),
            isolation: 'isolate',
            '&::before': sender ? {
              content: '""', position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: -1,
              backgroundImage: `url("${chatPattern}")`, backgroundSize: '226px auto',
              opacity: theme.palette.mode === 'dark' ? .065 : .14,
              filter: theme.palette.mode === 'dark' ? 'grayscale(1)' : 'none',
            } : undefined,
          }}
        >
          {!sender ? (
            <InboxWelcome onNewChat={() => setNewChat('chat')} onSearch={() => searchInput.current?.focus()} />
          ) : (
            <>
              {/* Header — area nama/avatar bisa dibuka untuk info kontak */}
              <Stack
                direction="row"
                sx={{
                  px: { xs: .75, sm: 2 },
                  alignItems: 'center',
                  gap: { xs: .25, sm: .75 },
                  bgcolor: WA.panelHeader,
                  borderBottom: `1px solid ${WA.border}`,
                  minHeight: { xs: 58, sm: 62 },
                  flexShrink: 0,
                  '& > .MuiIconButton-root': { width: 38, height: 38, color: WA.text, borderRadius: '50%' },
                  '@media (max-width: 359px)': { gap: 0, px: .25, '& > .MuiIconButton-root': { width: 34, height: 36 } },
                }}
              >
                {isMobile && (
                  <IconButton size="small" onClick={closeChat} aria-label="Kembali">
                    <ArrowBackIcon />
                  </IconButton>
                )}
                <Box
                  component="button"
                  type="button"
                  onClick={() => setContactSidePanel('details')}
                  data-inbox-private="contact"
                  aria-label={senderIsGroup ? 'Buka info grup' : 'Buka detail pelanggan'}
                  sx={{
                    appearance: 'none',
                    border: 0,
                    bgcolor: 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    flex: 1,
                    minWidth: 0,
                    textAlign: 'left',
                    cursor: 'pointer',
                    borderRadius: 1,
                    py: 0.25,
                    px: 0.25,
                    '&:hover': { bgcolor: alpha('#000', 0.04) },
                  }}
                >
                  <Avatar
                    src={profilePictureURL(agentId, sender, convo?.media_token || '', photoVersion)}
                    sx={{
                      width: 40,
                      height: 40,
                      fontSize: 16,
                      fontWeight: 600,
                      bgcolor: theme => alpha(avatarColor(sender), theme.palette.mode === 'dark' ? 0.2 : 0.25),
                      color: theme => theme.palette.mode === 'dark' ? avatarColor(sender) : '#345464',
                      flexShrink: 0,
                      '@media (max-width: 389px)': { width: 34, height: 34 },
                    }}
                  >
                    {senderIsGroup ? <GroupsOutlinedIcon /> : selectedInitial || <PersonIcon />}
                  </Avatar>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap sx={{ fontWeight: 600, fontSize: 16, color: WA.text, lineHeight: 1.4 }}>
                      {selectedName || (senderIsGroup ? 'Grup WhatsApp' : selectedContact ? displayNumber(sender) : `+${sender}`)}
                    </Typography>
                    <Typography data-chat-subtitle noWrap aria-live="polite"
                      sx={{ fontSize: 12.5, color: customerTyping ? WA.greenDark : WA.meta, lineHeight: 1.4,
                        ...(presence && !customerTyping && { whiteSpace: 'normal', textWrap: 'pretty',
                          '@media (max-width: 420px)': { fontSize: 12, lineHeight: 1.25 } }) }}>
                      {sourceAd && headerSubtitle === '+' + sender ? <>
                        <Box component="span" sx={{ fontWeight: 600, color: WA.greenDark, '@media (max-width: 349px)': { fontSize: 11 } }}>{adPlatform(sourceAd)}</Box>
                        <Box component="span" sx={{ '@media (max-width: 450px)': { display: 'none' } }}> · {headerSubtitle}</Box>
                      </> : headerSubtitle}
                    </Typography>
                  </Box>
                </Box>
                {canWork && !convo?.internal_notification_recipient && (
                  <Box sx={{ display: { xs: 'none', sm: 'flex' }, alignItems: 'center', gap: .75, flexShrink: 0 }}>
                    {convo?.needs_human ? (
                      <Button size="small" onClick={() => resumeBot.mutate(sender)} disabled={resumeBot.isPending}
                        sx={{ color: WA.greenDark }}>Kembalikan ke AI</Button>
                    ) : workPausesAI ? (
                      <Typography sx={{ fontSize: 12.5, color: WA.meta }}>Ditangani CS</Typography>
                    ) : aiEnabled && convo?.manual_pause_until ? (
                      <Button size="small" onClick={() => resumeBot.mutate(sender)} disabled={resumeBot.isPending}
                        sx={{ color: WA.greenDark }}>Aktifkan AI</Button>
                    ) : aiEnabled && (
                      <Typography sx={{ fontSize: 12.5, color: WA.greenDark, fontWeight: 500, mr: .5 }}>AI aktif</Typography>
                    )}
                  </Box>
                )}
                <Tooltip title="Cari di chat">
                  <IconButton aria-label="Cari di chat" aria-pressed={panelTab === 'search'}
                    onClick={() => setContactSidePanel(panelTab === 'search' ? null : 'search')}>
                    <SearchIcon />
                  </IconButton>
                </Tooltip>
                <IconButton aria-label="Menu chat" aria-haspopup="menu" aria-expanded={Boolean(chatMenu)}
                  onClick={event => setChatMenu(event.currentTarget)}><MoreVertRoundedIcon /></IconButton>
                <Menu anchorEl={chatMenu} open={Boolean(chatMenu)} onClose={() => setChatMenu(null)}
                  transformOrigin={{ vertical: 'top', horizontal: 'right' }} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                  slotProps={{ paper: { sx: { width: 256, bgcolor: WA.panel, borderRadius: '16px', p: .75,
                    '& .MuiMenuItem-root': { borderRadius: '10px', minHeight: 42 } } } }}>
                  <MenuItem onClick={() => { setChatMenu(null); setContactSidePanel('details'); }}>
                    <ListItemIcon><InfoOutlinedIcon fontSize="small" /></ListItemIcon>{senderIsGroup ? 'Info grup' : 'Info kontak'}
                  </MenuItem>
                  {canWork && !workQuery.isError && !selectedWork?.assigned_user_id &&
                    <MenuItem disabled={!workQuery.data || changeWork.isPending} onClick={() => handleWork('claim')}>
                      <ListItemIcon><SupportAgentOutlinedIcon fontSize="small" /></ListItemIcon>
                      {selectedWork?.status === 'resolved' ? 'Buka kembali' : 'Ambil chat'}
                    </MenuItem>}
                  {canWork && !workQuery.isError && selectedWork?.status === 'open' && (!ownedByOtherCS || workQuery.data?.can_manage) &&
                    <MenuItem disabled={changeWork.isPending} onClick={() => handleWork('resolve')}>
                      <ListItemIcon><DoneAllIcon fontSize="small" /></ListItemIcon>Tandai selesai
                    </MenuItem>}
                  {canWork && workQuery.isError &&
                    <MenuItem onClick={() => { setChatMenu(null); void workQuery.refetch(); }}>Muat ulang status CS</MenuItem>}
                  {canWork &&
                    <MenuItem onClick={() => { setChatMenu(null); setBriefOpen(!briefOpen); }}>
                      <ListItemIcon><SubjectRoundedIcon fontSize="small" /></ListItemIcon>{briefOpen ? 'Tutup ringkasan' : 'Ringkasan chat'}
                    </MenuItem>}
                  {directChat && <MenuItem onClick={() => {
                    setChatMenu(null);
                    if (openSchedule.current && !replyTo && !sendUnavailable && !ownedByOtherCS) openSchedule.current();
                    else setChatTool({ sender, kind: 'schedule' });
                  }}>
                    <ListItemIcon><ScheduleRounded fontSize="small" /></ListItemIcon>Kirim nanti
                  </MenuItem>}
                  {manage && (directChat || (senderIsGroup && group?.admin === true)) && <MenuItem disabled={!!sendUnavailable}
                    onClick={() => { setChatMenu(null); setChatTool({ sender, kind: 'expiry' }); }}>
                    <ListItemIcon><TimerOutlined fontSize="small" /></ListItemIcon>Pesan sementara
                  </MenuItem>}
                  {manage && senderIsGroup && !group?.left && group?.admin === true && <MenuItem disabled={!whatsappConnected}
                    onClick={() => { setChatMenu(null); setChatTool({ sender, kind: 'group' }); }}>
                    <ListItemIcon><GroupsOutlined fontSize="small" /></ListItemIcon>Kelola grup
                  </MenuItem>}
                  {manage && senderIsGroup && !group?.left && <MenuItem disabled={!whatsappConnected || !group}
                    onClick={() => { setChatMenu(null); setLeaveTarget(sender); }} sx={{ color: 'error.main' }}>
                    <ListItemIcon><ExitGroupIcon color="error" fontSize="small" /></ListItemIcon>Keluar dari grup
                  </MenuItem>}
                  <MenuItem onClick={() => { setChatMenu(null); setContactSidePanel('media'); }}>
                    <ListItemIcon><CollectionsOutlinedIcon fontSize="small" /></ListItemIcon>Media, tautan, dan dokumen
                  </MenuItem>
                  <MenuItem onClick={() => { setChatMenu(null); setPinnedDialogKey(`${agentId}:${sender}`); }}>
                    <ListItemIcon><PushPinOutlinedIcon fontSize="small" /></ListItemIcon>Pesan tersemat
                  </MenuItem>
                  <MenuItem disabled={!convo?.data.length} onClick={() => { setChatMenu(null); setContactSidePanel(null); setPicked(new Map()); }}>
                    <ListItemIcon><CheckBoxOutlinedIcon fontSize="small" /></ListItemIcon>Pilih pesan
                  </MenuItem>
                  <MenuItem aria-label="Label chat" onClick={() => { setChatMenu(null); setLabelsTarget({ sender, name: selectedName || `+${sender}` }); }}>
                    <ListItemIcon><LabelOutlinedIcon fontSize="small" /></ListItemIcon>Label chat
                  </MenuItem>
                  <MenuItem onClick={() => { setChatMenu(null); toggleFavorite(sender); }}>
                    <ListItemIcon>{favorites.has(sender) ? <FavoriteIcon fontSize="small" /> : <FavoriteBorderIcon fontSize="small" />}</ListItemIcon>
                    {favorites.has(sender) ? 'Hapus dari favorit' : 'Tambah ke favorit'}
                  </MenuItem>
                  {canManageInbox && selectedContact?.last_at && !selectedContact.read_only &&
                    <MenuItem disabled={!whatsappConnected || savingRead} onClick={() => { setChatMenu(null); handleReadContact(selectedContact); }}>
                      <ListItemIcon>{selectedContact.unread_count ? <ReadIcon fontSize="small" /> : <UnreadIcon fontSize="small" />}</ListItemIcon>
                      {selectedContact.unread_count ? 'Tandai sudah dibaca' : 'Tandai belum dibaca'}
                    </MenuItem>}
                  {canManageInbox && selectedContact && !selectedContact.archived && !selectedContact.read_only &&
                    <MenuItem disabled={!whatsappConnected || savingPin} onClick={() => { setChatMenu(null); handlePinContact(sender, !selectedContact.pinned); }}>
                      <ListItemIcon><PushPinOutlinedIcon fontSize="small" /></ListItemIcon>
                      {selectedContact.pinned ? 'Lepas sematan chat' : 'Sematkan chat'}
                    </MenuItem>}
                  {canManageInbox && selectedContact && <MenuItem onClick={() => { setChatMenu(null); handleArchiveContact(sender, !selectedContact.archived); }}>
                    <ListItemIcon>{selectedContact.archived ? <UnarchiveOutlinedIcon fontSize="small" /> : <ArchiveOutlinedIcon fontSize="small" />}</ListItemIcon>
                    {selectedContact.archived ? 'Keluarkan dari arsip' : 'Arsipkan chat'}
                  </MenuItem>}
                  <MenuItem disabled={historySyncUnavailable || requestHistorySync.isPending || historySyncQ.data?.state === 'syncing'}
                    onClick={() => { setChatMenu(null); void startHistorySync(); }}>
                    <ListItemIcon><SyncIcon fontSize="small" /></ListItemIcon>
                    {senderIsGroup ? 'Sinkronkan pesan grup terbaru' : 'Sinkronkan riwayat dari HP'}
                  </MenuItem>
                  {isMobile && canWork && !convo?.internal_notification_recipient && (convo?.needs_human || (!workPausesAI && aiEnabled && convo?.manual_pause_until)) &&
                    <MenuItem disabled={resumeBot.isPending} onClick={() => { setChatMenu(null); resumeBot.mutate(sender); }}>
                      <ListItemIcon><SmartToyIcon fontSize="small" /></ListItemIcon>{convo.needs_human ? 'Kembalikan ke AI' : 'Aktifkan AI'}
                    </MenuItem>}
                  {peer && !peer.saved && !blocked && !selectedContact?.name && (
                    <MenuItem onClick={openContactForm}>
                      <ListItemIcon><PersonAddIcon fontSize="small" /></ListItemIcon>Tambah kontak
                    </MenuItem>
                  )}
                  {peer && canManageInbox && (
                    <MenuItem onClick={changeBlock} disabled={!changeBlock} sx={{ color: blocked ? WA.greenDark : 'error.main' }}>
                      <ListItemIcon sx={{ color: 'inherit' }}><BlockIcon fontSize="small" /></ListItemIcon>
                      {blocked ? 'Buka blokir' : 'Blokir nomor'}
                    </MenuItem>
                  )}
                  <MenuItem onClick={closeChat}><ListItemIcon><CloseIcon fontSize="small" /></ListItemIcon>Tutup chat</MenuItem>
                </Menu>
              </Stack>

              {!showList && <WhatsAppConnectionNotice status={waStatus} retry={() => { void statusQuery.refetch(); }} />}
              {!senderIsGroup && convo?.internal_notification_recipient && (
                <Alert severity="info" sx={{ borderRadius: 0, py: 0.5, '& .MuiAlert-message': { minWidth: 0 } }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>Nomor penerima notifikasi CS</Typography>
                  <Typography variant="body2">
                    AI tidak membalas otomatis ke nomor ini. Untuk uji chatbot, gunakan nomor lain atau ubah penerima notifikasi di Butuh CS / Follow-up.
                  </Typography>
                </Alert>
              )}
              <PinnedMessagesBar
                key={`pins:${agentId}:${sender}`}
                agentId={agentId}
                sender={sender}
                open={pinnedDialogKey === `${agentId}:${sender}`}
                onOpen={() => setPinnedDialogKey(`${agentId}:${sender}`)}
                onClose={() => setPinnedDialogKey('')}
                onSync={() => { void startHistorySync(); }}
                syncDisabled={historySyncUnavailable || requestHistorySync.isPending || historySyncQ.data?.state === 'syncing'}
                syncPending={requestHistorySync.isPending || syncStatusForChat?.state === 'syncing'}
                syncStatus={syncStatusForChat}
                canNavigate={(messageID) => replyIndex.has(messageID)}
                onNavigate={handleNavigateReply}
                renderMedia={(message, token) => <InboxAttachment agentId={agentId} m={message} token={token} />}
              />
              {/* Satu area status di bawah header — jangan tumpuk banner penuh. */}
              <Collapse
                in={Boolean(
                  syncStatusForChat && (syncTarget || !showList)
                  && (syncStatusForChat.state === 'syncing'
                    || syncStatusForChat.state === 'failed'
                    || syncStatusForChat.state === 'completed'),
                )}
                unmountOnExit
              >
                <HistorySyncNotice
                  status={syncStatusForChat}
                  retry={syncTarget === sender && !historySyncUnavailable && !requestHistorySync.isPending ? () => void startHistorySync() : undefined}
                />
              </Collapse>


              {canWork && briefOpen && secondaryReady && (
                <ConversationBriefBar
                  key={`brief:${agentId}:${sender}`}
                  onClose={() => setBriefOpen(false)}
                  brief={briefQ.data}
                  work={selectedWork}
                  onReload={() => { void briefQ.refetch(); }}
                  loading={briefQ.isLoading}
                  refreshing={refreshBrief.isPending}
                  onRefresh={() => {
                    if (!sender) return;
                    refreshBrief.mutate(sender, {
                      onSuccess: (brief) => {
                        if (brief.enhancement === 'ai') {
                          swalToast('Ringkasan berhasil diperbarui dan diperkaya AI.');
                        } else {
                          swalToast(brief.enhancement_note || 'Ringkasan lokal berhasil diperbarui.', 'info');
                        }
                      },
                    });
                  }}
                  error={
                    (briefQ.error as { response?: { data?: { error?: string } } })?.response?.data?.error
                    || (briefQ.isError ? 'Gagal memuat ringkasan' : undefined)
                    || (refreshBrief.isError ? 'Pembaruan ringkasan belum berhasil' : undefined)
                  }
                />
              )}

              {convoError && convo && <Alert severity="warning" sx={{ py: 0 }} action={<Button size="small" onClick={() => void refetchConversation()}>Coba lagi</Button>}>Riwayat belum terbarui. Menampilkan pesan tersimpan.</Alert>}
              {historySyncQ.isError && <Alert severity="warning" sx={{ py: 0 }} action={<Button size="small" onClick={() => void historySyncQ.refetch()}>Coba lagi</Button>}>Status sinkronisasi terakhir belum dapat diperiksa.</Alert>}
              {convoLoading && !convo ? (
                <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', minHeight: 0 }}>
                  <Stack spacing={1} sx={{ alignItems: 'center' }}>
                    <CircularProgress size={26} sx={{ color: WA.green }} />
                    <Typography sx={{ fontSize: 13, color: WA.meta }}>Memuat percakapan…</Typography>
                  </Stack>
                </Box>
              ) : convoError && !convo ? (
                <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', minHeight: 0, px: 2 }}>
                  <Stack spacing={1} sx={{ alignItems: 'center', textAlign: 'center' }}>
                    <Typography sx={{ fontSize: 13.5, color: WA.meta }}>
                      Percakapan belum dapat diperbarui. Inbox tidak dikosongkan dan bisa dicoba kembali.
                    </Typography>
                    <Button size="small" variant="outlined" onClick={() => void refetchConversation()}>
                      Muat ulang percakapan
                    </Button>
                  </Stack>
                </Box>
              ) : senderIsGroup && (convo?.data.length || 0) === 0 ? (
                <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', py: 2 }}>
                  <Stack spacing={1} sx={{ my: 'auto', alignItems: 'center', textAlign: 'center', flexShrink: 0 }}>
                    {groupIntro && <GroupIntroCard key={sender} {...groupIntro} />}
                    <Typography sx={{ fontSize: 13, color: WA.meta }}>Belum ada pesan grup yang tersimpan</Typography>
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={requestHistorySync.isPending || syncStatusForChat?.state === 'syncing'
                        ? <CircularProgress size={14} color="inherit" />
                        : <SyncIcon />}
                      onClick={() => { void startHistorySync(); }}
                      disabled={historySyncUnavailable || requestHistorySync.isPending || syncStatusForChat?.state === 'syncing'}
                      sx={{ mt: 0.5, bgcolor: WA.greenDark, textTransform: 'none', boxShadow: 'none' }}
                    >
                      Sinkronkan pesan terbaru
                    </Button>
                  </Stack>
                </Box>
              ) : (
                <MessageTools.Provider value={messageTools}>
                <MessageThread
                  groupIntro={groupIntro}
                  selecting={!!selection}
                  messages={convo?.data || []}
                  agentId={agentId}
                  mediaToken={convo?.media_token || ''}
                  resolveReplyPreview={resolveReplyPreview}
                  onReply={handleReply}
                  onNavigateReply={handleNavigateReply}
                  onRevoke={handleRevoke}
                  onReact={handleReact}
                  onVision={handleVision}
                  showTyping={customerTyping}
                  chatRef={chatRef}
                  bottomRef={bottomRef}
                  onScrollPosition={handleChatScroll}
                  onUserScrollStart={handleUserScrollStart}
                  hasOlder={Boolean(convo?.has_more)}
                  onLoadOlder={loadOlderMessages}
                  loadingOlder={loadOlderConversation.isPending}
                  revealMessageRef={revealMessageRef}
                />
                </MessageTools.Provider>
              )}

              {anchor && <Stack direction="row" sx={{ bgcolor: WA.panel, px: 1.75, py: .5, alignItems: 'center', gap: 1, borderTop: '1px solid', borderColor: WA.border }}>
                <Typography sx={{ color: WA.meta, flex: 1, fontSize: 13 }}>
                  {convoError ? 'Pesan tidak tersedia' : convo?.has_newer ? 'Ada pesan lebih baru' : 'Hasil pencarian'}
                </Typography>
                <Button startIcon={<KeyboardDoubleArrowDownIcon />} onClick={resetHistoryWindow}
                  sx={{ color: WA.greenDark, fontSize: 13, borderRadius: '22px' }}>Ke pesan terbaru</Button>
              </Stack>}
              {!anchor && showLatest && <Box sx={{ position: 'relative', flexShrink: 0, zIndex: 2 }}>
                <IconButton aria-label="Ke pesan terbaru" onClick={jumpToLatest}
                  sx={{ position: 'absolute', right: 18, bottom: 12, width: 42, height: 42, borderRadius: '50% !important',
                    bgcolor: WA.panel, color: WA.meta, boxShadow: '0 2px 6px #0003', '&:hover': { bgcolor: WA.listHover } }}>
                  <KeyboardDoubleArrowDownIcon />
                </IconButton>
              </Box>}
              {convo?.needs_human && <Box sx={{ px: 2, py: 1.25, bgcolor: alpha('#ed6c02', 0.1), borderTop: `1px solid ${WA.border}`, color: WA.text }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ justifyContent: 'space-between', alignItems: { sm: 'center' } }}>
                  <Box><Typography sx={{ fontSize: 13, fontWeight: 700 }}>{convo.handoff?.status === 'handling' ? 'Sedang ditangani CS' : 'Menunggu penanganan CS'}</Typography><Typography sx={{ fontSize: 12 }}>AI dijeda sampai percakapan dikembalikan oleh CS.</Typography></Box>
                  {convo.handoff?.status !== 'handling' && <Button size="small" variant="outlined" disabled={claimHandoff.isPending} onClick={() => claimHandoff.mutate(sender, { onError: () => swalToast('Percakapan belum bisa diambil. Periksa apakah CS lain sudah menangani.', 'error') })}>Ambil percakapan</Button>}
                </Stack>
                {convo.handoff?.summary && <Box component="details" sx={{ mt: .75 }}><Typography component="summary" sx={{ fontSize: 12, cursor: 'pointer' }}>Lihat ringkasan pengalihan</Typography><Typography sx={{ fontSize: 12, whiteSpace: 'pre-wrap', mt: .75 }}>{convo.handoff.summary}</Typography></Box>}
              </Box>}

              {ownedByOtherCS && <Typography variant="body2" sx={{ px: 2, py: 1, bgcolor: alpha('#ed6c02', 0.1) }}>Percakapan ditangani {selectedWork?.assigned_name || 'CS lain'}.</Typography>}
              {selection && <MessageSelectionBar selected={selection} stars={stars} saving={savingStars} onMark={markStars}
                agentId={agentId} token={convo?.media_token || ''} files={downloadSelection}
                onDownload={failed => setPicked(failed.length ? new Map([...selection].filter(([, item]) => failed.includes(item.id))) : null)}
                onRelay={relaySelection.length ? () => setRelaying(relaySelection) : undefined}
                onClose={() => setPicked(null)} onForward={() => setForwarding([...selection.values()])} />}
              {!selection && conversationReady && !blocked && peer?.ask && !peer.saved && !selectedContact?.name &&
                whatsappConnected && !convo?.internal_notification_recipient && !ignoredNumbers.has(sender) &&
                <UnknownNumber add={openContactForm} block={changeBlock} ignore={() => ignoreNumbers([sender], true)} />}
              <Box sx={{ display: selection ? 'none' : 'contents' }}>
              {groupBlocked ? <Typography role="status" sx={{ p: 2, bgcolor: WA.panelHeader, color: WA.meta, textAlign: 'center', fontSize: 14 }}>{groupBlocked}</Typography> :
              blocked ? <BlockedNotice unblock={changeBlock} /> : selectedContact?.read_only || senderIsReadOnly ? <Typography sx={{ px: 2, py: 2, bgcolor: WA.panelHeader, color: WA.meta, fontSize: 13 }}>Chat layanan WhatsApp hanya dapat dibaca.</Typography> : <Box component="fieldset" disabled={ownedByOtherCS} sx={{ m: 0, p: 0, border: 0, minWidth: 0, opacity: ownedByOtherCS ? 0.6 : 1 }}>
              <ChatComposer
                canManageInbox={canManageInbox}
                openSchedule={openSchedule}
                canSchedule={directChat && !ownedByOtherCS}
                allowAI={!!aiEnabled}
                key={`${agentId}:${sender}`}
                agentId={agentId}
                sender={sender}
                selectedName={selectedName}
                drafts={drafts}
                receipts={receipts}
                mentionDrafts={mentionDrafts}
                dismissedLinks={dismissedLinks}
                recentStickers={recentStickers}
                sendUnavailable={sendUnavailable}
                onRetryConnection={() => { void statusQuery.refetch(); }}
                replyTo={replyTo}
                onClearReply={clearReply}
                onSend={handleComposerSend}
                dropTargetRef={chatPaneRef}
                onInputNode={setComposerInputNode}
              />
              </Box>}
              </Box>
            </>
          )}
        </Box>
      )}

      {/* Panel sekunder on-demand. Saat ditutup subtree benar-benar di-unmount. */}
      {(() => {
        const panel = panelTab === 'media' ? (
          <MediaGallery key={agentId + ':' + sender} agentId={agentId} sender={sender}
            revoked={revokedMessageIDSet} hidden={hiddenMessageIDs}
            formatDate={time => fmtDayChip(time) + ' · ' + fmtTime(time)}
            onClose={() => setContactSidePanel(null)}
            onNavigate={id => openSearchHit(sender, id)} />
        ) : panelTab === 'search' ? (
          <ChatSearchPanel key={sender} agentId={agentId} sender={sender} onOpen={openSearchHit} stars={stars} messages={convo?.data || []}
            before={convo?.next_before_at && convo.next_before_id && !anchor ? { before_at: convo.next_before_at, before_id: String(convo.next_before_id) } : undefined}
            hasOlder={Boolean(convo?.has_more)} hasNewer={!!convo?.has_newer}
            loading={loadOlderConversation.isPending} onLoadOlder={() => void loadOlderMessages()}
            formatDate={time => fmtDayChip(time) + ' · ' + fmtTime(time)}
            onClose={() => setContactSidePanel(null)} />
        ) : (
          <>
        <Stack
          direction="row"
          sx={{
            px: 1.5,
            alignItems: 'center',
            gap: 1,
            bgcolor: WA.panelHeader,
            color: WA.text,
            minHeight: 56,
            borderBottom: `1px solid ${WA.border}`,
          }}
        >
          <Typography sx={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, color: WA.text }}>{senderIsGroup ? 'Info grup' : 'Detail kontak'}</Typography>
          {isMobile && <InboxPrivacySettings privacy={inboxPrivacy.privacy} toggle={inboxPrivacy.toggle} onBlocked={showBlocklist} onCalls={showCalls} />}
          <IconButton
            size="small"
            onClick={() => setContactSidePanel(null)}
            sx={{ color: WA.meta, width: 36, height: 36, flexShrink: 0, borderRadius: '8px !important', '&:hover': { bgcolor: WA.listHover, color: WA.text } }}
            aria-label="Tutup panel pelanggan"
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>

        {panelTab === 'details' && (
          <>
            <Box data-inbox-private="contact" sx={{ bgcolor: WA.panel, pt: 3, pb: 2.5, px: 2, textAlign: 'center', borderBottom: `1px solid ${WA.border}` }}>
              <Avatar
                src={profilePictureURL(agentId, sender, convo?.media_token || '', photoVersion)}
                sx={{
                  width: 120,
                  height: 120,
                  fontSize: 48,
                  fontWeight: 600,
                  bgcolor: theme => alpha(avatarColor(sender), theme.palette.mode === 'dark' ? 0.2 : 0.25),
                  color: theme => theme.palette.mode === 'dark' ? avatarColor(sender) : '#345464',
                  mx: 'auto',
                  mb: 1.5,
                }}
              >
                {senderIsGroup ? <GroupsOutlinedIcon sx={{ fontSize: 54 }} /> : selectedInitial || <PersonIcon sx={{ fontSize: 54 }} />}
              </Avatar>
              <Typography sx={{ fontWeight: 500, fontSize: 22, color: WA.text, lineHeight: 1.25 }}>
                {selectedName || (senderIsGroup ? 'Grup WhatsApp' : `+${sender}`)}
              </Typography>
              <Typography sx={{ fontSize: 15, color: WA.meta, mt: 0.35 }}>
                {senderIsGroup ? (group?.count ? group.count + ' anggota' : 'Percakapan grup') : `+${sender.replace(/^\+/, '')}`}
              </Typography>
            </Box>

            {senderIsGroup && canManageInbox && whatsappConnected && !group?.left && (
              <GroupDetailsPanel key={agentId + sender} agentId={agentId} jid={sender} onChat={number => openNewChat(number)} />
            )}
            <Button onClick={() => setContactSidePanel('media')} endIcon={<ChevronRightIcon />}
              sx={{ mx: 1.5, mt: 1.5, px: 2, py: 1.5, minHeight: 52, justifyContent: 'space-between', color: WA.text, bgcolor: WA.panel,
                textTransform: 'none', border: '1px solid', borderColor: WA.border, borderRadius: '8px', '&:hover': { bgcolor: WA.listHover } }}>
              Media, tautan, dan dokumen
            </Button>
            {sourceAd && <Box sx={{ mx: 1.5, mt: 1.5 }}><AdSourceDetails ad={sourceAd} /></Box>}
            <Box sx={{ bgcolor: WA.panel, mx: 1.5, mt: 1.5, px: 2, py: 1.5, border: '1px solid', borderColor: WA.border, borderRadius: '8px' }}>
              <Typography sx={{ fontSize: 13, fontWeight: 600, color: WA.greenDark, mb: 1 }}>Tentang</Typography>
              <Stack spacing={1.25}>
                <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
                  {senderIsGroup
                    ? <GroupsOutlinedIcon sx={{ fontSize: 20, color: WA.meta }} />
                    : <PhoneOutlinedIcon sx={{ fontSize: 20, color: WA.meta }} />}
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography data-inbox-private="contact" sx={{ fontSize: 15, color: WA.text }}>
                      {senderIsGroup ? selectedName || 'Grup WhatsApp' : `+${sender.replace(/^\+/, '')}`}
                    </Typography>
                    <Typography sx={{ fontSize: 12.5, color: WA.meta }}>
                      {senderIsGroup ? 'Balasan manual · AI tidak aktif di grup' : 'WhatsApp'}
                    </Typography>
                  </Box>
                  <Tooltip title={senderIsGroup ? 'Salin ID grup' : 'Salin nomor'}>
                    <IconButton size="small" onClick={() => void copyNumber()} aria-label="Salin nomor">
                      <ContentCopyIcon sx={{ fontSize: 18, color: WA.meta }} />
                    </IconButton>
                  </Tooltip>
                </Stack>
                {copyHint && (
                  <Typography sx={{ fontSize: 12, color: WA.greenDark, pl: 4.5 }}>{copyHint}</Typography>
                )}
              </Stack>
            </Box>

            {directChat && <CustomerInfo key={sender} agentId={agentId} sender={sender} crmName={peer?.crm_name}
              customer={customer} connected={whatsappConnected && !blocked} />}
            <Box sx={{ bgcolor: WA.panel, mx: 1.5, mt: 1.5, px: 2, py: 1.5, border: '1px solid', borderColor: WA.border, borderRadius: '8px' }}>
              <Typography sx={{ fontSize: 13, fontWeight: 600, color: WA.greenDark, mb: 1 }}>Label WhatsApp</Typography>
              {(selectedContact?.labels || []).length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  Chat ini belum punya label.
                </Typography>
              ) : (
                <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', gap: 0.75, mb: 1 }}>
                  {(selectedContact?.labels || []).map((label) => (
                    <Chip
                      key={label.label_id}
                      size="small"
                      label={label.name}
                      sx={{ bgcolor: alpha(waLabelColor(label.color), 0.14), color: WA.text, fontWeight: 600 }}
                    />
                  ))}
                </Stack>
              )}
              <Button
                size="small" variant="outlined" startIcon={<LabelOutlinedIcon />}
                onClick={() => setLabelsTarget({ sender, name: selectedName || `+${sender}` })}
                sx={{ borderRadius: '8px', textTransform: 'none' }}
              >
                Atur label
              </Button>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
                Perubahan label terhubung ke WhatsApp.
              </Typography>
            </Box>

            <Box sx={{ bgcolor: WA.panel, mx: 1.5, mt: 1.5, px: 2, py: 1.75, border: '1px solid', borderColor: WA.border, borderRadius: '8px' }}>
              <Typography sx={{ fontSize: 13.5, fontWeight: 700, color: WA.greenDark, mb: 1.25 }}>Info chat</Typography>
              <Stack spacing={0.85}>
                <InfoRow
                  label="Asisten AI"
                  value={
                    convo?.internal_notification_recipient ? 'Nonaktif untuk nomor notifikasi CS' : convo?.needs_human || workPausesAI ? 'Dijeda · menunggu penanganan CS' : aiEnabled && convo?.manual_pause_until
                      ? `Off sampai ${fmtTime(convo.manual_pause_until)}`
                      : aiEnabled
                        ? 'Aktif'
                        : 'Nonaktif'
                  }
                />
                <InfoRow
                  label="Aktivitas terakhir"
                  value={
                    selectedContact?.last_at
                      ? new Date(selectedContact.last_at).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: INBOX_TZ,
                        })
                      : '—'
                  }
                />
                {selectedContact?.last_msg && (
                  <Box>
                    <Typography sx={{ fontSize: 12.5, color: WA.meta, mb: 0.25 }}>Pesan terakhir</Typography>
                    <Typography sx={{ fontSize: 14, color: WA.text, lineHeight: 1.4 }}>
                      {selectedContact.last_msg}
                    </Typography>
                  </Box>
                )}
              </Stack>
            </Box>

            {briefQ.data?.summary && (
              <Box sx={{ bgcolor: WA.panel, mx: 1.5, mt: 1.5, px: 2, py: 1.75, border: '1px solid', borderColor: WA.border, borderRadius: '8px' }}>
                <Typography sx={{ fontSize: 13.5, fontWeight: 700, color: WA.greenDark, mb: 1 }}>Ringkasan</Typography>
                <Typography sx={{ fontSize: 13.5, color: WA.text, lineHeight: 1.45 }}>
                  {briefQ.data.summary}
                </Typography>
              </Box>
            )}

            <Box sx={{ px: 2, py: 2, display: 'flex', flexDirection: 'column', gap: 1, mb: 1 }}>
              {convo?.needs_human && (
                <Button
                  fullWidth
                  variant="contained"
                  startIcon={<TaskAltIcon />}
                  onClick={() => {
                    resumeBot.mutate(sender);
                    setContactSidePanel(null);
                  }}
                  disabled={resumeBot.isPending}
                  sx={{ bgcolor: WA.green, '&:hover': { bgcolor: WA.greenDark }, textTransform: 'none', boxShadow: 'none' }}
                >
                  Selesai, kembalikan ke AI
                </Button>
              )}
              {canManageInbox && (
                <Button
                  fullWidth
                  color="error"
                  variant="outlined"
                  startIcon={deleteConvo.isPending ? <CircularProgress size={16} color="inherit" /> : <DeleteIcon />}
                  onClick={() => { void deleteConversation(sender); }}
                  disabled={deleteConvo.isPending || deletingSender === sender}
                  sx={{ textTransform: 'none' }}
                >
                  Hapus chat dari inbox
                </Button>
              )}
              <Typography sx={{ fontSize: 11.5, color: WA.meta, lineHeight: 1.4, textAlign: 'center' }}>
                Hanya menghapus di Inbox aplikasi. Chat di HP pelanggan tetap aman.
              </Typography>
            </Box>
          </>
        )}

          </>
        );
        if (isMobile) {
          if (!contactSidePanel || !sender) return null;
          // Panel lokal tanpa MUI Modal/Drawer: tidak menyentuh body, tidak
          // memasang backdrop global, dan langsung hilang saat ditutup.
          return (
            <Box
              data-chatloop-role="inbox-mobile-side-panel"
              sx={{
                position: 'absolute',
                inset: 0,
                zIndex: 12,
                display: 'flex',
                flexDirection: 'column',
                minHeight: 0,
                overflowY: 'auto',
                bgcolor: WA.chatBg,
              }}
            >
              {panel}
            </Box>
          );
        }
        return sender && contactSidePanel ? (
          <Box
            data-chatloop-role="inbox-desktop-side-panel"
            sx={{
              width: { md: 370, lg: 'clamp(340px, 27vw, 410px)' },
              position: 'relative',
              zIndex: 12,
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              overflowY: 'auto',
              bgcolor: WA.chatBg,
              borderLeft: `1px solid ${WA.border}`,
            }}
          >
            {panel}
          </Box>
        ) : null;
      })()}

      {relaying && sender && relaying.every(m => m.sender === sender) && <RelayDialog key={agentId + ':' + sender} agentId={agentId} sender={sender}
        messages={relaying} contacts={contacts || []} unavailable={sendUnavailable}
        close={sent => { setRelaying(null); if (sent) setPicked(null); }} />}
      <Suspense fallback={<LoadingInboxTool />}>
        {inviteCode && manage && <GroupInviteDialog key={preferenceScope + inviteCode} agentId={agentId}
          code={inviteCode} close={() => setInviteCode('')} open={openNewChat} />}
        {newChat === 'group' && canManageInbox && <GroupAdminDialog key={preferenceScope} scope={preferenceScope} group="" agentId={agentId}
          close={() => setNewChat('chat')} onCreated={openNewChat} />}
        {accountTool === 'profile' && canManageInbox && <WhatsAppAccount key={preferenceScope} agentId={agentId}
          close={() => setAccountTool(undefined)} />}
        {accountTool === 'channels' && canManageInbox && <WhatsAppChannels key={preferenceScope} agentId={agentId} close={() => setAccountTool(undefined)} />}
        {accountTool === 'notifications' && <DesktopNotifications scope={preferenceScope} name={agentName} close={() => setAccountTool(undefined)} />}
        {accountTool === 'calls' && <CallHistory key={preferenceScope} agentId={agentId} open={selectContact} close={() => setAccountTool(undefined)}
          settings={showCalls && (() => { setAccountTool(undefined); showCalls(); })} />}
        {leaveTarget && leaveTarget === sender && manage && <LeaveGroup key={preferenceScope + sender} agentId={agentId} group={sender}
          name={selectedName || 'Grup WhatsApp'} close={() => setLeaveTarget('')} />}
        {detail && detail.sender === sender && <MessageInfo key={preferenceScope + detail.id} agentId={agentId} message={detail} close={() => setDetail(undefined)} />}
        {callsOpen && canManageInbox && <CallRulesDialog agentId={agentId} close={() => setCallsOpen(false)} />}
        {chatTool?.sender === sender && chatTool.kind === 'group' && manage && <GroupAdminDialog key={preferenceScope + sender} scope={preferenceScope} agentId={agentId}
          onPhotoUpdated={() => {
            const version = Date.now();
            setPhotoVersions(prev => ({ ...prev, [preferenceScope + ':' + sender]: version }));
          }}
          groupName={selectedName} shortcut={chatTool.shortcut} group={sender} close={() => setChatTool(null)} />}
        {chatTool?.sender === sender && chatTool.kind === 'expiry' && manage && <ExpiryDialog agentId={agentId}
          name={selectedName || sender} sender={sender} close={() => setChatTool(null)} />}
        {chatTool?.sender === sender && chatTool.kind === 'schedule' && directChat && <InboxScheduleDialog agentId={agentId}
          name={selectedName || sender} sender={sender} close={() => setChatTool(null)} initial="" onScheduled={() => {}}
          allowAI={!!aiEnabled} canSchedule={!blocked && !ownedByOtherCS} />}
        {forget && forget.sender === sender && manage && <ForgetDialog agentId={agentId} message={forget} close={() => setForget(null)}
          onForgotten={() => {
            setOlderHistory(prev => prev.sender === sender ? { ...prev, messages: prev.messages.filter(m => m.id !== forget.id) } : prev);
            setReplyTo(prev => prev?.id === forget.wa_msg_id ? null : prev);
          }} />}
      </Suspense>
      {changeRequest && changeRequest.message.sender === sender && manage && <ChangeMessageDialog key={agentId + ':' + sender}
        agentId={agentId} sender={sender} request={changeRequest} disabled={sendUnavailable}
        close={() => setChangeRequest(null)} onEdited={(reply, edited_at) => {
          setOlderHistory(previous => previous.sender === sender ? { ...previous,
            messages: previous.messages.map(m => m.id === changeRequest.message.id ? {
              ...m, reply, edited_at,
              link_preview_disabled: m.link_preview_disabled && firstInboxLink(m.reply || '') === firstInboxLink(reply),
            } : m),
          } : previous);
        }} />}
      {forwarding && <ForwardTextDialog contacts={contacts || []} sender={sender} drafts={drafts}
        onClose={() => setForwarding(null)}
        onSelect={target => {
          const available = new Set(convo?.data.filter(item => !item.revoked && item.media_type !== 'view_once').map(item => item.id));
          setForwarding(null);
          if (!forwarding.every(part => available.has(part.id)) || drafts.has(target.sender)) {
            swalToast('Pesan tidak tersedia atau chat tujuan sudah punya draf.', 'warning');
            return;
          }
          const text = forwarding.map(part => part.text).join('\n');
          if (text.length > MAX_COMPOSER_TEXT_LENGTH) {
            swalToast('Teks terlalu panjang. Pilih lebih sedikit pesan.', 'warning');
            return;
          }
          setPicked(null);
          mentionDrafts.delete(target.sender);
          drafts.set(target.sender, text);
          openNewChat(target.sender, target.name);
        }} />}

      {peerAction && (peerAction.kind === 'list' || peerAction.sender === sender) &&
        <InboxPeerDialog action={peerAction} agentId={agentId} close={() => setPeerAction(null)} />}
      {newChat === 'chat' && <NewChatDialog agentId={agentId} agentName={agentName} scope={preferenceScope} inbox={contacts}
        allowWhatsApp={canManageInbox && whatsappConnected} inboxError={contactsError} refreshInbox={() => void refetchContacts()}
        onCreateGroup={canManageInbox ? () => setNewChat('group') : undefined}
        initialSearch={search} onClose={() => setNewChat(null)} onOpen={openNewChat} />}

      <ChatLabelsDialog
        key={labelsTarget?.sender || ''}
        open={labelsTarget !== null}
        onClose={() => setLabelsTarget(null)}
        agentId={agentId}
        sender={labelsTarget?.sender || ''}
        contactName={labelsTarget?.name || ''}
      />

      <Dialog open={!!visionTarget} onClose={() => !reanalyzeImage.isPending && setVisionTarget(null)} fullWidth maxWidth="sm">
        <DialogTitle>Analisis ulang gambar</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Kosongkan instruksi untuk analisis umum, atau jelaskan detail yang perlu diperiksa. Hasil baru menggantikan
            analisis lama tanpa mengirim pesan ke pelanggan.
          </Typography>
          <TextField
            fullWidth
            multiline
            minRows={3}
            autoFocus
            label="Instruksi khusus (opsional)"
            placeholder="Contoh: Baca warna dan ukuran yang terlihat, lalu cocokkan dengan katalog produk."
            value={visionInstruction}
            onChange={(event) => setVisionInstruction(event.target.value.slice(0, 800))}
            helperText={`${visionInstruction.length}/800`}
          />
          {visionError && (
            <Alert severity="error" sx={{ mt: 1.5 }}>
              {visionError}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setVisionTarget(null)} disabled={reanalyzeImage.isPending}>
            Batal
          </Button>
          <Button
            variant="contained"
            startIcon={
              reanalyzeImage.isPending ? <CircularProgress size={16} color="inherit" /> : <AutoAwesomeIcon />
            }
            onClick={() => void runReanalysis()}
            disabled={reanalyzeImage.isPending}
          >
            Analisis sekarang
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
