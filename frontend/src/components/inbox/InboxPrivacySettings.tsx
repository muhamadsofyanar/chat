// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import PhoneIcon from '@mui/icons-material/PhoneOutlined';
import { useState } from 'react';
import BlockIcon from '@mui/icons-material/BlockRounded';
import { Box, Button, Divider, FormControlLabel, IconButton, Popover, Stack, Switch, Tooltip, Typography } from '@mui/material';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import CloseIcon from '@mui/icons-material/Close';

import { inboxPrivacyOptions, type Privacy, type PrivacyKey } from './useInboxPrivacy';

export default function InboxPrivacySettings({ privacy, toggle, onBlocked, onCalls }: { onCalls?: () => void; onBlocked?: () => void; privacy: Privacy; toggle: (key: PrivacyKey) => void }) {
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
      {onBlocked && <>
        <Divider sx={{ my: 1 }} />
        <Button fullWidth startIcon={<BlockIcon />} onClick={() => { setAnchor(null); onBlocked(); }}
          sx={{ justifyContent: 'flex-start', color: 'text.primary' }}>Nomor diblokir</Button>
      </>}
      {onCalls && <Button fullWidth startIcon={<PhoneIcon />} sx={{ justifyContent: 'flex-start' }}
        onClick={() => { setAnchor(null); onCalls(); }}>Panggilan WhatsApp</Button>}
    </Popover>
  </>;
}
