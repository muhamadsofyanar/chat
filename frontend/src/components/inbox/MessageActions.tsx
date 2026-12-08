// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useId, useRef, useState } from 'react';
import { Box, IconButton, Menu, MenuItem, ListItemIcon, ListItemText, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import ReplyIcon from '@mui/icons-material/Reply';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { swalToast } from '../../services/swal';
import { useInboxPalette } from './palette';
import { REACTION_EMOJIS } from './messagePresentation';

export default function MessageActions({ onReply, onRevoke, text, outgoing, replyUnavailable, onAnalyze, analysisLabel, onReact, myReaction }: {
  onAnalyze?: () => void; analysisLabel?: string;
  onReply?: () => void; onRevoke?: () => void; text?: string; outgoing: boolean; replyUnavailable?: string;
  onReact?: (emoji: string) => void; myReaction?: string;
}) {
  const WA = useInboxPalette();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const id = useId();
  const pendingAction = useRef<(() => void) | null>(null);
  if (!onReply && !onRevoke && !text && !replyUnavailable && !onAnalyze && !onReact) return null;
  const choose = (action: () => void) => { pendingAction.current = action; setAnchor(null); };
  const pickReaction = (emoji: string) => {
    setAnchor(null);
    // Klik emoji yang sama = cabut reaksi (perilaku WhatsApp).
    onReact?.(myReaction === emoji ? '' : emoji);
  };
  return <>
    <IconButton className="message-actions" aria-label="Opsi pesan" aria-haspopup="menu" aria-expanded={Boolean(anchor)} aria-controls={anchor ? id : undefined}
      onClick={event => { event.stopPropagation(); setAnchor(event.currentTarget); }}
      sx={{ position: 'absolute', top: 2, right: 2, zIndex: 1, minWidth: 32, minHeight: 32, width: 32, height: 32, p: 0.5, borderRadius: '6px', color: WA.meta, bgcolor: outgoing ? WA.bubbleOut : WA.bubbleIn, opacity: anchor ? 1 : 0, '&:focus-visible': { opacity: 1 }, '@media (hover: none), (pointer: coarse)': { opacity: 1 } }}>
      <ExpandMoreIcon sx={{ fontSize: 21 }} />
    </IconButton>
    <Menu id={id} anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{ paper: { sx: { minWidth: 232, py: 0.5, borderRadius: '8px' } }, transition: { onExited: () => { const action = pendingAction.current; pendingAction.current = null; action?.(); } } }}>
      {onReact && (
        <Box sx={{ px: 1.5, pt: 0.75, pb: 1 }} onClick={event => event.stopPropagation()}>
          <Typography sx={{ fontSize: 11, fontWeight: 600, color: WA.meta, mb: 0.5 }}>Beri reaksi</Typography>
          <Stack direction="row" spacing={0.25}>
            {REACTION_EMOJIS.map(emoji => {
              const active = myReaction === emoji;
              return (
                <IconButton
                  key={emoji}
                  size="small"
                  aria-label={active ? `Cabut reaksi ${emoji}` : `Beri reaksi ${emoji}`}
                  aria-pressed={active}
                  title={active ? 'Klik lagi untuk mencabut' : emoji}
                  onClick={() => pickReaction(emoji)}
                  sx={{
                    width: 36, height: 36, minWidth: 36, minHeight: 36, p: 0, fontSize: 18, lineHeight: 1,
                    borderRadius: '8px',
                    bgcolor: active ? alpha(WA.green, 0.16) : 'transparent',
                    border: '1px solid',
                    borderColor: active ? alpha(WA.green, 0.4) : 'transparent',
                    '&:hover': { bgcolor: alpha(WA.green, 0.12) },
                  }}
                >
                  {emoji}
                </IconButton>
              );
            })}
          </Stack>
        </Box>
      )}
      {onReply && <MenuItem onClick={() => choose(onReply)}><ListItemIcon><ReplyIcon fontSize="small" /></ListItemIcon><ListItemText>Balas</ListItemText></MenuItem>}
      {replyUnavailable && <MenuItem disabled sx={{ maxWidth: 280 }}><ListItemIcon><ReplyIcon fontSize="small" /></ListItemIcon><ListItemText primary="Balas" secondary={replyUnavailable} sx={{ whiteSpace: 'normal' }} /></MenuItem>}
      {text && <MenuItem onClick={() => choose(() => {
        void navigator.clipboard.writeText(text).then(() => swalToast('Teks disalin')).catch(() => swalToast('Teks belum dapat disalin. Coba pilih teks secara manual.', 'error'));
      })}><ListItemIcon><ContentCopyIcon fontSize="small" /></ListItemIcon><ListItemText>Salin teks</ListItemText></MenuItem>}
      {onAnalyze && <MenuItem onClick={() => choose(onAnalyze)}><ListItemIcon><AutoAwesomeIcon fontSize="small" /></ListItemIcon><ListItemText>{analysisLabel || 'Analisis gambar'}</ListItemText></MenuItem>}
      {onRevoke && <MenuItem onClick={() => choose(onRevoke)} sx={{ color: 'error.main' }}><ListItemIcon sx={{ color: 'inherit' }}><DeleteOutlineIcon fontSize="small" /></ListItemIcon><ListItemText>Hapus untuk semua orang</ListItemText></MenuItem>}
    </Menu>
  </>;
}
