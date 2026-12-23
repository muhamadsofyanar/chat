// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { lazy, Suspense, useContext, useId, useRef, useState } from 'react';
import { Box, CircularProgress, IconButton, Menu, MenuItem, ListItemIcon, ListItemText, Popover, Popper, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import InfoIcon from '@mui/icons-material/InfoOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import AddReactionOutlinedIcon from '@mui/icons-material/AddReactionOutlined';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckBoxOutlinedIcon from '@mui/icons-material/CheckBoxOutlined';
import ReplyIcon from '@mui/icons-material/ReplyRounded';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { swalToast } from '../../services/swal';
import { useInboxPalette } from './palette';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import StarIcon from '@mui/icons-material/Star';
import ForwardOutlinedIcon from '@mui/icons-material/ForwardOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import PushPinIcon from '@mui/icons-material/PushPinOutlined';
import ShortcutIcon from '@mui/icons-material/Shortcut';
import type { ChatMsg } from '../../types';
import { isOutgoingHistoryMessage, messageActions } from './messagePresentation';
import { canForward, MessageTools } from './messageTools';
import MediaDownloadButton from './MediaDownloadButton';
import { REACTION_EMOJIS } from './messagePresentation';

const EmojiPickerContent = lazy(() => import('../editor/EmojiPickerContent'));
type Position = { top: number; left: number };
function positionBelow(button: HTMLElement): Position {
  const rect = button.getBoundingClientRect();
  return { top: Math.round(rect.bottom + 4), left: Math.round(rect.right) };
}

export default function MessageActions({ message, hoverTarget, voiceURL, id: messageID, star, onReply, onRevoke, text, outgoing, replyUnavailable, onAnalyze, analysisLabel, onReact, myReaction }: {
  message: ChatMsg; hoverTarget: HTMLElement | null; voiceURL?: string; id: number; star?: string;
  onAnalyze?: () => void; analysisLabel?: string;
  onReply?: () => void; onRevoke?: () => void; text?: string; outgoing: boolean; replyUnavailable?: string;
  onReact?: (emoji: string) => void; myReaction?: string;
}) {
  const WA = useInboxPalette();
  const tools = useContext(MessageTools);
  const canChange = tools?.change && message.media_type !== 'view_once' && outgoing === isOutgoingHistoryMessage(message)
    && messageActions(message, outgoing ? 'right' : 'left').canReply;
  const pinned = tools?.pinned.has(message.wa_msg_id || '');
  const starred = !!star && tools?.stars.has(star);
  const [anchor, setAnchor] = useState<Position | null>(null);
  const [picker, setPicker] = useState<Position | null>(null);
  const id = useId();
  const [editable, setEditable] = useState(false);
  const pendingAction = useRef<(() => void) | null>(null);
  if (!voiceURL && !onReply && !onRevoke && !text && !replyUnavailable && !onAnalyze && !onReact) return null;
  const choose = (action: () => void) => { pendingAction.current = action; setAnchor(null); };
  const pickReaction = (emoji: string) => {
    setAnchor(null);
    setPicker(null);
    // Klik emoji yang sama = cabut reaksi (perilaku WhatsApp).
    onReact?.(myReaction === emoji ? '' : emoji);
  };
  const hovering = !!hoverTarget && !anchor && !picker;
  const buttonStyle = {
    width: 34, height: 34, minWidth: '0 !important', minHeight: '0 !important', p: 0, flex: '0 1 34px',
    color: WA.text, borderRadius: '50% !important',
    '&:hover, &:focus-visible': { bgcolor: WA.listHover },
  };
  const more = <IconButton className="message-actions" aria-label="Opsi pesan" aria-haspopup="menu"
    aria-expanded={!!anchor} aria-controls={anchor ? id : undefined}
    onClick={event => {
      event.stopPropagation();
      const age = Date.now() - Date.parse(message.created_at);
      setEditable(age >= 0 && age < 900000);
      setAnchor(positionBelow(event.currentTarget));
    }}
    sx={hovering ? buttonStyle : { ...buttonStyle, position: 'absolute', top: 1, right: 1, zIndex: 1,
      opacity: 0, pointerEvents: 'none', '&:focus-visible': { opacity: 1, pointerEvents: 'auto', bgcolor: WA.panel } }}>
    <MoreVertIcon sx={{ fontSize: 20 }} />
  </IconButton>;
  const reactions = onReact && <>
    {REACTION_EMOJIS.map(emoji => {
      const active = myReaction === emoji;
      return <IconButton key={emoji} aria-label={active ? 'Cabut reaksi ' + emoji : 'Beri reaksi ' + emoji}
        aria-pressed={active} onClick={() => pickReaction(emoji)}
        sx={{ ...buttonStyle, fontSize: 19, lineHeight: 1, bgcolor: active ? alpha(WA.green, .23) : 'transparent',
          '@media (prefers-reduced-motion: no-preference)': {
            '&:hover > span': { transform: 'translateY(-2px) scale(1.18)' },
            '& > span': { transition: 'transform 110ms ease-out' },
          } }}>
        <span>{emoji}</span>
      </IconButton>;
    })}
    <IconButton aria-label="Reaksi lainnya" aria-haspopup="dialog" sx={buttonStyle}
      onClick={event => {
        const pos = positionBelow(event.currentTarget);
        if (anchor) choose(() => setPicker(pos));
        else setPicker(pos);
      }}>
      <AddReactionOutlinedIcon sx={{ fontSize: 21 }} />
    </IconButton>
  </>;
  return <>
    {hovering ? <Popper open disablePortal anchorEl={hoverTarget} placement={outgoing ? 'top-end' : 'top-start'}
      modifiers={[
        { name: 'offset', options: { offset: [0, -3] } },
        { name: 'flip', options: { padding: 4, fallbackPlacements: [outgoing ? 'bottom-end' : 'bottom-start'] } },
        { name: 'preventOverflow', options: { padding: 4, altAxis: true, tether: false } },
      ]}
      data-message-toolbar role="group" aria-label="Tindakan cepat pesan"
      sx={{ zIndex: 3, maxWidth: 'calc(100cqw - 16px)', '&[data-popper-reference-hidden]': { visibility: 'hidden' } }}>
      <Stack direction="row" sx={{ alignItems: 'center', p: '3px 4px', borderRadius: '24px', bgcolor: WA.panel,
        border: '1px solid ' + WA.border, boxShadow: '0 3px 12px rgba(0,0,0,.22)', userSelect: 'none' }}>
        {reactions}
        {onReact && <Box aria-hidden sx={{ width: '1px', height: 24, flexShrink: 0, mx: .625, bgcolor: WA.border }} />}
        {onReply && <IconButton aria-label="Balas" sx={buttonStyle} onClick={onReply}>
          <svg aria-hidden width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 5 4 10l5 5M4 10h10a5 5 0 0 1 5 5v3" />
          </svg>
        </IconButton>}
        {more}
      </Stack>
    </Popper> : more}
    {picker && onReact && <Popover open anchorReference="anchorPosition" anchorPosition={picker}
      transformOrigin={{ vertical: 'top', horizontal: outgoing ? 'right' : 'center' }}
      onClose={() => setPicker(null)}
      slotProps={{ paper: { role: 'dialog', 'aria-label': 'Pilih reaksi', sx: { width: 356, maxWidth: 'calc(100vw - 32px)',
        overflow: 'hidden', borderRadius: '18px', bgcolor: WA.panel } } }}>
      <Suspense fallback={<Box sx={{ py: 6, textAlign: 'center' }}><CircularProgress aria-label="Memuat emoji" size={24} /></Box>}>
        <EmojiPickerContent onSelect={pickReaction} />
      </Suspense>
    </Popover>}
    <Menu id={id} anchorReference="anchorPosition" anchorPosition={anchor ?? undefined} open={!!anchor} onClose={() => setAnchor(null)}
      transformOrigin={{ vertical: 'top', horizontal: outgoing ? 'right' : 'center' }}
      slotProps={{ paper: { sx: { minWidth: 232, py: 0.5, borderRadius: '12px' } }, transition: { onExited: () => { const action = pendingAction.current; pendingAction.current = null; action?.(); } } }}>
      {onReact && <Box sx={{ px: 1.5, pt: .75, pb: 1 }} onClick={event => event.stopPropagation()}>
        <Typography sx={{ fontSize: 11, fontWeight: 600, color: WA.meta, mb: .5 }}>Beri reaksi</Typography>
        <Stack direction="row">{reactions}</Stack>
      </Box>}
      {outgoing && tools?.info && message.wa_msg_id && !message.revoked &&
        !['failed_send', 'uncertain', 'pending_retry'].includes(message.delivery_status || '') && !['call', 'system', 'deleted_for_me'].includes(message.media_type || '') &&
        <MenuItem onClick={() => choose(() => tools.info?.(message))}><ListItemIcon><InfoIcon fontSize="small" /></ListItemIcon><ListItemText>Info pesan</ListItemText></MenuItem>}
      {onReply && <MenuItem onClick={() => choose(onReply)}><ListItemIcon><ReplyIcon fontSize="small" /></ListItemIcon><ListItemText>Balas</ListItemText></MenuItem>}
      {replyUnavailable && <MenuItem disabled sx={{ maxWidth: 280 }}><ListItemIcon><ReplyIcon fontSize="small" /></ListItemIcon><ListItemText primary="Balas" secondary={replyUnavailable} sx={{ whiteSpace: 'normal' }} /></MenuItem>}
      {text && <MenuItem onClick={() => choose(() => {
        void navigator.clipboard.writeText(text).then(() => swalToast('Teks disalin')).catch(() => swalToast('Teks belum dapat disalin. Coba pilih teks secara manual.', 'error'));
      })}><ListItemIcon><ContentCopyIcon fontSize="small" /></ListItemIcon><ListItemText>Salin teks</ListItemText></MenuItem>}
      {voiceURL && <MediaDownloadButton url={voiceURL} message={message} closeMenu={() => setAnchor(null)} />}
      {canChange && outgoing && message.from_human && !message.media_type && editable &&
        <MenuItem onClick={() => choose(() => tools.change?.({ action: 'edit', message }))}>
          <ListItemIcon><EditIcon fontSize="small" /></ListItemIcon><ListItemText>Edit pesan</ListItemText>
        </MenuItem>}
      {canChange && <MenuItem onClick={() => choose(() => tools.change?.({ action: pinned ? 'unpin' : 'pin', message }))}>
        <ListItemIcon><PushPinIcon fontSize="small" /></ListItemIcon><ListItemText>{pinned ? 'Lepas sematan' : 'Sematkan pesan'}</ListItemText>
      </MenuItem>}
      {tools && canForward(message, outgoing) && <MenuItem onClick={() => choose(() => tools.relay([message]))}>
        <ListItemIcon><ShortcutIcon fontSize="small" /></ListItemIcon><ListItemText>Teruskan pesan</ListItemText>
      </MenuItem>}
      {text && tools && <MenuItem onClick={() => choose(() => tools.forward({ id: messageID, text, outgoing }))}>
        <ListItemIcon><ForwardOutlinedIcon fontSize="small" /></ListItemIcon><ListItemText>Teruskan teks</ListItemText>
      </MenuItem>}
      {star && tools && <MenuItem onClick={() => choose(() => tools.toggle(star))}>
        <ListItemIcon>{starred ? <StarIcon fontSize="small" /> : <StarBorderIcon fontSize="small" />}</ListItemIcon>
        <ListItemText>{starred ? 'Hapus bintang' : 'Beri bintang'}</ListItemText>
      </MenuItem>}
      {star && tools && <MenuItem onClick={() => choose(() => tools.select({ id: messageID, text: text || '', outgoing, key: star }))}>
        <ListItemIcon><CheckBoxOutlinedIcon fontSize="small" /></ListItemIcon><ListItemText>Pilih pesan</ListItemText>
      </MenuItem>}
      {onAnalyze && <MenuItem onClick={() => choose(onAnalyze)}><ListItemIcon><AutoAwesomeIcon fontSize="small" /></ListItemIcon><ListItemText>{analysisLabel || 'Analisis gambar'}</ListItemText></MenuItem>}
      {canChange && tools?.forget && message.wa_msg_id && !(message.message && message.reply) &&
        <MenuItem onClick={() => choose(() => tools.forget?.(message))}>
          <ListItemIcon><DeleteOutlineIcon fontSize="small" /></ListItemIcon><ListItemText>Hapus untuk saya</ListItemText>
        </MenuItem>}
      {onRevoke && <MenuItem onClick={() => choose(onRevoke)} sx={{ color: 'error.main' }}><ListItemIcon sx={{ color: 'inherit' }}><DeleteOutlineIcon fontSize="small" /></ListItemIcon><ListItemText>Hapus untuk semua orang</ListItemText></MenuItem>}
    </Menu>
  </>;
}
