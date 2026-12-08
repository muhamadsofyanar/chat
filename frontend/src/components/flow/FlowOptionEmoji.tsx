// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { lazy, Suspense, useState } from 'react';
import { Box, Button, CircularProgress, IconButton, Popover, Stack, Tooltip, Typography } from '@mui/material';
import AddReactionIcon from '@mui/icons-material/AddReactionOutlined';
import CloseIcon from '@mui/icons-material/Close';

const EmojiPickerContent = lazy(() => import('../editor/EmojiPickerContent'));

export default function FlowOptionEmoji({ value, onChange }: { value: string; onChange: (emoji: string) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const choose = (emoji: string) => { onChange(emoji); setAnchor(null); };
  return <>
    <Tooltip title={value ? 'Ganti emoji' : 'Tambah emoji'}>
      <IconButton size="small" aria-label={value ? 'Ganti emoji pilihan' : 'Tambah emoji pilihan'} onClick={event => setAnchor(event.currentTarget)}>
        {value ? <Box component="span" sx={{ fontSize: 21, lineHeight: 1.2 }}>{value}</Box> : <AddReactionIcon fontSize="small" />}
      </IconButton>
    </Tooltip>
    {anchor && <Popover open anchorEl={anchor} onClose={() => setAnchor(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      slotProps={{ paper: { role: 'dialog', 'aria-label': 'Emoji pilihan', sx: { width: 360, maxWidth: 'calc(100vw - 24px)', height: 'min(520px, calc(100dvh - 32px))', display: 'flex', flexDirection: 'column', overflow: 'hidden' } } }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 2, py: 1, flexShrink: 0 }}>
        <Typography variant="subtitle2">Emoji pilihan</Typography>
        <IconButton size="small" aria-label="Tutup emoji" onClick={() => setAnchor(null)}><CloseIcon fontSize="small" /></IconButton>
      </Stack>
      <Box sx={{ flex: 1, minHeight: 0, '& .EmojiPickerReact': { height: '100% !important' } }}>
        <Suspense fallback={<Box sx={{ py: 6, textAlign: 'center' }}><CircularProgress size={24} aria-label="Memuat emoji" /></Box>}>
          <EmojiPickerContent onSelect={choose} />
        </Suspense>
      </Box>
      {value && <Box sx={{ px: 2, py: 1, borderTop: '1px solid', borderColor: 'divider', flexShrink: 0 }}>
        <Button color="inherit" size="small" onClick={() => choose('')}>Hapus emoji</Button>
      </Box>}
    </Popover>}
  </>;
}
