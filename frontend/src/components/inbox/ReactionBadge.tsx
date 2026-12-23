// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Box, ButtonBase, Popover, Stack, Typography } from '@mui/material';
import type { ChatMsg } from '../../types';
import { useInboxPalette } from './palette';

export default function ReactionBadge({ reactions, remove }: { reactions: NonNullable<ChatMsg['reactions']>; remove?: () => void }) {
  const wa = useInboxPalette();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const icons = [...new Set(reactions.map(r => r.emoji))].slice(0, 3);
  return <>
    <ButtonBase data-reaction-badge aria-label={'Lihat ' + reactions.length + ' reaksi'} aria-expanded={!!anchor}
      onClick={event => { event.stopPropagation(); setAnchor(event.currentTarget); }}
      sx={{ position: 'absolute', right: 9, bottom: -21, zIndex: 1, minWidth: '30px !important', height: 27,
        minHeight: '27px !important', px: .6, gap: .25, whiteSpace: 'nowrap', borderRadius: '20px !important',
        fontSize: 15, lineHeight: 1, bgcolor: wa.panelAlt, color: wa.text, border: '2px solid ' + wa.chatBg,
        boxShadow: '0 1px 3px #0002', '&:focus-visible': { outline: '2px solid ' + wa.green } }}>
      {icons.map(icon => <span key={icon}>{icon}</span>)}
      {reactions.length > 1 && <Box component="span" sx={{ fontSize: 12, mx: .25 }}>{reactions.length}</Box>}
    </ButtonBase>
    <Popover anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{ paper: { role: 'dialog', 'aria-label': 'Reaksi', sx: { minWidth: 216, maxWidth: 310, maxHeight: '55dvh',
        bgcolor: wa.panel, color: wa.text, borderRadius: '16px', py: 1 } } }}>
      {reactions.map((r,i) => <Stack direction="row" key={i} sx={{ px: 2, alignItems: 'center', gap: 2, minHeight: 44 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography noWrap sx={{ fontSize: 14 }}>{r.mine ? 'Anda' : r.reactor_name || 'Pengguna WhatsApp'}</Typography>
          {r.mine && remove && <ButtonBase sx={{ fontSize: 12, color: wa.meta }}
            onClick={() => { setAnchor(null); remove(); }}>Hapus reaksi</ButtonBase>}
        </Box>
        <Box sx={{ fontSize: 20 }}>{r.emoji}</Box>
      </Stack>)}
    </Popover>
  </>;
}
