// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { normalizePhone } from '../services/phone';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
 memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type ClipboardEvent as ReactClipboardEvent, type ReactNode, type RefObject, type UIEvent,
} from 'react';
import {
  Box, Typography, TextField, IconButton, Stack, Chip, Button, CircularProgress,
  Avatar, Dialog, DialogTitle, DialogContent, DialogActions, Alert, Collapse,
  Tooltip, InputAdornment, useMediaQuery, Popover, Menu, MenuItem, ListItemIcon,
} from '@mui/material';
import { useTheme, alpha, styled } from '@mui/material/styles';
import SendIcon from '@mui/icons-material/Send';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import CloseIcon from '@mui/icons-material/Close';
import DeleteIcon from '@mui/icons-material/Delete';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlined';
import CallMessage from './inbox/CallMessage';
import ConversationWorkBar from './inbox/ConversationWorkBar';
import ConversationBriefBar from './inbox/ConversationBriefBar';
import ConversationWorkFilter from './inbox/ConversationWorkFilter';
import PinnedMessagesBar from './inbox/PinnedMessagesBar';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import { matchesWorkFilter, useConversationWork, type WorkFilter } from '../conversationWork';
import MessageActions from './inbox/MessageActions';
import MediaDownloadButton from './inbox/MediaDownloadButton';
import InboxPrivacySettings from './inbox/InboxPrivacySettings';
import { useInboxPrivacy } from './inbox/useInboxPrivacy';
import LinkifiedText from './inbox/WhatsAppText';
import { deliveryPresentation, isOutgoingHistoryMessage, messageActions, REACTION_EMOJIS } from './inbox/messagePresentation';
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
import VolumeUpOutlinedIcon from '@mui/icons-material/VolumeUpOutlined';
import VolumeOffOutlinedIcon from '@mui/icons-material/VolumeOffOutlined';
import PersonOutlineOutlinedIcon from '@mui/icons-material/PersonOutlineOutlined';
import {
  useContacts, useConversation, useConversationBrief, useRefreshConversationBrief,
  useSendMessage, useSendMedia, postAgentTyping, useRevokeMessage, useResumeBot, useClaimHandoff, useReanalyzeImage,
  useDeleteInboxConversation,
  useSendReaction,
  useHistorySyncStatus, useRequestHistorySync,
  useMarkConversationRead,
  useLoadOlderConversation,
  useLabels,
  useSetInboxArchived,
  useAgentStatus,
  useLinkPreview,
} from '../hooks';
import TemplatePicker from './TemplatePicker';
import { useTemplateShortcuts } from './inbox/useTemplateShortcuts';
import VoiceNoteRecorder from './VoiceNoteRecorder';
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

import { inboxPalette, useInboxPalette } from './inbox/palette';
import GroupDetailsPanel from './inbox/GroupDetailsPanel';
import ChatLabelsDialog from './inbox/ChatLabelsDialog';
import { useDebouncedValue } from '../useDebouncedValue';

const CHAT_EMOJIS = [
  '😀', '😃', '😄', '😁', '😊', '🙂', '😉', '😍',
  '🥰', '😘', '😎', '🤗', '🤔', '😅', '😂', '🤣',
  '🙏', '👍', '👎', '👏', '🙌', '🤝', '👌', '💪',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🤍', '✨',
  '🎉', '🔥', '✅', '❌', '⚠️', '📌', '📦', '🚚',
  '💬', '📞', '💳', '💰', '🧾', '⏰', '📍', '🏠',
];

type InboxFilter = 'all' | 'unread' | 'read' | 'handoff' | 'groups';
type ContactSidePanel = 'details' | null;

const CONTACT_RENDER_BATCH = 80;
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

type ComposerAttachment = {
  file: File;
  previewURL: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  voiceNote?: boolean;
  audioSeconds?: number;
};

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

function formatComposerFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

function composerSendErrorMessage(error: unknown, hasFile: boolean): string {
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
    return 'Pengiriman terlalu lama. Composer sudah diaktifkan kembali; periksa chat sebelum mencoba ulang agar pesan tidak terkirim ganda.';
  }
  return hasFile
    ? 'Media belum berhasil dikirim. File dan caption tetap tersedia untuk dicoba kembali.'
    : 'Pesan belum berhasil dikirim. Teks tetap tersedia untuk dicoba kembali.';
}

type ConversationHistoryWindow = {
  sender: string;
  messages: ChatMsg[];
  nextBeforeAt?: string | null;
  nextBeforeID?: number;
  hasMore: boolean;
};

const labelPalette = ['#00a884', '#53bdeb', '#a855f7', '#f59e0b', '#ef4444', '#06b6d4', '#84cc16', '#ec4899'];
function waLabelColor(value?: number) {
  return labelPalette[Math.abs(value || 0) % labelPalette.length];
}

function HistorySyncNotice({
  status,
}: {
  status?: HistorySyncStatus;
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

  // Banner adalah umpan balik singkat, bukan keadaan modal. Kegagalan diberi
  // waktu baca lebih panjang tetapi tetap hilang agar area chat tidak terasa
  // terkunci; percobaan sinkron berikutnya memiliki statusKey baru.
  useEffect(() => {
    if (!status || syncing) return undefined;
    const delay = failed ? 12_000 : stillStale ? 8_000 : 4_000;
    const t = window.setTimeout(() => setHiddenStatusKey(statusKey), delay);
    return () => window.clearTimeout(t);
  }, [failed, status, statusKey, stillStale, syncing]);

  if (!status || hidden) return null;
  if (status.state !== 'syncing' && status.state !== 'failed' && status.state !== 'completed') return null;

  let text: string;
  if (syncing) {
    const progress = status.progress > 0 ? ` ${Math.min(status.progress, 99)}%` : '';
    text = `Menyinkronkan…${progress}`;
    if (status.imported > 0) text += ` · ${status.imported} pesan`;
  } else if (failed) {
    text = status.error || status.message || 'Sinkronisasi belum selesai. Periksa status koneksi, lalu coba kembali.';
  } else if (stillStale) {
    text = status.message || 'Riwayat lokal belum lengkap. Belum semua data percakapan tersedia dari WhatsApp.';
  } else if (status.imported > 0) {
    text = status.message || `${status.imported} pesan ditambahkan.`;
  } else {
    text = status.message || 'Tidak ada entri tambahan yang tersimpan. Kelengkapan riwayat belum dapat dipastikan.';
  }
  const warn = failed || (stillStale && !syncing);
  return (
    <Alert
      severity={failed ? 'error' : warn ? 'warning' : 'success'}
      icon={
        syncing
          ? (
            <CircularProgress
              size={16}
              thickness={4.5}
              sx={{ color: 'inherit', display: 'block' }}
            />
          )
          : undefined
      }
      onClose={syncing ? undefined : () => setHiddenStatusKey(statusKey)}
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
      {text}
    </Alert>
  );
}

function WhatsAppConnectionNotice({ status }: { status?: string }) {
  if (!status || status === 'connected') return null;
  const reconnecting = status === 'connecting' || status === 'pairing';
  return (
    <Alert
      severity={reconnecting ? 'warning' : 'error'}
      icon={reconnecting ? <WifiIcon fontSize="small" /> : <WifiOffIcon fontSize="small" />}
      sx={{
        py: 0,
        px: 1.25,
        borderRadius: 0,
        borderBottom: `1px solid ${alpha(reconnecting ? '#ed6c02' : '#d32f2f', 0.2)}`,
        '& .MuiAlert-icon': { py: 0.8, mr: 0.8 },
        '& .MuiAlert-message': { py: 0.75, fontSize: 12, lineHeight: 1.35 },
      }}
    >
      {reconnecting
        ? 'WhatsApp sedang menyambung ulang. Pesan baru dapat terlambat; sinkronisasi tersedia setelah status online.'
        : 'WhatsApp tidak terhubung. Inbox tidak menerima pesan realtime dan data terakhir mungkin belum lengkap. Tautkan kembali di menu Koneksi WhatsApp.'}
    </Alert>
  );
}

function mediaTypeLabel(mediaType?: string) {
  if (mediaType === 'image') return 'foto';
  if (mediaType === 'sticker') return 'stiker';
  if (mediaType === 'video') return 'video';
  if (mediaType === 'audio') return 'audio';
  if (mediaType === 'document') return 'dokumen';
  return 'media';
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
  const [zoom, setZoom] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [mediaExpired, setMediaExpired] = useState(false);
  const [imageURL, setImageURL] = useState('');
  const [retry, setRetry] = useState(0);
  const [inView, setInView] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const url = `/api/agents/${agentId}/media/${m.id}?token=${encodeURIComponent(token)}`;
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
      setImageURL('');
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
        setImageURL(objectURL);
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
    return (
      <>
        <Box
          ref={hostRef}
          sx={{ position: 'relative', width: '100%', minHeight: imageURL || errorText ? 0 : 165, borderRadius: 1, overflow: 'hidden', bgcolor: alpha(WA.meta, 0.08) }}
        >
          {imageURL && (
            <Box
              component="img"
              src={imageURL}
              alt="Media WhatsApp"
              onClick={() => setZoom(imageURL)}
              sx={{ width: '100%', height: 'auto', maxHeight: 360, objectFit: 'contain', borderRadius: 1, display: 'block', cursor: 'pointer' }}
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
        </Box>
        {token && imageURL && <MediaDownloadButton url={url} message={m} cachedURL={imageURL} />}
        <Dialog open={!!zoom} onClose={() => setZoom(null)} maxWidth="md" onClick={() => setZoom(null)}>
          <Box component="img" src={zoom || ''} alt="" sx={{ maxWidth: '90vw', maxHeight: '85vh', display: 'block' }} />
        </Dialog>
      </>
    );
  }
  if (!token) return <MissingMediaNotice m={m} />;
  if (!inView) {
    const reservedHeight = m.media_type === 'video' ? 180 : m.media_type === 'audio' ? 54 : 48;
    return (
      <Box
        ref={hostRef}
        sx={{ width: '100%', height: reservedHeight, borderRadius: 1, bgcolor: alpha(WA.meta, 0.06) }}
      />
    );
  }
  if (m.media_type === 'audio') {
    return (
      <Stack ref={hostRef} sx={{ width: '100%', overflow: 'hidden' }}>
        <audio src={url} controls preload="none" style={{ width: '100%', height: 40, display: 'block' }} />
        <MediaDownloadButton url={url} message={m} />
      </Stack>
    );
  }
  if (m.media_type === 'video') {
    return (
      <Stack ref={hostRef} sx={{ width: '100%', borderRadius: 1, overflow: 'hidden' }}>
        <video
          src={url}
          controls
          preload="none"
          style={{ width: '100%', maxHeight: 360, aspectRatio: '4 / 3', objectFit: 'contain', borderRadius: 8, display: 'block' }}
        />
        <MediaDownloadButton url={url} message={m} />
      </Stack>
    );
  }
  return (
    <Box ref={hostRef} component="a" href={`${url}&download=1`} download={m.file_name || true} target="_blank" rel="noopener noreferrer" aria-label={`Unduh ${m.file_name || 'dokumen'}`}
      sx={{ display: 'flex', alignItems: 'center', gap: 1.25, p: 1.5, minHeight: 76, minWidth: 0, borderRadius: '6px', bgcolor: alpha(WA.meta, 0.08), color: WA.text, textDecoration: 'none', '&:hover': { bgcolor: alpha(WA.meta, 0.14) } }}>
      <InsertDriveFileOutlinedIcon sx={{ fontSize: 34, color: WA.meta, flexShrink: 0 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: 13.5, lineHeight: 1.4, fontWeight: 500, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }} title={m.file_name}>{m.file_name || 'Dokumen'}</Typography>
        <Typography sx={{ fontSize: 11, color: WA.meta, mt: 0.5 }}>{m.file_name?.split('.').pop()?.toUpperCase() || 'FILE'} · Unduh</Typography>
      </Box>
      <FileDownloadOutlinedIcon sx={{ fontSize: 23, color: WA.meta, flexShrink: 0 }} />
    </Box>
  );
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
  const diffDays = (Date.now() - d.getTime()) / 86400000;
  if (diffDays < 7) {
    return d.toLocaleDateString('id-ID', { weekday: 'short', timeZone: INBOX_TZ });
  }
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', timeZone: INBOX_TZ });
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

function mediaPreviewLabel(m: Pick<ChatMsg, 'message' | 'media_type' | 'file_name' | 'reply'>) {
  const message = cleanHistoryMediaText(m.message);
  const reply = cleanHistoryMediaText(m.reply);
  if (message) return message;
  if (reply) return reply;
  if (m.media_type === 'image') return '📷 Foto';
  if (m.media_type === 'sticker') return '🌟 Stiker';
  if (m.media_type === 'video') return '🎥 Video';
  if (m.media_type === 'audio') return '🎵 Audio';
  if (m.media_type === 'document') return `📄 ${m.file_name || 'Dokumen'}`;
  return 'Pesan';
}

function avatarColor(seed: string) {
  const colors = ['#0f6cbd', '#53bdeb', '#a855f7', '#f59e0b', '#ef4444', '#06b6d4', '#84cc16', '#ec4899'];
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return colors[h % colors.length];
}

function contactInitial(...names: Array<string | undefined>) {
  for (const name of names) {
    const letter = name?.match(/\p{L}/u)?.[0];
    if (letter) return Array.from(letter.toLocaleUpperCase('id-ID'))[0];
  }
  return '';
}

function profilePictureURL(agentId: number, sender: string, token: string) {
  if (!agentId || !sender || !token) return undefined;
  return `/api/agents/${agentId}/profile-picture?sender=${encodeURIComponent(sender)}&token=${encodeURIComponent(token)}`;
}

/** Avatar foto profil: baru fetch saat baris masuk viewport (hemat bandwidth + WA API). */
const LazyContactAvatar = memo(function LazyContactAvatar({
  agentId, sender, mediaToken, name, profileName, isGroup,
}: {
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
      src={active ? profilePictureURL(agentId, sender, mediaToken) : undefined}
      slotProps={{ img: { loading: 'lazy', decoding: 'async' } }}
      sx={{
        width: 44,
        height: 44,
        fontSize: 16,
        fontWeight: 600,
        bgcolor: avatarColor(sender),
        color: '#fff',
        flexShrink: 0,
      }}
    >
      {isGroup ? <GroupsOutlinedIcon sx={{ fontSize: 21 }} /> : initial || <PersonOutlineOutlinedIcon sx={{ fontSize: 23 }} />}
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
    void fetch(`/api/agents/${agentId}/media/${messageId}?token=${encodeURIComponent(token)}`, {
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
  side, tag, time, name, replyPreview, onReply, onOpenReply, onRevoke, copyText, replyUnavailable, media = false, onAnalyze, analysisLabel, children, deliveryStatus, reactions, onReact, myReaction, agentId, mediaToken,
}: {
  side: 'left' | 'right';
  tag?: string;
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
  reactions?: { emoji: string; reactor_name?: string; mine?: boolean }[];
  onReact?: (emoji: string) => void;
  myReaction?: string;
  agentId?: number;
  mediaToken?: string;
}) {
  const WA = useInboxPalette();
  const isLeft = side === 'left';
  const delivery = deliveryPresentation(deliveryStatus || '');
  const quoteText = replyPreview?.text || '';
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
      sx={{
        alignSelf: isLeft ? 'flex-start' : 'flex-end',
        maxWidth: { xs: '92%', sm: '82%', md: '75%', lg: 560 },
        display: 'flex',
        flexDirection: isLeft ? 'row' : 'row-reverse',
        alignItems: 'flex-end',
        gap: 0.5,
        '&:hover .message-actions, &:focus-within .message-actions': { opacity: 1 },
        '&:hover .reaction-bar, &:focus-within .reaction-bar': { opacity: 1, pointerEvents: 'auto', transform: 'translateY(0)' },
      }}
    >
      <Box sx={{ position: 'relative', minWidth: 0 }}>
        {onReact && (
          <Box
            className="reaction-bar"
            role="group"
            aria-label="Beri reaksi emoji"
            sx={{
              position: 'absolute',
              top: -18,
              ...(isLeft ? { left: 6 } : { right: 6 }),
              zIndex: 3,
              display: 'flex',
              gap: 0.25,
              p: 0.4,
              borderRadius: '999px',
              bgcolor: WA.panel,
              border: '1px solid',
              borderColor: WA.border,
              boxShadow: '0 6px 18px rgba(0, 0, 0, 0.14)',
              opacity: 0,
              pointerEvents: 'none',
              transform: 'translateY(3px)',
              transition: 'opacity 140ms ease, transform 140ms ease',
              '@media (hover: none), (pointer: coarse)': { display: 'none' },
              '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
            }}
          >
            {REACTION_EMOJIS.map((emoji) => {
              const active = myReaction === emoji;
              return (
                <IconButton
                  key={emoji}
                  size="small"
                  aria-label={active ? `Cabut reaksi ${emoji}` : `Beri reaksi ${emoji}`}
                  aria-pressed={active}
                  title={active ? 'Klik lagi untuk mencabut' : emoji}
                  onClick={(event) => {
                    event.stopPropagation();
                    onReact(active ? '' : emoji);
                  }}
                  sx={{
                    width: 30, height: 30, minWidth: 30, minHeight: 30, p: 0, fontSize: 16, lineHeight: 1,
                    borderRadius: '999px',
                    bgcolor: active ? alpha(WA.green, 0.16) : 'transparent',
                    '&:hover': { bgcolor: alpha(WA.green, 0.12), transform: 'scale(1.12)' },
                    transition: 'transform 120ms ease, background-color 120ms ease',
                    '@media (prefers-reduced-motion: reduce)': { transition: 'none', '&:hover': { transform: 'none' } },
                  }}
                >
                  {emoji}
                </IconButton>
              );
            })}
          </Box>
        )}
        <Box
          data-inbox-private={isLeft ? 'incoming' : 'outgoing'}
          sx={{
            pl: media ? '4px' : 1.5,
            pr: media ? '4px' : 1.5,
            pt: media ? '4px' : 1.25,
            pb: media ? '4px' : 0.75,
            width: media ? { xs: 260, sm: 300 } : undefined,
            maxWidth: '100%',
            borderRadius: '8px',
            bgcolor: isLeft ? WA.bubbleIn : WA.bubbleOut,
            border: '1px solid',
            borderColor: isLeft ? WA.bubbleBorderIn : WA.bubbleBorderOut,
            color: WA.text,
            whiteSpace: 'normal',
            wordBreak: 'break-word',
            fontSize: '14.5px',
            lineHeight: 1.45,
            boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
          }}
        >
          {name && (
            <Typography data-message-author sx={{ fontSize: 12.5, fontWeight: 600, color: WA.greenDark, lineHeight: 1.35, mb: 0.5, px: media ? 0.75 : 0, pt: media ? 0.5 : 0, overflowWrap: 'anywhere' }}>
              {name}
            </Typography>
          )}
          {replyPreview && quoteText && (
            <Box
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
                borderColor: WA.green,
                pl: 0.75,
                pr: 0.45,
                py: 0.35,
                mb: 0.5,
                bgcolor: isLeft ? 'rgba(0,0,0,0.04)' : 'rgba(0,0,0,0.05)',
                borderRadius: '0 4px 4px 0',
                fontSize: '0.8rem',
                lineHeight: 1.3,
                color: WA.meta,
                maxHeight: 56,
                overflow: 'hidden',
                cursor: onOpenReply ? 'pointer' : 'default',
                transition: 'background-color 0.15s',
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                '&:hover': onOpenReply ? { bgcolor: 'rgba(0,0,0,0.09)' } : undefined,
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
                      color: WA.greenDark,
                      mb: 0.1,
                    }}
                  >
                    {quoteLabel}
                  </Typography>
                )}
                <Typography
                  component="div"
                  noWrap={!showThumb}
                  sx={{
                    fontSize: '0.8rem',
                    lineHeight: 1.3,
                    color: WA.meta,
                    display: '-webkit-box',
                    WebkitLineClamp: quoteLabel ? 2 : 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    whiteSpace: showThumb ? 'normal' : undefined,
                  }}
                >
                  {quoteText}
                </Typography>
              </Box>
            </Box>
          )}
          <MessageActions onAnalyze={onAnalyze} analysisLabel={analysisLabel} onReply={onReply} onRevoke={onRevoke} text={copyText} outgoing={!isLeft} replyUnavailable={replyUnavailable} onReact={onReact} myReaction={myReaction} />
          {children}
          {reactions && reactions.length > 0 && (
            <Stack direction="row" spacing={0.5} sx={{ mt: 0.5, flexWrap: 'wrap' }}>
              {reactions.map((reaction, reactionIdx) => (
                <Box
                  key={`${reaction.emoji}-${reactionIdx}`}
                  title={reaction.mine ? 'Anda' : reaction.reactor_name || ''}
                  sx={{ px: 0.55, py: 0.05, borderRadius: 999, bgcolor: WA.searchBg, fontSize: 12.5, lineHeight: 1.6, boxShadow: '0 1px 2px rgba(16,24,40,0.12)' }}
                >
                  {reaction.emoji}
                </Box>
              ))}
            </Stack>
          )}
          <Stack
            direction="row"
            spacing={0.4}
            sx={{ width: 'max-content', minWidth: 'max-content', justifyContent: 'flex-end', alignItems: 'center', mt: 0.25, mr: media ? 0.5 : 0, ml: 'auto', minHeight: 14, gap: 0.5, whiteSpace: 'nowrap', wordBreak: 'normal', flexWrap: 'nowrap', '& > *': { flexShrink: 0 } }}
          >
            {tag === 'Bot' && <Typography component="span" sx={{ fontSize: 10, color: WA.greenDark, mr: 0.5 }}>Asisten AI</Typography>}
            {time && (
              <Typography component="span" sx={{ fontSize: 11, color: WA.meta, lineHeight: 1, userSelect: 'none' }}>
                {time}
              </Typography>
            )}
            {!isLeft && deliveryStatus && (
              <Box component="span" aria-label={delivery.label} title={delivery.label} sx={{ display: 'inline-flex', color: delivery.read ? WA.tick : delivery.icon === 'error' ? 'error.main' : WA.meta, '& svg': { width: 16, height: 16 } }}>
                {delivery.icon === 'double' ? <DoneAllIcon /> : delivery.icon === 'single' ? <DoneIcon /> : delivery.icon === 'error' ? <ErrorOutlineIcon /> : <AccessTimeIcon />}
              </Box>
            )}
          </Stack>
        </Box>
      </Box>
      {/* name unused visually in WA web — keep for a11y */}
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
  ct, selected, onSelect, onDelete, onArchive, onLabels, deleting, leaving, agentId, mediaToken, aiEnabled,
}: {
  ct: Contact;
  selected: boolean;
  onSelect: (sender: string) => void;
  onDelete?: (sender: string) => void;
  onArchive?: (sender: string, archived: boolean) => void;
  onLabels?: (sender: string) => void;
  deleting?: boolean;
  leaving?: boolean;
  agentId: number;
  mediaToken: string;
  aiEnabled: boolean;
}) {
  const WA = useInboxPalette();
  const isGroup = Boolean(ct.is_group || ct.sender.endsWith('@g.us'));
  const label = ct.name || (isGroup ? 'Grup WhatsApp' : `+${ct.sender}`);
  const unreadCount = ct.unread_count ?? 0;
  const lastDelivery = ct.last_from_me ? deliveryPresentation(ct.last_delivery_status || 'sent') : null;
  const canDelete = Boolean(onDelete && !isGroup);
  const [actionsAnchor, setActionsAnchor] = useState<HTMLElement | null>(null);
  return (
    <Box
      sx={{
        width: '100%',
        borderBottom: `1px solid ${WA.border}`,
        bgcolor: selected ? WA.listActive : 'transparent',
        position: 'relative',
        contentVisibility: 'auto',
        containIntrinsicSize: '72px',
        transition: 'opacity 180ms ease, transform 180ms ease, background-color 120ms ease',
        ...(leaving ? { opacity: 0, transform: 'translateX(24px)', pointerEvents: 'none' as const } : null),
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
        '&::before': selected ? {
          content: '""',
          position: 'absolute',
          left: 0,
          top: 8,
          bottom: 8,
          width: 3,
          borderRadius: 2,
          bgcolor: WA.listActiveBar,
        } : undefined,
        '&:hover': { bgcolor: selected ? WA.listActive : WA.listHover },
        '&:hover .conversation-actions, &:focus-within .conversation-actions': { opacity: 1 },
      }}
    >
      <Box
        component="button"
        type="button"
        onClick={() => onSelect(ct.sender)}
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
          pl: 2,
          pr: (onArchive || onLabels || canDelete) ? 7 : 2,
          py: 1.5,
          minHeight: 72,
          cursor: 'pointer',
          '&:focus-visible': { outline: `2px solid ${WA.green}`, outlineOffset: -2 },
        }}
      >
        <LazyContactAvatar
          agentId={agentId}
          sender={ct.sender}
          mediaToken={mediaToken}
          name={ct.name}
          profileName={undefined}
          isGroup={isGroup}
        />
        <Box sx={{ minWidth: 0, flex: 1, border: 0 }}>
          <Stack direction="row" sx={{ width: '100%', justifyContent: 'space-between', alignItems: 'baseline', gap: 1.5, mb: 0.2 }}>
            <Typography
              noWrap
              sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: unreadCount > 0 ? 600 : 500, fontSize: 15, color: WA.text, lineHeight: 1.3 }}
            >
              {label}
            </Typography>
            <Typography
              className="inbox-time"
              sx={{ fontSize: 12, fontWeight: unreadCount > 0 ? 600 : 400, color: unreadCount > 0 || ct.needs_human ? WA.greenDark : WA.meta, flexShrink: 0, fontVariantNumeric: 'tabular-nums', transition: 'opacity 0.12s' }}
            >
              {fmtListTime(ct.last_at)}
            </Typography>
          </Stack>
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 0.75 }}>
            {lastDelivery && (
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
            <Typography
              data-inbox-private="previews"
              noWrap
              sx={{ width: 0, fontSize: 13, fontWeight: unreadCount > 0 ? 500 : 400, color: unreadCount > 0 ? WA.text : WA.meta, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.35 }}
            >
              {ct.preview_stale ? '⚠ ' : ''}
              {ct.last_msg || (isGroup ? 'Riwayat belum tersedia' : ct.name ? `+${ct.sender}` : ' ')}
              {ct.preview_stale ? ' · riwayat belum lengkap' : ''}
            </Typography>
            {ct.labels?.[0] && (
              <Box
                title={ct.labels.map((label) => label.name).join(', ')}
                sx={{
                  maxWidth: 82,
                  height: 19,
                  px: 0.65,
                  borderRadius: 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.4,
                  bgcolor: alpha(waLabelColor(ct.labels[0].color), 0.11),
                  color: waLabelColor(ct.labels[0].color),
                  flexShrink: 0,
                }}
              >
                <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'currentColor', flexShrink: 0 }} />
                <Typography noWrap sx={{ minWidth: 0, fontSize: 10.5, fontWeight: 700 }}>
                  {ct.labels[0].name}{ct.labels.length > 1 ? ` +${ct.labels.length - 1}` : ''}
                </Typography>
              </Box>
            )}
            {ct.pinned && <PushPinOutlinedIcon titleAccess="Chat tersemat" sx={{ fontSize: 16, color: WA.meta, flexShrink: 0 }} />}
            {unreadCount > 0 && (
              <Box
                sx={{
                  minWidth: 20,
                  height: 20,
                  px: 0.6,
                  borderRadius: 10,
                  bgcolor: WA.green,
                  color: '#fff',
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
              <Box
                sx={{
                  minWidth: 20,
                  height: 20,
                  px: 0.6,
                  borderRadius: 10,
                  bgcolor: WA.green,
                  color: '#fff',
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
        </Box>
      </Box>
      {(onArchive || onLabels || (canDelete && onDelete)) && <>
        <IconButton className="conversation-actions" aria-label={`Opsi chat ${label}`} aria-haspopup="menu" aria-expanded={Boolean(actionsAnchor)}
          disabled={deleting} onClick={event => { event.stopPropagation(); setActionsAnchor(event.currentTarget); }}
          sx={{ opacity: actionsAnchor ? 1 : 0, color: WA.meta, position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', bgcolor: selected ? WA.listActive : WA.panel, '@media (hover: none), (pointer: coarse)': { opacity: 1 } }}>
          {deleting ? <CircularProgress size={16} /> : <ExpandMoreIcon />}
        </IconButton>
        <Menu anchorEl={actionsAnchor} open={Boolean(actionsAnchor)} onClose={() => setActionsAnchor(null)}>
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
      </>}

    </Box>
  );
});

/* ─── Virtual contact list — DOM tetap sebesar viewport ─────────────────── */

const VirtualContactList = memo(function VirtualContactList({
  contacts,
  parentRef,
  selectedSender,
  onSelect,
  onDelete,
  onArchive,
  onLabels,
  deletingSender,
  leavingSenders,
  agentId,
  mediaToken,
  aiEnabled,
}: {
  contacts: Contact[];
  parentRef: RefObject<HTMLDivElement | null>;
  selectedSender: string;
  onSelect: (sender: string) => void;
  onDelete?: (sender: string) => void;
  onArchive?: (sender: string, archived: boolean) => void;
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
    estimateSize: () => 72,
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
              ct={ct}
              selected={ct.sender === selectedSender}
              onSelect={onSelect}
              onLabels={onLabels}
              onDelete={onDelete}
              onArchive={onArchive}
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

// Deteksi URL untuk linkifikasi + preview. Sama konservatif dengan backend.
const LINK_URL_RE = /https?:\/\/[^\s<>"')\]]+/g;

/** Potong tanda baca trailing yang bukan bagian URL (titik, koma, kurung tutup). */
function trimLinkPunct(url: string): string {
  return url.replace(/[.,;:!?）】」』"')\]]+$/, '');
}

/** Kartu preview OpenGraph untuk URL pertama dalam pesan (auto, lazy viewport). */
function LinkPreviewCard({
  agentId, url, sx,
}: {
  agentId: number;
  url: string;
  sx?: object;
}) {
  const WA = useInboxPalette();
  const [inView, setInView] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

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
      { rootMargin: '200px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const previewQ = useLinkPreview(agentId, url, inView && !!url);
  const preview = previewQ.data;

  // Host Box selalu dirender agar IntersectionObserver punya elemen untuk
  // di-observe (kalau return null duluan, inView tidak pernah true dan query
  // tidak pernah di-fetch). Isi kartu baru muncul saat preview tersedia.
  return (
    <Box ref={hostRef} sx={{ minWidth: 0, whiteSpace: 'normal', ...sx }}>
      {previewQ.isError || !preview || (!preview.image && !preview.title) ? null : (
        <Box sx={{ mb: 0.75, width: '100%', maxWidth: 440 }}>
          <Box
            component="a"
            href={preview.url || url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            sx={{ textDecoration: 'none', display: 'block' }}
          >
        <Box
          sx={{
            display: 'flex',
            overflow: 'hidden',
            borderRadius: 1,
            border: '1px solid',
            borderColor: alpha(WA.meta, 0.16),
            bgcolor: 'rgba(0,0,0,0.03)',
            '&:hover': { borderColor: alpha(WA.meta, 0.32) },
          }}
        >
          {preview.image && (
            <Box
              component="img"
              src={preview.image}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              sx={{
                width: 76,
                height: 80,
                objectFit: 'cover',
                flexShrink: 0,
                bgcolor: 'action.hover',
              }}
            />
          )}
          <Box sx={{ minWidth: 0, flex: 1, p: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 0.35 }}>
            {preview.site_name && (
              <Typography noWrap sx={{ fontSize: 10.5, fontWeight: 700, color: WA.meta, textTransform: 'uppercase', letterSpacing: 0.4 }}>
                {preview.site_name}
              </Typography>
            )}
            <Typography noWrap sx={{ fontSize: 13, fontWeight: 600, color: WA.text, lineHeight: 1.3 }} title={preview.title}>
              {preview.title}
            </Typography>
            {preview.description && (
              <Typography
                noWrap
                sx={{ fontSize: 11.5, color: WA.meta, lineHeight: 1.35 }}
                title={preview.description}
              >
                {preview.description}
              </Typography>
            )}
          </Box>
        </Box>
      </Box>
        </Box>
      )}
    </Box>
  );
}

/** URL pertama dalam teks (untuk preview), atau null. */
function firstLinkInText(text: string): string | null {
  const match = text.match(LINK_URL_RE);
  if (!match) return null;
  return trimLinkPunct(match[0]);
}

const MessageBlock = memo(function MessageBlock({
  m,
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
  const inboundActions = messageActions(m, 'left');
  const outboundActions = messageActions(m, 'right');
  const myReaction = m.reactions?.find((reaction) => reaction.mine)?.emoji;
  const outgoingMedia = isOutgoingHistoryMessage(m);
  const isGroup = m.sender.endsWith('@g.us');
  const participantPhone = /^([0-9]+)(?::[0-9]+)?@s\.whatsapp\.net$/.exec(m.participant_jid || '')?.[1];
  const author = isGroup ? (m.participant_name || (participantPhone ? `+${participantPhone}` : 'Anggota grup')) : undefined;
  let rawMessage = (m.message || '').trim();
  if (isGroup && m.media_type !== 'system') {
    // Legacy group text included a known author prefix. Never split arbitrary
    // colons in customer text or infer a profile name from message content.
    for (const label of [m.participant_name, participantPhone && `+${participantPhone}`]) {
      if (label && rawMessage.startsWith(`${label}: `)) { rawMessage = rawMessage.slice(label.length + 2); break; }
    }
  }
  if (m.media_type === 'document' && m.file_name && rawMessage === `📄 ${m.file_name}`) rawMessage = '';
  let rawReply = (m.reply || '').trim();
  if (m.media_type === 'audio' && ['🎵 Audio', '🎤 Pesan suara', '🎤 Voice note'].includes(rawReply)) rawReply = '';
  if (m.media_type === 'audio' && ['🎵 Audio', '🎤 Pesan suara', '🎤 Voice note'].includes(rawMessage)) rawMessage = '';
  const visibleMessage = cleanHistoryMediaText(rawMessage)
    || (!m.media_type && historyMediaPrefix.test(rawMessage) ? rawMessage : '');
  const visibleReply = cleanHistoryMediaText(rawReply)
    || (!m.media_type && historyMediaPrefix.test(rawReply) ? rawReply : '');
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
        px: { xs: 1.5, sm: 2 },
        borderRadius: 1,
      }}
    >
      {m.media_type === 'call' && <CallMessage message={m} time={fmtTime(m.created_at)} />}
      {m.media_type !== 'call' && (m.message || (m.media_type && !outgoingMedia)) && (
        <Bubble
          side="left"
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
          copyText={!m.revoked ? visibleMessage : undefined}
          replyUnavailable={!m.revoked && !inboundActions.canReply ? 'Sinkronkan riwayat untuk melengkapi identitas pesan ini.' : undefined}
          reactions={m.reactions}
        >
          {m.revoked ? (
            <Typography sx={{ fontStyle: 'italic', color: WA.meta, fontSize: 13 }}>Pesan ini dihapus</Typography>
          ) : (
            <>
              {hasDownloadableAttachment && m.media_downloadable && !outgoingMedia && <MediaView agentId={agentId} m={m} token={mediaToken} />}
              {hasDownloadableAttachment && !m.media_downloadable && !outgoingMedia && <MissingMediaNotice m={m} />}
              {visibleMessage && (
                <Box sx={{ mt: hasDownloadableAttachment ? 0.5 : 0, px: hasDownloadableAttachment ? 0.75 : 0, fontSize: 'inherit', lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>
                  {!m.from_human && firstLinkInText(visibleMessage) && (
                    <LinkPreviewCard agentId={agentId} url={firstLinkInText(visibleMessage) as string} />
                  )}
                  <LinkifiedText text={visibleMessage} />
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
            side="right"
            name={isGroup ? 'Anda' : undefined}
            media={hasDownloadableAttachment && outgoingMedia && !m.revoked}
            tag={m.from_human ? 'CS' : 'Bot'}
            time={fmtTime(m.created_at)}
            deliveryStatus={!m.revoked && !m.message ? (m.delivery_status || (m.wa_msg_id ? 'sent' : undefined)) : undefined}
            reactions={m.reactions}
            replyPreview={outboundQuote}
            agentId={agentId}
            mediaToken={mediaToken}
            onOpenReply={openOutboundQuote}
            onReply={outboundActions.canReply ? () => onReply(m.wa_msg_id!, visibleReply || mediaPreviewLabel(m)) : undefined}
            onReact={outboundActions.canReact ? (emoji) => onReact(m.wa_msg_id!, emoji) : undefined}
            myReaction={myReaction}
            onRevoke={outboundActions.canRevoke ? () => onRevoke(m.wa_msg_id!) : undefined}
            copyText={!m.revoked ? visibleReply : undefined}
            replyUnavailable={!m.revoked && !outboundActions.canReply ? 'Balasan tersedia setelah pesan terkirim dan ID WhatsApp tercatat.' : undefined}
          >
            {m.revoked ? (
              <Typography sx={{ fontStyle: 'italic', color: WA.meta, fontSize: 13 }}>Pesan ini dihapus</Typography>
            ) : (
              <>
                {hasDownloadableAttachment && m.media_downloadable && outgoingMedia && <MediaView agentId={agentId} m={m} token={mediaToken} />}
                {hasDownloadableAttachment && !m.media_downloadable && outgoingMedia && <MissingMediaNotice m={m} />}
                {visibleReply && (
                  <Box sx={{ whiteSpace: 'pre-wrap', mt: hasDownloadableAttachment ? 0.5 : 0, px: hasDownloadableAttachment ? 0.75 : 0 }}>
                    {firstLinkInText(visibleReply) && (
                      <LinkPreviewCard agentId={agentId} url={firstLinkInText(visibleReply) as string} />
                    )}
                    <LinkifiedText text={visibleReply} />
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
  loadingOlder,
  revealMessageRef,
}: {
  messages: ChatMsg[];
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
      onScroll={onScrollPosition}
      onWheel={onUserScrollStart}
      onTouchStart={onUserScrollStart}
      onPointerDown={onUserScrollStart}
      sx={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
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
          <Typography sx={{ fontSize: 11.5, color: 'inherit' }}>
            {loadingOlder ? 'Memuat 100 pesan lama…' : 'Scroll ke atas untuk memuat pesan lama'}
          </Typography>
        </Box>
      )}
      <Box sx={virtualized ? { height: virtualizer.getTotalSize(), position: 'relative', flexShrink: 0, width: '100%', maxWidth: 860 } : { width: '100%', maxWidth: 860 }}>
      {renderedItems.map(item => {
        const idx = item.index;
        const m = visibleMessages[idx];
        const prev = idx > 0 ? visibleMessages[idx - 1] : null;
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
            <MessageBlock
              m={m}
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
            />
          </Box>
        );
      })}
      </Box>
      {showTyping && (
        <Box sx={{ width: '100%', maxWidth: 860, px: { xs: 1.5, sm: 2 } }}>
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
  sender,
  selectedName,
  replyTo,
  onClearReply,
  onSend,
  dropTargetRef,
  onInputNode,
}: {
  agentId: number;
  sender: string;
  selectedName?: string;
  replyTo: { id: string; text: string; author?: string } | null;
  onClearReply: () => void;
  onSend: (payload: {
    text: string;
    file: File | null;
    voiceNote?: boolean;
    audioSeconds?: number;
    replyTo: { id: string; text: string; author?: string } | null;
  }) => Promise<void>;
  dropTargetRef: RefObject<HTMLDivElement | null>;
  onInputNode: (node: HTMLTextAreaElement | null) => void;
}) {
  const WA = useInboxPalette();
  // Draft disimpan di ref/uncontrolled textarea: karakter biasa tidak memicu
  // render React. State hanya berubah saat transisi kosong <-> berisi agar
  // tombol Kirim dapat diperbarui.
  const [hasText, setHasText] = useState(false);
  const [attachment, setAttachment] = useState<ComposerAttachment | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [dragHint, setDragHint] = useState('Gambar, video, atau dokumen');
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [emojiAnchor, setEmojiAnchor] = useState<HTMLElement | null>(null);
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

  const attachmentRef = useRef<ComposerAttachment | null>(null);
  const draftRef = useRef('');
  const draftRevision = useRef(0);
  const hasTextRef = useRef(false);
  const dragDepth = useRef(0);
  const typingActive = useRef(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingDeadline = useRef(0);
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
    if (node && node.value !== draftRef.current) node.value = draftRef.current;
  }, []);

  const bindMessageInput = useCallback((node: HTMLTextAreaElement | null) => {
    messageInput.current = node;
    onInputNode(node);
  }, [onInputNode]);

  const syncDraftAvailability = useCallback((value: string) => {
    const available = Boolean(value.trim());
    if (hasTextRef.current === available) return;
    hasTextRef.current = available;
    setHasText(available);
  }, []);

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

  const sendTypingPresence = useCallback((to: string, active: boolean) => {
    if (!to) return;
    // Hanya satu request presence boleh hidup. Request lama dibatalkan supaya
    // koneksi lambat tidak menumpuk ketika operator berpindah fokus/chat.
    typingRequest.current?.abort();
    const controller = new AbortController();
    typingRequest.current = controller;
    const requestStartedAt = window.performance.now();
    inboxDebugLog('composer.presence.start', { active });
    void postAgentTyping(agentId, to, active, controller.signal).finally(() => {
      inboxDebugLog('composer.presence.finish', {
        active,
        aborted: controller.signal.aborted,
        duration_ms: Math.round(window.performance.now() - requestStartedAt),
      });
      if (typingRequest.current === controller) typingRequest.current = null;
    });
  }, [agentId]);

  const replaceAttachment = useCallback((nextFile: File | null, voiceNote = false, audioSeconds = 0) => {
    const previous = attachmentRef.current;
    if (previous?.previewURL) URL.revokeObjectURL(previous.previewURL);

    let next: ComposerAttachment | null = null;
    if (nextFile) {
      const kind = composerAttachmentKind(nextFile);
      let previewURL = '';
      if (kind === 'image' || kind === 'video' || kind === 'audio') {
        try {
          previewURL = URL.createObjectURL(nextFile);
        } catch {
          previewURL = '';
        }
      }
      next = { file: nextFile, previewURL, kind, voiceNote, audioSeconds };
    }

    attachmentRef.current = next;
    setAttachment(next);
    setImageDims(null);
    setPreviewFailed(false);
    if (!next && fileInput.current) fileInput.current.value = '';
  }, []);

  const acceptAttachment = useCallback((nextFile: File): boolean => {
    const sizeError = attachmentError(nextFile);
    if (sizeError) {
      swalToast(sizeError, 'error');
      return false;
    }
    if (!composerFileAllowed(nextFile)) {
      swalToast('Format file belum didukung. Pilih gambar, video, audio MP3/M4A/OGG/AAC/AMR, atau dokumen.', 'error');
      return false;
    }
    replaceAttachment(normalizeComposerFile(nextFile));
    return true;
  }, [replaceAttachment]);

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
        void postAgentTyping(agentId, mountedSender, false);
      }
      typingActive.current = false;
      const current = attachmentRef.current;
      if (current?.previewURL) URL.revokeObjectURL(current.previewURL);
      attachmentRef.current = null;
    };
  }, [agentId, sender]);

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
      // Satu pesan satu lampiran: prioritaskan gambar pertama agar drop
      // campuran (gambar + dokumen) tetap terasa mulus.
      const picked = files.find((file) => file.type.startsWith('image/')) || files[0];
      if (files.length > 1) swalToast(`${files.length} berkas dilepas. “${picked.name}” dipakai sebagai lampiran; kirim sisanya satu per satu.`, 'info');
      acceptAttachment(picked);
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
  }, [acceptAttachment, dropTargetRef]);

  const handlePasteFiles = useCallback((event: ReactClipboardEvent) => {
    const files = Array.from(event.clipboardData?.files || []);
    if (!files.length) return;
    event.preventDefault();
    const picked = files.find((file) => file.type.startsWith('image/')) || files[0];
    acceptAttachment(picked);
  }, [acceptAttachment]);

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

  // Deadline scheduler: keystroke hanya memperpanjang deadline pada ref.
  // Tidak ada clearTimeout/setTimeout baru pada setiap karakter; maksimal satu
  // timer dan satu request presence aktif untuk seluruh burst pengetikan.
  const pulseTyping = useCallback(() => {
    const to = senderRef.current;
    if (!to) return;
    typingDeadline.current = window.performance.now() + COMPOSER_TYPING_IDLE_MS;
    if (!typingActive.current) {
      typingActive.current = true;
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
      has_attachment: Boolean(attachmentRef.current),
      typing_active: typingActive.current,
    });
    pulseTyping();
  }, [pulseTyping, syncDraftAvailability, resizeDraft]);

  const handleTemplatePick = useCallback((body: string, attachment?: File) => {
    const filled = body.replace(/\{nama\}/g, selectedName || 'kak');
    const current = draftRef.current;
    writeDraftValue(current ? `${current} ${filled}` : filled);
    if (attachment) acceptAttachment(attachment);
  }, [acceptAttachment, selectedName, writeDraftValue]);

  const templateShortcuts = useTemplateShortcuts({
    agentId,
    inputRef: messageInput,
    onPick: (body, templateAttachment, shortcut) => {
      if (draftRef.current !== shortcut.value) return;
      if (templateAttachment && !acceptAttachment(templateAttachment)) return;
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
    const input = document.activeElement === captionInput.current
      ? captionInput.current
      : messageInput.current;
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

  const doSend = useCallback(async () => {
    if (sendingRef.current) return;
    const sentRevision = draftRevision.current;
    const sentDraft = draftRef.current;
    const payload = {
      text: attachment?.kind === 'audio' ? '' : draftRef.current.trim(),
      file,
      voiceNote: attachment?.voiceNote,
      audioSeconds: attachment?.audioSeconds,
      replyTo,
    };
    if (!payload.file && !payload.text) return;
    activateInboxDebugWindow('composer.send', {
      sender_kind: sender.endsWith('@g.us') ? 'group' : 'customer',
      text_length: payload.text.length,
      has_file: Boolean(payload.file),
    });
    inboxDebugLog('composer.send.start', {
      text_length: payload.text.length,
      has_file: Boolean(payload.file),
    });
    stopTyping();
    sendingRef.current = true;
    setSending(true);
    // Lepaskan draft teks dari request yang sedang berjalan. Textarea langsung
    // kosong dan tetap menerima karakter untuk draft berikutnya seperti WA Web.
    let clearedRevision = sentRevision;
    if (!payload.file) {
      writeDraftValue('');
      clearedRevision = draftRevision.current;
      window.requestAnimationFrame(() => messageInput.current?.focus({ preventScroll: true }));
    }
    try {
      await onSend(payload);
      inboxDebugLog('composer.send.success');
      if (payload.file) {
        // Caption hanya dihapus bila belum diedit selama upload.
        if (attachment?.kind !== 'audio' && draftRevision.current === sentRevision) writeDraftValue('');
        replaceAttachment(null);
      }
    } catch (error) {
      inboxDebugLog('composer.send.error', {
        message: composerSendErrorMessage(error, Boolean(payload.file)),
      });
      // Response request lama tidak boleh menimpa draft berikutnya.
      if (!payload.file && draftRevision.current === clearedRevision) {
        writeDraftValue(sentDraft);
      }
      swalToast(composerSendErrorMessage(error, Boolean(payload.file)), 'error');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }, [attachment, file, onSend, replaceAttachment, replyTo, sender, stopTyping, writeDraftValue]);

  const isBusy = sending;
  const canSend = Boolean(file || hasText) && !isBusy;

  return (
    <>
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

      <Dialog
        open={Boolean(attachment)}
        onClose={() => {
          if (!isBusy) replaceAttachment(null);
        }}
        fullWidth
        maxWidth="sm"
        slotProps={{
          paper: {
            sx: {
              m: { xs: 1, sm: 2 },
              width: { xs: 'calc(100% - 16px)', sm: '100%' },
              maxHeight: 'calc(100dvh - 32px)',
              borderRadius: '8px',
              overflow: 'hidden',
              bgcolor: WA.panel,
              border: `1px solid ${WA.border}`,
              boxShadow: '0 16px 40px rgba(0, 0, 0, 0.18)',
              backgroundImage: 'none',
            },
          },
        }}
      >
        {attachment && (
          <>
            <DialogTitle
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.25,
                py: 1.25,
                px: 2,
                minHeight: 64,
                bgcolor: WA.panel,
                borderBottom: `1px solid ${WA.border}`,
              }}
            >
              <Box
                sx={{
                  width: 40, height: 40, flexShrink: 0, display: 'grid', placeItems: 'center',
                  borderRadius: '8px', bgcolor: alpha(WA.green, 0.12),
                  border: '1px solid', borderColor: alpha(WA.green, 0.22), color: WA.greenDark,
                }}
              >
                {attachment.kind === 'image' ? <ImageOutlinedIcon sx={{ fontSize: 20 }} /> : <InsertDriveFileOutlinedIcon sx={{ fontSize: 20 }} />}
              </Box>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography noWrap title={attachment.file.name} sx={{ fontSize: 14, fontWeight: 600, color: WA.text, lineHeight: 1.35 }}>
                  {attachment.file.name}
                </Typography>
                <Typography noWrap sx={{ fontSize: 12, color: WA.meta, mt: 0.25, fontVariantNumeric: 'tabular-nums' }}>
                  {formatComposerFileSize(attachment.file.size)}
                  {attachment.file.name.split('.').pop() ? ` · ${attachment.file.name.split('.').pop()?.toUpperCase()}` : ''}
                  {imageDims ? ` · ${imageDims.w} × ${imageDims.h} px` : ''}
                  {` · Siap dikirim ke ${selectedName || 'chat ini'}`}
                </Typography>
              </Box>
              <Chip
                size="small"
                label={attachment.kind === 'image' ? 'Gambar' : attachment.kind === 'video' ? 'Video' : attachment.kind === 'audio' ? 'Audio' : 'Dokumen'}
                sx={{ height: 24, flexShrink: 0, fontSize: 11, fontWeight: 600, borderRadius: '6px', bgcolor: alpha(WA.green, 0.12), color: WA.greenDark, border: '1px solid', borderColor: alpha(WA.green, 0.25) }}
              />
              <IconButton
                size="small"
                onClick={() => replaceAttachment(null)}
                disabled={isBusy}
                aria-label="Batalkan lampiran"
                sx={{ color: WA.meta, borderRadius: '8px', '&:hover': { bgcolor: WA.listHover, color: WA.text } }}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            </DialogTitle>
            <DialogContent sx={{ p: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              <Box
                sx={{
                  minHeight: { xs: 240, sm: 380 },
                  maxHeight: 'calc(100dvh - 230px)',
                  flex: 1,
                  display: 'grid',
                  placeItems: 'center',
                  p: { xs: 1.5, sm: 2.5 },
                  overflow: 'hidden',
                  bgcolor: WA.panelAlt,
                }}
              >
                {attachment.kind === 'image' && attachment.previewURL && !previewFailed ? (
                  <Box
                    component="img"
                    src={attachment.previewURL}
                    alt={`Preview ${attachment.file.name}`}
                    decoding="async"
                    onLoad={(event) => {
                      const img = event.currentTarget;
                      if (img.naturalWidth > 0) setImageDims({ w: img.naturalWidth, h: img.naturalHeight });
                    }}
                    onError={() => {
                      if (attachmentRef.current?.previewURL === attachment.previewURL) {
                        setPreviewFailed(true);
                      }
                    }}
                    sx={{
                      display: 'block',
                      maxWidth: '100%',
                      maxHeight: '100%',
                      objectFit: 'contain',
                      borderRadius: '8px',
                      border: `1px solid ${WA.border}`,
                      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.12)',
                      bgcolor: WA.panel,
                    }}
                  />
                ) : attachment.kind === 'video' && attachment.previewURL && !previewFailed ? (
                  <Box
                    component="video"
                    src={attachment.previewURL}
                    controls
                    preload="metadata"
                    onError={() => {
                      if (attachmentRef.current?.previewURL === attachment.previewURL) {
                        setPreviewFailed(true);
                      }
                    }}
                    sx={{
                      display: 'block',
                      width: '100%',
                      maxHeight: '100%',
                      borderRadius: 1,
                      bgcolor: '#111',
                      boxShadow: '0 4px 18px rgba(0, 0, 0, 0.18)',
                    }}
                  />
                ) : attachment.kind === 'audio' && attachment.previewURL ? (
                  <Stack spacing={1} sx={{ width: '100%', maxWidth: 400, textAlign: 'center' }}>
                    <Typography sx={{ fontWeight: 700 }}>{attachment.voiceNote ? 'Voice note' : attachment.file.name}</Typography>
                    <audio src={attachment.previewURL} controls preload="metadata" style={{ width: '100%' }} />
                  </Stack>
                ) : (
                  <Stack spacing={1} sx={{ alignItems: 'center', maxWidth: 360, textAlign: 'center', px: 2 }}>
                    <Box
                      sx={{
                        width: 76,
                        height: 76,
                        display: 'grid',
                        placeItems: 'center',
                        borderRadius: 1,
                        bgcolor: WA.panel,
                        color: WA.greenDark,
                        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.10)',
                      }}
                    >
                      <InsertDriveFileOutlinedIcon sx={{ fontSize: 40 }} />
                    </Box>
                    <Typography sx={{ fontSize: 14, fontWeight: 700, color: WA.text, wordBreak: 'break-word' }}>
                      {attachment.file.name}
                    </Typography>
                    {previewFailed && (
                      <Typography sx={{ fontSize: 12, color: WA.meta }}>
                        Browser tidak dapat menampilkan preview file ini, tetapi file tetap dapat dikirim.
                      </Typography>
                    )}
                  </Stack>
                )}
              </Box>

              <Stack
                spacing={1.25}
                sx={{ p: 2, pt: 1.5, bgcolor: WA.panel, borderTop: `1px solid ${WA.border}` }}
              >
                {attachment.kind === 'audio' ? <Typography variant="body2" sx={{ textAlign: 'center', color: WA.meta }}>
                  Audio dikirim tanpa caption. Teks yang sudah diketik tetap tersimpan untuk pesan berikutnya.
                </Typography> : <ComposerTextarea
                  ref={bindCaptionInput}
                  autoFocus
                  rows={3}
                  maxLength={MAX_COMPOSER_TEXT_LENGTH}
                  aria-label="Caption lampiran"
                  placeholder="Tambahkan caption…"
                  defaultValue=""
                  onInput={(event) => handleDraftInput(event.currentTarget)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      void doSend();
                    }
                  }}
                  onBlur={stopTyping}
                  disabled={isBusy}
                  sx={{
                    height: 72,
                    minHeight: 72,
                    maxHeight: 72,
                    px: 1.5,
                    py: 1.25,
                    bgcolor: WA.composerBg,
                    border: `1px solid ${WA.border}`,
                    borderRadius: '8px',
                    fontSize: 14.5,
                    lineHeight: '21px',
                    '&:focus': { borderColor: WA.green, boxShadow: `0 0 0 2px ${alpha(WA.green, 0.22)}` },
                  }}
                />}
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <Typography sx={{ flex: 1, minWidth: 0, fontSize: 12, color: WA.meta, display: { xs: 'none', sm: 'block' } }}>
                    {attachment.kind === 'audio' ? 'Periksa audio, lalu kirim.' : 'Enter untuk kirim · Shift+Enter untuk baris baru'}
                  </Typography>
                  <Button
                    variant="outlined"
                    onClick={() => replaceAttachment(null)}
                    disabled={isBusy}
                    sx={{ height: 40, px: 2, borderRadius: '8px', textTransform: 'none', fontWeight: 600, color: WA.text, borderColor: WA.border, bgcolor: WA.panel, '&:hover': { bgcolor: WA.listHover, borderColor: WA.border } }}
                  >
                    Batal
                  </Button>
                  <Button
                    variant="contained"
                    onClick={() => void doSend()}
                    disabled={!canSend}
                    startIcon={isBusy ? <CircularProgress size={16} color="inherit" /> : <SendIcon sx={{ fontSize: 18 }} />}
                    sx={{ height: 40, px: 2.5, borderRadius: '8px', textTransform: 'none', fontWeight: 600, bgcolor: WA.green, color: '#fff', boxShadow: 'none', '&:hover': { bgcolor: WA.greenDark, boxShadow: 'none' }, '&.Mui-disabled': { bgcolor: alpha(WA.green, 0.35), color: '#fff' } }}
                  >
                    {isBusy ? 'Mengirim…' : 'Kirim'}
                  </Button>
                </Stack>
              </Stack>
            </DialogContent>
          </>
        )}
      </Dialog>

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
        spacing={1}
        sx={{
          px: { xs: 1, sm: 2 },
          pt: 1,
          pb: { xs: 1, sm: 1.5 },
          alignItems: 'center',
          bgcolor: WA.chatBg,
          flexShrink: 0,
          width: '100%',
          maxWidth: 892,
          mx: 'auto',
          // Jangan memakai CSS paint containment di sini. Safari/WebKit dapat
          // gagal menginvalidasi layer glyph textarea saat input sangat cepat,
          // sehingga value DOM ada tetapi area composer terlihat kosong.
        }}
      >
        <input
          ref={fileInput}
          type="file"
          accept={`image/*,video/*,${AUDIO_FILE_ACCEPT},.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip`}
          hidden
          onChange={(e) => {
            const selected = e.target.files?.[0] || null;
            if (selected && !acceptAttachment(selected)) e.target.value = '';
          }}
        />
        <IconButton
          onClick={() => fileInput.current?.click()}
          title="Lampirkan foto, video, audio, atau dokumen"
          aria-label="Lampirkan foto, video, audio, atau dokumen"
          sx={{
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
            color: WA.meta,
            bgcolor: WA.composerBg,
            border: '1px solid',
            borderColor: WA.border,
            borderRadius: '8px !important',
            '&:hover': { bgcolor: WA.listHover, color: WA.greenDark, borderColor: WA.border },
          }}
        >
          <AttachFileIcon sx={{ fontSize: 20 }} />
        </IconButton>
        <Box sx={{ flexShrink: 0, alignSelf: 'center', display: 'flex', alignItems: 'center', '& .MuiIconButton-root': { width: 40, height: 40, minWidth: 40, minHeight: 40, p: 0, display: 'grid', placeItems: 'center', lineHeight: 0, color: WA.meta, bgcolor: WA.composerBg, border: '1px solid', borderColor: WA.border, borderRadius: '8px', '&:hover': { bgcolor: WA.listHover, color: WA.greenDark }, '& svg': { display: 'block' } } }}>
        <VoiceNoteRecorder disabled={isBusy} onRecorded={(recorded, seconds) => {
          const error = attachmentError(recorded);
          if (error) { swalToast(error, 'error'); return; }
          replaceAttachment(recorded, true, seconds);
        }} />
        </Box>
        <Box
          sx={{
            flexShrink: 0,
            '& .MuiButton-root': {
              height: 40,
              minWidth: 40,
              px: { xs: 0.9, sm: 1.15 },
              color: WA.greenDark,
              bgcolor: WA.composerBg,
              border: '1px solid',
              borderColor: WA.border,
              borderRadius: '8px !important',
              fontWeight: 600,
              fontSize: 13,
              textTransform: 'none',
              '&:hover': { bgcolor: WA.listHover, borderColor: alpha(WA.green, 0.35) },
            },
            '& .MuiButton-startIcon': { mr: 0, ml: 0 },
          }}
        >
          <TemplatePicker
            agentId={agentId}
            variant="text"
            supportsAttachment
            iconOnly
            onPick={handleTemplatePick}
          />
        </Box>
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            bgcolor: WA.composerBg,
            borderRadius: '8px',
            px: 0.5,
            py: 0.25,
            minHeight: 44,
            border: '1px solid',
            borderColor: WA.border,
            boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
            transition: 'border-color 120ms ease, box-shadow 120ms ease',
            '&:focus-within': {
              borderColor: WA.green,
              boxShadow: `0 0 0 2px ${alpha(WA.green, 0.22)}`,
            },
          }}
        >
          <IconButton
            size="small"
            onClick={(event) => setEmojiAnchor(event.currentTarget)}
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
              borderRadius: '8px !important',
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
            onClose={() => setEmojiAnchor(null)}
            anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
            transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
            slotProps={{
              paper: {
                sx: {
                  width: 304,
                  maxWidth: 'calc(100vw - 24px)',
                  p: 1,
                  borderRadius: 1,
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.10)',
                },
              },
            }}
          >
            <Typography sx={{ px: 0.5, pb: 0.75, fontSize: 12, fontWeight: 700, color: WA.meta }}>
              Emoji
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 0.25 }}>
              {CHAT_EMOJIS.map((emoji) => (
                <IconButton
                  key={emoji}
                  size="small"
                  onClick={() => insertEmoji(emoji)}
                  aria-label={`Emoji ${emoji}`}
                  sx={{ width: 44, height: 44, fontSize: 21, borderRadius: 1.25 }}
                >
                  {emoji}
                </IconButton>
              ))}
            </Box>
          </Popover>
          <ComposerTextarea
            ref={bindMessageInput}
            {...templateShortcuts.inputProps}
            data-chatloop-role="composer-input"
            rows={1}
            maxLength={MAX_COMPOSER_TEXT_LENGTH}
            aria-label="Pesan WhatsApp"
            placeholder={file ? 'Caption (opsional)' : 'Ketik pesan atau / untuk template'}
            defaultValue=""
            onInput={(event) => {
              handleDraftInput(event.currentTarget);
              templateShortcuts.syncInput(event.currentTarget);
            }}
            onSelect={(event) => templateShortcuts.syncInput(event.currentTarget)}
            onPaste={handlePasteFiles}
            onKeyDown={(event) => {
              if (templateShortcuts.handleKeyDown(event)) return;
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
          {templateShortcuts.popup}
        </Box>
        <IconButton
          onClick={() => void doSend()}
          disabled={!canSend}
          aria-label="Kirim pesan"
          sx={{
            bgcolor: WA.green,
            color: '#fff',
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
            borderRadius: '8px !important',
            boxShadow: 'none',
            '&:hover': { bgcolor: WA.greenDark },
            '&.Mui-disabled': { bgcolor: alpha(WA.green, 0.35), color: '#fff' },
            '& svg': { display: 'block' },
          }}
        >
          {isBusy ? <CircularProgress size={20} color="inherit" /> : <SendIcon sx={{ fontSize: 20, transform: 'translate(1px, -1px)' }} />}
        </IconButton>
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
  notificationSoundEnabled = true,
  onToggleNotificationSound,
  onActiveSenderChange,
  customerTyping = false,
  revokedMessageIDs = EMPTY_REVOKED_MESSAGE_IDS,
}: {
  agentId: number;
  agentName: string;
  agentSwitcher?: ReactNode;
  aiEnabled: boolean;
  seed?: { value: string; n: number } | null;
  canManageInbox?: boolean;
  notificationSoundEnabled?: boolean;
  onToggleNotificationSound?: () => void;
  onActiveSenderChange?: (sender: string) => void;
  customerTyping?: boolean;
  revokedMessageIDs?: string[];
}) {
  const inboxPrivacy = useInboxPrivacy();
  const WA = useInboxPalette();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  useEffect(() => {
    configureInboxDebugAgent(agentId);
  }, [agentId]);

  const {
    data: contacts,
    isLoading,
    isError: contactsError,
    refetch: refetchContacts,
  } = useContacts(agentId);
  const workQuery = useConversationWork(agentId);
  const workBySender = useMemo(() => new Map((workQuery.data?.data || []).map(row => [row.sender, row])), [workQuery.data]);
  const [workFilter, setWorkFilter] = useState<WorkFilter>('all');
  const [sender, setSender] = useState('');
  const selectedWork = workBySender.get(sender);
  const ownedByOtherCS = Boolean(selectedWork?.assigned_user_id && selectedWork.assigned_user_id !== workQuery.data?.current_user_id && selectedWork.status === 'open');
  const workPausesAI = Boolean(selectedWork?.assigned_user_id && selectedWork.status === 'open');
  useEffect(() => {
    sampleInboxComponentCommit('InboxPanel', {
      sender_kind: sender.endsWith('@g.us') ? 'group' : sender ? 'customer' : 'none',
    });
  });
  const { data: agentStatus } = useAgentStatus(agentId);
  const waStatus = agentStatus?.status || '';
  const waStatusKnown = Boolean(waStatus);
  const whatsappConnected = waStatus === 'connected';
  const historySyncUnavailable = waStatusKnown && !whatsappConnected;
  const senderIsGroup = sender.endsWith('@g.us');
  const senderIsReadOnly = sender === '0' || sender === '16505361212';
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const chatVisible = !isMobile || mobileShowChat;
  const [search, setSearch] = useState('');
  // Filtering runs on the debounced value so typing never re-sorts the
  // whole contact list on every keystroke.
  const debouncedSearch = useDebouncedValue(search, 160);
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all');
  const [labelFilter, setLabelFilter] = useState('');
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
  // Baris yang sedang diarsipkan/dikeluarkan beranimasi keluar dulu (fade +
  // geser singkat) sebelum mutasi optimistis memindahkannya antar daftar.
  const [leavingArchiveSenders, setLeavingArchiveSenders] = useState<ReadonlySet<string>>(new Set());
  const archiveTimersRef = useRef<number[]>([]);
  useEffect(() => () => {
    archiveTimersRef.current.forEach((timer) => window.clearTimeout(timer));
  }, []);
  const [contactWindow, setContactWindow] = useState({ key: '', limit: CONTACT_RENDER_BATCH });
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
    isFetching: convoFetching,
    isError: convoError,
    isPlaceholderData: convoPlaceholder,
    refetch: refetchConversation,
  } = useConversation(agentId, sender);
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
  const sendMsg = useSendMessage(agentId);
  const sendMedia = useSendMedia(agentId);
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
  const selectedName = selectedContact?.name;
  const selectedInitial = contactInitial(selectedName);
  const [copyHint, setCopyHint] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const chatPaneRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const contactListRef = useRef<HTMLDivElement>(null);
  const olderLoadInFlight = useRef(false);
  const olderScrollAnchor = useRef<{
    sender: string;
    scrollHeight: number;
    scrollTop: number;
  } | null>(null);
  const didFirstScroll = useRef(false);
  const stickToBottom = useRef(true);
  const autoScrollUntil = useRef(0);
  const initialScrollCancelled = useRef(false);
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
    const byIdentity = new Map<string, ChatMsg>();
    for (const message of combined) {
      const waID = (message.wa_msg_id || '').trim();
      const resolvedMessage = waID && revokedMessageIDSet.has(waID)
        ? { ...message, revoked: true }
        : message;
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
  }, [activeOlderHistory, latestConvo, revokedMessageIDSet]);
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
    try {
      const page = await loadOlderConversationAsync({
        sender,
        before_at: convo.next_before_at,
        before_id: convo.next_before_id,
      });
      if (page.sender !== sender) return;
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

  useEffect(() => {
    if (sender || !contacts?.length) return undefined;
    const initial = contacts[0];
    const selectInitial = window.setTimeout(() => {
      setSender(initial.sender);
      onActiveSenderChange?.(initial.sender);
      // Fire-and-forget; hanya jika masih ada unread.
      if ((initial.unread_count ?? 0) > 0) {
        markConversationRead.mutate(initial.sender);
      }
    }, 0);
    return () => window.clearTimeout(selectInitial);
  }, [contacts, isMobile, markConversationRead, onActiveSenderChange, sender]);

  useEffect(() => {
    if (!seed?.value) return undefined;
    const selectSeed = window.setTimeout(() => {
      setSender(seed.value);
      onActiveSenderChange?.(seed.value);
      setMobileShowChat(true);
    }, 0);
    return () => window.clearTimeout(selectSeed);
  }, [seed?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    didFirstScroll.current = false;
    stickToBottom.current = true;
    initialScrollCancelled.current = false;
    olderScrollAnchor.current = null;
  }, [sender, chatVisible]);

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
    if (!didFirstScroll.current && !conversationReady) return;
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
  }, [conversationReady, lastMessageKey, sender, chatVisible]);

  // Late summary/media loads and composer growth can shrink the viewport after
  // the initial scroll. Follow actual layout changes only while already at bottom.
  useLayoutEffect(() => {
    const el = chatRef.current;
    if (!el || !conversationReady || !chatVisible) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (!didFirstScroll.current || !stickToBottom.current) return;
      if (olderScrollAnchor.current) return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        if (!stickToBottom.current || olderScrollAnchor.current) return;
        if (el.scrollHeight - el.scrollTop - el.clientHeight > 120) return;
        autoScrollUntil.current = window.performance.now() + 120;
        el.scrollTop = el.scrollHeight;
      });
    });
    observer.observe(el);
    // The message wrapper also grows when an image/video obtains dimensions.
    Array.from(el.children).forEach(child => observer.observe(child));
    return () => { observer.disconnect(); window.cancelAnimationFrame(frame); };
  }, [conversationReady, sender, agentId, chatVisible]);

  const handleChatScroll = useCallback(() => {
    const el = chatRef.current;
    if (!el) return;
    if (window.performance.now() < autoScrollUntil.current) return;
    // Ambang kecil: ketika operator baru naik sedikit, pesan/refetch baru tidak
    // boleh memaksa viewport kembali ke bawah.
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    if (
      didFirstScroll.current
      && el.scrollTop <= 140
      && el.scrollHeight > el.clientHeight + 20
      && convo?.has_more
      && !loadOlderConversation.isPending
    ) {
      void loadOlderMessages();
    }
  }, [convo?.has_more, loadOlderConversation.isPending, loadOlderMessages]);

  const handleUserScrollStart = useCallback(() => {
    autoScrollUntil.current = 0;
    initialScrollCancelled.current = true;
  }, []);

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
        text: hit.revoked ? 'Pesan ini dihapus' : mediaPreviewLabel(hit) || (replyText || '').trim() || '💬 Pesan',
        mediaType: hit.media_type || undefined,
        localId: hit.id,
        mediaDownloadable: !hit.revoked && Boolean(hit.media_downloadable),
        fromHuman: !hit.message?.trim() && Boolean(hit.reply?.trim() || hit.from_human),
        author: selectedName || 'Pelanggan',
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

  const scrollToMessageNode = useCallback((target: HTMLElement) => {
    stickToBottom.current = false;
    autoScrollUntil.current = 0;
    initialScrollCancelled.current = true;
    window.requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.animate(
        [
          { backgroundColor: 'rgba(0, 168, 132, 0)' },
          { backgroundColor: 'rgba(0, 168, 132, 0.28)' },
          { backgroundColor: 'rgba(0, 168, 132, 0)' },
        ],
        { duration: 1400, easing: 'ease-out' },
      );
    });
  }, []);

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
    const findNode = () => Array.from(chatRef.current?.querySelectorAll<HTMLElement>('[data-local-message-id]') || []).find(matches);
    const target = findNode();
    if (target) { scrollToMessageNode(target); return; }
    if (revealMessageRef.current(localID ? `local:${localID}` : key)) {
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        const found = findNode();
        if (found) scrollToMessageNode(found);
      }));
      return;
    }
    swalToast('Pesan yang dibalas belum tersedia di riwayat yang dimuat. Muat pesan lama atau sinkronkan riwayat.', 'info');
  }, [scrollToMessageNode]);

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
    const list = contacts || [];
    return {
      unread: list.filter((contact) => (contact.unread_count || 0) > 0).length,
      read: list.filter((contact) => (contact.unread_count || 0) === 0).length,
      handoff: list.filter((contact) => contact.needs_human).length,
      groups: list.filter((contact) => contact.is_group).length,
    };
  }, [contacts]);

  const archivedChats = useMemo(() => (contacts || []).filter((c) => c.archived), [contacts]);
  // Seperti WhatsApp: angka di baris Diarsipkan = jumlah chat arsip yang
  // punya pesan belum dibaca (bukan total chat, bukan total pesan).
  const archivedUnreadChats = useMemo(() => archivedChats.filter((c) => (c.unread_count || 0) > 0).length, [archivedChats]);

  const filteredContacts = useMemo(() => {
    const list = contacts || [];
    const sourceOrder = new Map(list.map((contact, index) => [contact.sender, index]));
    const q = debouncedSearch.trim().toLowerCase();
    const phoneQuery = normalizePhone(debouncedSearch);
    return list
      .filter((c) => {
        if (archivedView !== Boolean(c.archived)) return false;
        if (!matchesWorkFilter(workBySender.get(c.sender), workFilter, workQuery.data?.current_user_id || 0)) return false;
        const unread = c.unread_count || 0;
        if (inboxFilter === 'unread' && unread === 0) return false;
        if (inboxFilter === 'read' && unread > 0) return false;
        if (inboxFilter === 'handoff' && !c.needs_human) return false;
        if (inboxFilter === 'groups' && !c.is_group) return false;
        if (labelFilter && !(c.labels || []).some((label) => label.label_id === labelFilter)) return false;
        if (!q) return true;
        const name = (c.name || '').toLowerCase();
        const num = c.sender.toLowerCase();
        const msg = (c.last_msg || '').toLowerCase();
        return name.includes(q) || num.includes(q) || (!!phoneQuery && num.includes(phoneQuery)) || msg.includes(q);
      })
      .sort((left, right) => {
        if (Boolean(left.pinned) !== Boolean(right.pinned)) return left.pinned ? -1 : 1;
        const leftTime = parseMsgDate(left.last_at)?.getTime() ?? Number.NEGATIVE_INFINITY;
        const rightTime = parseMsgDate(right.last_at)?.getTime() ?? Number.NEGATIVE_INFINITY;
        if (leftTime !== rightTime) return rightTime - leftTime;
        return (sourceOrder.get(left.sender) ?? 0) - (sourceOrder.get(right.sender) ?? 0);
      });
  }, [contacts, inboxFilter, labelFilter, debouncedSearch, workBySender, workFilter, workQuery.data?.current_user_id, archivedView]);
  const hasAdditionalFilters = Boolean(debouncedSearch.trim() || inboxFilter !== 'all' || labelFilter);
  const contactWindowKey = `${workFilter}\u0000${inboxFilter}\u0000${labelFilter}\u0000${archivedView ? 'archived' : 'main'}\u0000${debouncedSearch.trim().toLowerCase()}`;
  // Above this count the list is windowed by the virtualizer instead of
  // growing the DOM with every scroll batch.
  const virtualContacts = filteredContacts.length > 60;
  const contactRenderLimit = contactWindow.key === contactWindowKey
    ? contactWindow.limit
    : CONTACT_RENDER_BATCH;
  const visibleContacts = useMemo(
    () => filteredContacts.slice(0, contactRenderLimit),
    [contactRenderLimit, filteredContacts],
  );
  const handleContactListScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    if (virtualContacts) return;
    const el = event.currentTarget;
    const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (remaining > 220 || contactRenderLimit >= filteredContacts.length) return;
    setContactWindow((previous) => {
      const currentLimit = previous.key === contactWindowKey
        ? previous.limit
        : CONTACT_RENDER_BATCH;
      return {
        key: contactWindowKey,
        limit: Math.min(filteredContacts.length, currentLimit + CONTACT_RENDER_BATCH),
      };
    });
  }, [contactRenderLimit, contactWindowKey, filteredContacts.length, virtualContacts]);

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
    if (historySyncUnavailable) {
      return waStatus === 'connecting' || waStatus === 'pairing'
        ? 'WhatsApp menyambung ulang · data dapat terlambat'
        : 'WhatsApp offline · riwayat mungkin belum lengkap';
    }
    if (historySyncQ.data?.state === 'syncing' && (!historySyncQ.data.sender || historySyncQ.data.sender === sender)) {
      return 'menyinkronkan chat lama…';
    }
    if (convoFetching) return 'memperbarui…';
    if (senderIsReadOnly) return 'Layanan resmi WhatsApp';
    if (senderIsGroup) return 'Grup WhatsApp · AI tidak membalas otomatis';
    if (selectedName) return `+${sender}`;
    return `+${sender}`;
  }, [convoFetching, historySyncQ.data, historySyncUnavailable, selectedName, sender, senderIsGroup, senderIsReadOnly, waStatus]);

  const syncStatusForChat = useMemo(() => {
    const status = historySyncQ.data;
    if (!status || (status.sender && status.sender !== sender)) return undefined;
    return status;
  }, [historySyncQ.data, sender]);

  const startHistorySync = useCallback(async () => {
    if (!sender) return;
    if (historySyncUnavailable) {
      swalToast('WhatsApp belum online. Tautkan atau tunggu tersambung kembali sebelum menyinkronkan riwayat.', 'warning');
      return;
    }
    try {
      const res = await requestHistorySync.mutateAsync(sender) as {
        message?: string;
        data?: HistorySyncStatus;
      };
      const st = res?.data;
      const msg = st?.message || res?.message;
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
  }, [historySyncUnavailable, requestHistorySync, sender]);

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

  // Event contact harus mempunyai identitas stabil. Jika callback berganti pada
  // setiap perubahan sender/query, React.memo pada seluruh ContactRow menjadi
  // tidak berguna dan satu perpindahan chat merender ulang hingga 80 baris.
  const contactActionRuntimeRef = useRef({
    sender,
    contacts,
    onActiveSenderChange,
    markRead: markConversationReadNow,
    deleteConversation: deleteConversationNow,
  });
  useLayoutEffect(() => {
    contactActionRuntimeRef.current = {
      sender,
      contacts,
      onActiveSenderChange,
      markRead: markConversationReadNow,
      deleteConversation: deleteConversationNow,
    };
  }, [
    contacts,
    deleteConversationNow,
    markConversationReadNow,
    onActiveSenderChange,
    sender,
  ]);

  const selectContact = useCallback((s: string) => {
    const runtime = contactActionRuntimeRef.current;
    const debugDetails = {
      changed: s !== runtime.sender,
      from_kind: runtime.sender.endsWith('@g.us') ? 'group' : runtime.sender ? 'customer' : 'none',
      to_kind: s.endsWith('@g.us') ? 'group' : 'customer',
    };
    activateInboxDebugWindow('contact.select', debugDetails);
    inboxDebugLog('contact.select', debugDetails);
    if (s === runtime.sender && chatRef.current) {
      initialScrollCancelled.current = false;
      autoScrollUntil.current = window.performance.now() + 250;
      stickToBottom.current = true;
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
      window.setTimeout(() => { autoScrollUntil.current = 0; }, 250);
      return;
    }
    // UI dulu — request menyusul; terasa instan.
    setSender(s);
    runtime.onActiveSenderChange?.(s);
    setMobileShowChat(true);
    setReplyTo(null);
    setContactSidePanel(null);
    setPinnedDialogKey('');
    const unread = runtime.contacts?.find((c) => c.sender === s)?.unread_count ?? 0;
    // Skip mark-read bila sudah dibaca: hemat round-trip server + WA.
    if (unread > 0) {
      runtime.markRead(s);
    }
  }, []);

  const deleteConversation = useCallback(async (target: string) => {
    const startRuntime = contactActionRuntimeRef.current;
    const label = startRuntime.contacts?.find((c) => c.sender === target)?.name || `+${target}`;
    const ok = await swalConfirm(
      `Hapus chat ${label}?`,
      'Riwayat percakapan dihapus dari Inbox (termasuk media di server). Data kontak CRM tidak dihapus. Tindakan ini tidak bisa dibatalkan.',
    );
    if (!ok) return;
    setDeletingSender(target);
    try {
      await startRuntime.deleteConversation(target);
      setOlderHistory((previous) => previous.sender === target
        ? { sender: '', messages: [], hasMore: false }
        : previous);
      const latestRuntime = contactActionRuntimeRef.current;
      if (latestRuntime.sender === target) {
        setSender('');
        latestRuntime.onActiveSenderChange?.('');
        setMobileShowChat(false);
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
  }, []);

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
    voiceNote?: boolean;
    audioSeconds?: number;
    replyTo: { id: string; text: string; author?: string } | null;
  }) => {
    if (!sender) return;
    if (payload.file) {
      await sendMediaMessage({ to: sender, file: payload.file, caption: payload.text, reply_to: payload.replyTo?.id, voice_note: payload.voiceNote, audio_seconds: payload.audioSeconds });
      setReplyTo(null);
      return;
    }
    if (!payload.text) return;
    await sendMessage({
      to: sender,
      message: payload.text,
      reply_to: payload.replyTo?.id || '',
      reply_text: payload.replyTo?.text || '',
    });
    setReplyTo(null);
  }, [sender, sendMediaMessage, sendMessage]);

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

  const showList = !isMobile || !mobileShowChat;
  const showChat = chatVisible;

  if (isLoading && !contacts) {
    return (
      <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', bgcolor: WA.panelHeader }}>
        <Stack spacing={1.25} sx={{ alignItems: 'center' }}>
          <CircularProgress size={28} sx={{ color: WA.green }} />
          <Typography sx={{ color: WA.meta, fontSize: 13.5 }}>Memuat inbox…</Typography>
        </Stack>
      </Box>
    );
  }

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
            width: { xs: '100%', sm: 340, md: 360, lg: 380 },
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            bgcolor: WA.panel,
            borderRight: { sm: `1px solid ${WA.border}` },
            minHeight: 0,
          }}
        >
          <Stack
            direction="row"
            sx={{
              px: 2,
              alignItems: 'center',
              justifyContent: 'space-between',
              bgcolor: WA.panel,
              minHeight: 56,
              borderBottom: `1px solid ${WA.border}`,
            }}
          >
            <Typography sx={{ fontWeight: 600, fontSize: 20, letterSpacing: '-0.01em', color: WA.text }}>Chat</Typography>
            <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
              <InboxPrivacySettings privacy={inboxPrivacy.privacy} toggle={inboxPrivacy.toggle} />
              <Tooltip title={notificationSoundEnabled ? 'Suara notifikasi aktif' : 'Suara notifikasi nonaktif'}>
                <IconButton
                  size="small"
                  onClick={onToggleNotificationSound}
                  aria-label={notificationSoundEnabled ? 'Nonaktifkan suara notifikasi' : 'Aktifkan suara notifikasi'}
                  sx={{
                    width: 32,
                    height: 32,
                    color: notificationSoundEnabled ? WA.greenDark : WA.meta,
                    bgcolor: notificationSoundEnabled ? alpha(WA.green, 0.08) : 'transparent',
                  }}
                >
                  {notificationSoundEnabled
                    ? <VolumeUpOutlinedIcon sx={{ fontSize: 19 }} />
                    : <VolumeOffOutlinedIcon sx={{ fontSize: 19 }} />}
                </IconButton>
              </Tooltip>
            </Stack>
          </Stack>

          {agentSwitcher}
          <WhatsAppConnectionNotice status={waStatus} />

          {historySyncQ.data && historySyncQ.data.state !== 'idle' && !historySyncQ.data.sender && (
            <HistorySyncNotice status={historySyncQ.data} />
          )}

          <Box sx={{ px: 2, pt: 1.5, pb: 1.25, bgcolor: WA.panel, borderBottom: `1px solid ${WA.border}` }}>
            <TextField
              fullWidth
              size="small"
              placeholder="Cari chat, nama, atau nomor"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ fontSize: 18, color: WA.meta }} />
                    </InputAdornment>
                  ),
                },
              }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  bgcolor: WA.searchBg,
                  borderRadius: '8px',
                  fontSize: 14,
                  minHeight: 36,
                  '& fieldset': { borderColor: WA.border },
                  '&:hover fieldset': { borderColor: WA.border },
                  '&.Mui-focused': { bgcolor: WA.panel, boxShadow: `0 0 0 2px ${alpha(WA.green, 0.22)}` },
                  '&.Mui-focused fieldset': { borderColor: WA.green, borderWidth: 1 },
                },
              }}
            />
            <ConversationWorkFilter agentId={agentId} value={workFilter} onChange={setWorkFilter} data={workQuery.data} />
            {workFilter === 'mine' && (
              <Typography sx={{ mt: 0.75, fontSize: 12, color: WA.meta, overflowWrap: 'anywhere' }}>
                Chat yang ditugaskan kepada Anda di {agentName}.
              </Typography>
            )}
            <Box
              sx={{
                display: 'flex',
                gap: 0.75,
                mt: 1.25,
                pb: 0.25,
                overflowX: 'auto',
                scrollbarWidth: 'none',
                '&::-webkit-scrollbar': { display: 'none' },
              }}
            >
              {([
                ['all', 'Semua', contacts?.length || 0],
                ['unread', 'Belum dibaca', filterCounts.unread],
                ['read', 'Sudah dibaca', filterCounts.read],
                ['handoff', 'Butuh CS', filterCounts.handoff],
                ['groups', 'Grup', filterCounts.groups],
              ] as Array<[InboxFilter, string, number]>).map(([value, label, count]) => (
                <Chip
                  key={value}
                  size="small"
                  label={`${label}${count ? ` ${count}` : ''}`}
                  onClick={() => {
                    setInboxFilter(value);
                    if (value === 'all') setLabelFilter('');
                  }}
                  variant={inboxFilter === value && (!labelFilter || value !== 'all') ? 'filled' : 'outlined'}
                  sx={{
                    height: 28,
                    borderRadius: '6px',
                    px: 0.25,
                    flexShrink: 0,
                    fontSize: 12,
                    fontWeight: inboxFilter === value ? 600 : 500,
                    bgcolor: inboxFilter === value ? alpha(WA.green, 0.14) : WA.panelAlt,
                    color: inboxFilter === value ? WA.greenDark : WA.meta,
                    borderColor: inboxFilter === value ? alpha(WA.green, 0.4) : WA.border,
                    '&:hover': { bgcolor: inboxFilter === value ? alpha(WA.green, 0.18) : WA.listHover },
                  }}
                />
              ))}
              {availableLabels.map((label) => {
                const active = labelFilter === label.label_id;
                const color = waLabelColor(label.color);
                return (
                  <Chip
                    key={label.label_id}
                    size="small"
                    icon={<LabelOutlinedIcon sx={{ fontSize: '14px !important', color: `${color} !important` }} />}
                    label={`${label.name} ${label.count}`}
                    onClick={() => setLabelFilter(active ? '' : label.label_id)}
                    variant={active ? 'filled' : 'outlined'}
                    sx={{
                      height: 28,
                      borderRadius: '6px',
                      flexShrink: 0,
                      maxWidth: 150,
                      fontSize: 12,
                      fontWeight: active ? 600 : 500,
                      bgcolor: active ? alpha(color, 0.12) : WA.panelAlt,
                      color: active ? color : WA.meta,
                      borderColor: active ? alpha(color, 0.4) : WA.border,
                    }}
                  />
                );
              })}
              <Chip
                size="small"
                icon={syncLabels.isPending
                  ? <CircularProgress size={12} sx={{ color: WA.meta }} />
                  : <SyncIcon sx={{ fontSize: '14px !important' }} />}
                label="Sinkron label"
                disabled={syncLabels.isPending}
                onClick={() => {
                  void syncLabels.mutateAsync()
                    .then(() => refetchContacts())
                    .catch(() => swalToast('Label WhatsApp belum dapat disinkronkan.', 'warning'));
                }}
                variant="outlined"
                sx={{ height: 28, borderRadius: '6px', flexShrink: 0, fontSize: 12, color: WA.meta, borderColor: WA.border, bgcolor: WA.panelAlt }}
              />
            </Box>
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

          {archivedView ? (
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 1.5, minHeight: 48, borderBottom: `1px solid ${WA.border}`, bgcolor: WA.panel, flexShrink: 0 }}>
              <IconButton size="small" aria-label="Kembali ke daftar chat" onClick={() => setArchivedView(false)}>
                <ArrowBackIcon fontSize="small" />
              </IconButton>
              <ArchiveOutlinedIcon sx={{ fontSize: 19, color: WA.meta }} />
              <Typography sx={{ fontSize: 15, fontWeight: 600, color: WA.text, flex: 1 }}>Diarsipkan</Typography>
              <Typography sx={{ fontSize: 12, color: WA.meta }}>{archivedChats.length} chat</Typography>
            </Stack>
          ) : (
            <Box
              role="button" aria-label="Buka chat diarsipkan" tabIndex={0}
              onClick={() => setArchivedView(true)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setArchivedView(true); } }}
              sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, minHeight: 48, cursor: 'pointer', bgcolor: WA.panel, borderBottom: `1px solid ${WA.border}`, flexShrink: 0, '&:hover': { bgcolor: WA.listHover }, '&:focus-visible': { outline: `2px solid ${WA.green}`, outlineOffset: -2 } }}
            >
              <ArchiveOutlinedIcon sx={{ fontSize: 20, color: WA.meta }} />
              <Typography sx={{ fontSize: 14, fontWeight: 500, color: WA.text, flex: 1 }}>Diarsipkan</Typography>
              {archivedUnreadChats > 0 && (
                <Box sx={{ minWidth: 20, height: 20, px: 0.6, borderRadius: 10, bgcolor: WA.green, color: '#fff', fontSize: 11, fontWeight: 700, display: 'grid', placeItems: 'center' }}>
                  {archivedUnreadChats > 99 ? '99+' : archivedUnreadChats}
                </Box>
              )}
            </Box>
          )}

          <Box
            ref={contactListRef}
            onScroll={handleContactListScroll}
            sx={{
              flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain',
              scrollbarWidth: 'thin', scrollbarColor: `${WA.border} transparent`,
              '&::-webkit-scrollbar': { width: 6 },
              '&::-webkit-scrollbar-thumb': { bgcolor: WA.border, borderRadius: 3 },
              '&::-webkit-scrollbar-track': { bgcolor: 'transparent' },
            }}
          >
            {contactsError && !contacts ? (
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
            ) : filteredContacts.length === 0 ? (
              <Stack role="status" spacing={1} sx={{ p: 3, alignItems: 'center', textAlign: 'center', overflowWrap: 'anywhere' }}>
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
                {hasAdditionalFilters ? (
                  <Button size="small" variant="outlined" onClick={() => {
                    setSearch('');
                    setInboxFilter('all');
                    setLabelFilter('');
                  }}>
                    Hapus filter tambahan
                  </Button>
                ) : workFilter === 'mine' && (
                  <Typography sx={{ color: WA.meta, fontSize: 12.5 }}>
                    Untuk chat hasil transfer, pilih nomor WhatsApp asal chat di atas.
                  </Typography>
                )}
              </Stack>
            ) : virtualContacts ? (
              <VirtualContactList
                contacts={filteredContacts}
                parentRef={contactListRef}
                selectedSender={sender}
                onSelect={selectContact}
                onLabels={openLabelsFor}
                onDelete={canManageInbox ? deleteConversation : undefined}
                onArchive={canManageInbox ? handleArchiveContact : undefined}
                deletingSender={deletingSender}
                leavingSenders={leavingArchiveSenders}
                agentId={agentId}
                mediaToken={convo?.media_token || ''}
                aiEnabled={aiEnabled}
              />
            ) : (
              <>
                {visibleContacts.map((ct) => (
                  <ContactRow
                    key={ct.sender}
                    ct={ct}
                    selected={ct.sender === sender && (!isMobile || mobileShowChat)}
                    onSelect={selectContact}
                    onLabels={openLabelsFor}
                    onDelete={canManageInbox ? deleteConversation : undefined}
                    onArchive={canManageInbox ? handleArchiveContact : undefined}
                    leaving={leavingArchiveSenders.has(ct.sender)}
                    deleting={deletingSender === ct.sender}
                    agentId={agentId}
                    mediaToken={convo?.media_token || ''}
                    aiEnabled={aiEnabled}
                  />
                ))}
                {visibleContacts.length < filteredContacts.length && (
                  <Typography
                    sx={{
                      py: 1,
                      textAlign: 'center',
                      color: WA.meta,
                      fontSize: 11.5,
                      borderBottom: `1px solid ${WA.border}`,
                    }}
                  >
                    Scroll ke bawah untuk memuat chat berikutnya
                  </Typography>
                )}
              </>
            )}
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
            bgcolor: WA.chatBg,
            backgroundImage: 'none',
          }}
        >
          {!sender ? (
            <Box
              sx={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: WA.chatBg,
                px: 3,
                textAlign: 'center',
              }}
            >
              <Box
                sx={{
                  width: 64,
                  height: 64,
                  borderRadius: '8px',
                  bgcolor: alpha(WA.green, 0.12),
                  border: '1px solid',
                  borderColor: alpha(WA.green, 0.22),
                  display: 'grid',
                  placeItems: 'center',
                  mb: 2,
                }}
              >
                <SmartToyIcon sx={{ fontSize: 32, color: WA.greenDark }} />
              </Box>
              <Typography sx={{ fontWeight: 600, fontSize: 24, letterSpacing: '-0.01em', color: WA.text, mb: 1 }}>
                ChatLoop Inbox
              </Typography>
              <Typography sx={{ maxWidth: 420, color: WA.meta, fontSize: 14, lineHeight: 1.6 }}>
                Pilih percakapan di kiri untuk membalas pelanggan. Chat AI, CS, dan pelanggan digabung dalam satu thread.
              </Typography>
            </Box>
          ) : (
            <>
              {/* Header — area nama/avatar bisa dibuka untuk info kontak */}
              <Stack
                direction="row"
                sx={{
                  px: { xs: 1.5, sm: 2 },
                  alignItems: 'center',
                  gap: 0.75,
                  bgcolor: WA.panelHeader,
                  borderBottom: `1px solid ${WA.border}`,
                  minHeight: 56,
                  flexShrink: 0,
                }}
              >
                {isMobile && (
                  <IconButton size="small" onClick={() => setMobileShowChat(false)} aria-label="Kembali">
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
                    src={profilePictureURL(agentId, sender, convo?.media_token || '')}
                    sx={{
                      width: 36,
                      height: 36,
                      fontSize: 15,
                      fontWeight: 600,
                      bgcolor: avatarColor(sender),
                      color: '#fff',
                      flexShrink: 0,
                    }}
                  >
                    {senderIsGroup ? <GroupsOutlinedIcon /> : selectedInitial || <PersonOutlineOutlinedIcon />}
                  </Avatar>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap sx={{ fontWeight: 600, fontSize: 15, color: WA.text, lineHeight: 1.3 }}>
                      {selectedName || (senderIsGroup ? 'Grup WhatsApp' : `+${sender}`)}
                    </Typography>
                    <Typography noWrap sx={{ fontSize: 12, color: WA.meta, lineHeight: 1.3 }}>
                      {headerSubtitle}
                    </Typography>
                  </Box>
                </Box>
                {isMobile && <InboxPrivacySettings privacy={inboxPrivacy.privacy} toggle={inboxPrivacy.toggle} />}
                <Tooltip
                  title={historySyncUnavailable
                    ? 'WhatsApp harus online sebelum riwayat dapat disinkronkan'
                    : senderIsGroup
                      ? 'Sinkronkan hingga 100 pesan grup terbaru dari HP'
                      : 'Sinkronkan riwayat lengkap dari HP (semua pesan yang tersedia, bukan cuma 50)'}
                >
                  <span>
                    <IconButton
                      size="small"
                      onClick={() => { void startHistorySync(); }}
                      disabled={historySyncUnavailable || requestHistorySync.isPending || historySyncQ.data?.state === 'syncing'}
                      aria-label={senderIsGroup ? 'Sinkronkan pesan grup terbaru' : 'Sinkronkan riwayat lengkap'}
                      sx={{ color: WA.meta }}
                    >
                      {requestHistorySync.isPending || (historySyncQ.data?.state === 'syncing' && historySyncQ.data.sender === sender)
                        ? <CircularProgress size={18} sx={{ color: WA.green }} />
                        : <SyncIcon fontSize="small" />}
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title="Pesan tersemat">
                  <IconButton
                    size="small"
                    aria-label="Pesan tersemat"
                    onClick={() => setPinnedDialogKey(`${agentId}:${sender}`)}
                    sx={{ color: WA.meta }}
                  >
                    <PushPinOutlinedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Label">
                  <IconButton size="small" onClick={() => setLabelsTarget({ sender, name: selectedName || `+${sender}` })} aria-label="Label chat" sx={{ color: WA.meta }}>
                    <LabelOutlinedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Info kontak">
                  <IconButton size="small" onClick={() => setContactSidePanel('details')} aria-label="Info kontak" sx={{ color: WA.meta }}>
                    <InfoOutlinedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Box sx={{ display: { xs: 'none', sm: 'flex' }, alignItems: 'center', flexShrink: 0 }}>
                {senderIsReadOnly ? <Chip size="small" label="Hanya baca" sx={{ height: 24, fontSize: 11 }} /> : senderIsGroup ? (
                  <Chip
                    size="small"
                    icon={<GroupsOutlinedIcon sx={{ fontSize: '15px !important' }} />}
                    label="Grup · balasan manual"
                    sx={{ height: 24, fontSize: 11, fontWeight: 600, bgcolor: alpha(WA.green, 0.1), color: WA.greenDark }}
                  />
                ) : convo?.internal_notification_recipient ? (
                  <Chip size="small" label="Nomor internal CS" sx={{ height: 24, fontSize: 11 }} />
                ) : convo?.needs_human ? (
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<TaskAltIcon />}
                    onClick={() => resumeBot.mutate(sender)}
                    disabled={resumeBot.isPending}
                    sx={{ bgcolor: WA.green, '&:hover': { bgcolor: WA.greenDark }, textTransform: 'none', boxShadow: 'none' }}
                  >
                    Kembalikan ke AI
                  </Button>
                ) : workPausesAI ? (
                  <Chip size="small" label="Ditangani CS" sx={{ height: 24, fontSize: 11 }} />
                ) : aiEnabled && convo?.manual_pause_until ? (
                  <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                    <Chip
                      size="small"
                      label={`AI off · ${fmtTime(convo.manual_pause_until)}`}
                      sx={{ height: 24, fontSize: 11, bgcolor: alpha('#53bdeb', 0.12) }}
                    />
                    <Button size="small" onClick={() => resumeBot.mutate(sender)} disabled={resumeBot.isPending} sx={{ textTransform: 'none' }}>
                      Aktifkan AI
                    </Button>
                  </Stack>
                ) : (
                  <Chip
                    size="small"
                    label={aiEnabled ? 'AI aktif' : 'AI nonaktif'}
                    sx={{
                      height: 24,
                      fontSize: 11,
                      fontWeight: 600,
                      bgcolor: aiEnabled ? alpha(WA.green, 0.12) : alpha('#000', 0.06),
                      color: aiEnabled ? WA.greenDark : WA.meta,
                    }}
                  />
                )}
                </Box>
              </Stack>

              {!showList && <WhatsAppConnectionNotice status={waStatus} />}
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
                renderMedia={(message, token) => message.media_downloadable
                  ? <MediaView agentId={agentId} m={message} token={token} />
                  : <MissingMediaNotice m={message} />}
              />
              {!senderIsGroup && !senderIsReadOnly && <ConversationWorkBar key={`${agentId}:${sender}`} agentId={agentId} agentName={agentName} sender={sender} row={selectedWork} data={workQuery.data} loading={workQuery.isPending} error={workQuery.isError} onReload={() => { void workQuery.refetch(); }} />}

              {/* Satu area status di bawah header — jangan tumpuk banner penuh. */}
              <Collapse
                in={Boolean(
                  syncStatusForChat
                  && (syncStatusForChat.state === 'syncing'
                    || syncStatusForChat.state === 'failed'
                    || syncStatusForChat.state === 'completed'),
                )}
                unmountOnExit
              >
                <HistorySyncNotice
                  status={syncStatusForChat}
                />
              </Collapse>


              {!senderIsGroup && !senderIsReadOnly && secondaryReady && (
                <ConversationBriefBar
                  key={`brief:${agentId}:${sender}`}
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
                <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', minHeight: 0, px: 3 }}>
                  <Stack spacing={1.25} sx={{ alignItems: 'center', textAlign: 'center', maxWidth: 390 }}>
                    <GroupsOutlinedIcon sx={{ fontSize: 42, color: alpha(WA.greenDark, 0.72) }} />
                    <Typography sx={{ fontSize: 15, fontWeight: 700, color: WA.text }}>
                      Belum ada pesan grup yang tersimpan
                    </Typography>
                    <Typography sx={{ fontSize: 13, color: WA.meta, lineHeight: 1.5 }}>
                      Nama grup sudah tersedia dari daftar WhatsApp. Ambil pesan terbaru dari HP; setelah itu pesan baru akan masuk otomatis.
                    </Typography>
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
                <MessageThread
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
                  loadingOlder={loadOlderConversation.isPending}
                  revealMessageRef={revealMessageRef}
                />
              )}

              {convo?.needs_human && <Box sx={{ px: 2, py: 1.25, bgcolor: alpha('#ed6c02', 0.1), borderTop: `1px solid ${WA.border}`, color: WA.text }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ justifyContent: 'space-between', alignItems: { sm: 'center' } }}>
                  <Box><Typography sx={{ fontSize: 13, fontWeight: 700 }}>{convo.handoff?.status === 'handling' ? 'Sedang ditangani CS' : 'Menunggu penanganan CS'}</Typography><Typography sx={{ fontSize: 12 }}>AI dijeda sampai percakapan dikembalikan oleh CS.</Typography></Box>
                  {convo.handoff?.status !== 'handling' && <Button size="small" variant="outlined" disabled={claimHandoff.isPending} onClick={() => claimHandoff.mutate(sender, { onError: () => swalToast('Percakapan belum bisa diambil. Periksa apakah CS lain sudah menangani.', 'error') })}>Ambil percakapan</Button>}
                </Stack>
                {convo.handoff?.summary && <Box component="details" sx={{ mt: .75 }}><Typography component="summary" sx={{ fontSize: 12, cursor: 'pointer' }}>Lihat ringkasan pengalihan</Typography><Typography sx={{ fontSize: 12, whiteSpace: 'pre-wrap', mt: .75 }}>{convo.handoff.summary}</Typography></Box>}
              </Box>}

              {ownedByOtherCS && <Typography variant="body2" sx={{ px: 2, py: 1, bgcolor: alpha('#ed6c02', 0.1) }}>Percakapan ditangani {selectedWork?.assigned_name || 'CS lain'}. Transfer penugasan sebelum membalas.</Typography>}
              {selectedContact?.read_only || sender === '0' ? <Typography sx={{ px: 2, py: 2, bgcolor: WA.panelHeader, color: WA.meta, fontSize: 13 }}>Chat layanan WhatsApp hanya dapat dibaca.</Typography> : <Box component="fieldset" disabled={ownedByOtherCS} sx={{ m: 0, p: 0, border: 0, minWidth: 0, opacity: ownedByOtherCS ? 0.6 : 1 }}>
              <ChatComposer
                key={`${agentId}:${sender}`}
                agentId={agentId}
                sender={sender}
                selectedName={selectedName}
                replyTo={replyTo}
                onClearReply={clearReply}
                onSend={handleComposerSend}
                dropTargetRef={chatPaneRef}
                onInputNode={setComposerInputNode}
              />
              </Box>}
            </>
          )}
        </Box>
      )}

      {/* Panel sekunder on-demand. Saat ditutup subtree benar-benar di-unmount. */}
      {(() => {
        const panel = (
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
          <Typography sx={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, color: WA.text }}>Detail kontak</Typography>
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
                src={profilePictureURL(agentId, sender, convo?.media_token || '')}
                sx={{
                  width: 120,
                  height: 120,
                  fontSize: 48,
                  fontWeight: 600,
                  bgcolor: avatarColor(sender),
                  color: '#fff',
                  mx: 'auto',
                  mb: 1.5,
                }}
              >
                {senderIsGroup ? <GroupsOutlinedIcon sx={{ fontSize: 54 }} /> : selectedInitial || <PersonOutlineOutlinedIcon sx={{ fontSize: 54 }} />}
              </Avatar>
              <Typography sx={{ fontWeight: 500, fontSize: 22, color: WA.text, lineHeight: 1.25 }}>
                {selectedName || (senderIsGroup ? 'Grup WhatsApp' : `+${sender}`)}
              </Typography>
              <Typography sx={{ fontSize: 15, color: WA.meta, mt: 0.35 }}>
                {senderIsGroup ? 'Percakapan grup' : `+${sender.replace(/^\+/, '')}`}
              </Typography>
            </Box>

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

            {senderIsGroup && <GroupDetailsPanel key={`${agentId}:${sender}`} agentId={agentId} jid={sender} onChat={selectContact} />}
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
                Sama persis dengan label di aplikasi WhatsApp. Centang untuk memasang, hilangkan centang untuk mencabut dari label.
              </Typography>
            </Box>

            <Box sx={{ bgcolor: WA.panel, mx: 1.5, mt: 1.5, px: 2, py: 1.75, border: '1px solid', borderColor: WA.border, borderRadius: '8px' }}>
              <Typography sx={{ fontSize: 13.5, fontWeight: 700, color: WA.greenDark, mb: 1.25 }}>Info chat</Typography>
              <Stack spacing={0.85}>
                <InfoRow
                  label="Asisten AI"
                  value={
                    senderIsGroup ? 'Nonaktif di grup' : convo?.internal_notification_recipient ? 'Nonaktif untuk nomor notifikasi CS' : convo?.needs_human || workPausesAI ? 'Dijeda · menunggu penanganan CS' : aiEnabled && convo?.manual_pause_until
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
              width: { md: 320, lg: 340, xl: 360 },
              position: { md: 'absolute', xl: 'relative' },
              right: 0, top: 0, bottom: 0, zIndex: 12,
              boxShadow: '-8px 0 24px rgba(0, 0, 0, 0.08)',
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

      <ChatLabelsDialog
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
