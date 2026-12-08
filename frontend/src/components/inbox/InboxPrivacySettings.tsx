// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';
import { Box, FormControlLabel, IconButton, Popover, Stack, Switch, Tooltip, Typography } from '@mui/material';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import CloseIcon from '@mui/icons-material/Close';

import { inboxPrivacyOptions, type Privacy, type PrivacyKey } from './useInboxPrivacy';

export default function InboxPrivacySettings({ privacy, toggle }: { privacy: Privacy; toggle: (key: PrivacyKey) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const active = Object.values(privacy).some(Boolean);
  return <>
    <Tooltip title="Privasi Inbox">
      <IconButton size="small" aria-label="Privasi Inbox" aria-haspopup="dialog" aria-expanded={Boolean(anchor)} onClick={event => setAnchor(event.currentTarget)} color={active ? 'primary' : 'default'}>
        <VisibilityOffOutlinedIcon fontSize="small" />
      </IconButton>
    </Tooltip>
    <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ paper: { role: 'dialog', 'aria-label': 'Privasi Inbox', sx: { width: 320, maxWidth: 'calc(100vw - 32px)', p: 2 } } }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: .5 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>Privasi Inbox</Typography>
        <IconButton size="small" aria-label="Tutup privasi" onClick={() => setAnchor(null)}><CloseIcon fontSize="small" /></IconButton>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Pilih bagian yang diburamkan.</Typography>
      <Box sx={{ display: 'grid' }}>
        {inboxPrivacyOptions.map(([key, label]) => <FormControlLabel key={key} label={label} labelPlacement="start" control={<Switch checked={privacy[key]} onChange={() => toggle(key)} slotProps={{ input: { 'aria-label': label } }} />} sx={{ m: 0, py: .5, justifyContent: 'space-between', gap: 2, '& .MuiFormControlLabel-label': { fontSize: 14 } }} />)}
      </Box>
    </Popover>
  </>;
}
