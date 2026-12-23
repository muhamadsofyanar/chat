// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, DialogTitle, IconButton, Stack, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import EventIcon from '@mui/icons-material/EventOutlined';

export default function BlastDialogHeader({ titleId, title, scheduled, subtitle, onClose, closeLabel, busy }: {
  titleId: string; title: string; scheduled?: boolean; subtitle?: string;
  onClose: () => void; closeLabel: string; busy?: boolean;
}) {
  return <Stack direction="row" sx={{ alignItems: 'center', gap: { xs: 1.25, sm: 1.75 }, px: { xs: 2, sm: 3 }, py: { xs: 1.5, sm: 2 } }}>
    <Box sx={{ display: 'grid', placeItems: 'center', width: { xs: 38, sm: 46 }, aspectRatio: '1',
      flexShrink: 0, borderRadius: '50%', bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)',
      '@media (max-width: 359px)': { display: 'none' } }}>{scheduled ? <EventIcon /> : <CampaignIcon />}</Box>
    <Box sx={{ minWidth: 0, flex: 1 }}>
      <DialogTitle id={titleId} sx={{ p: 0, border: 0, fontWeight: 400, fontSize: { xs: 20, sm: 23 }, lineHeight: 1.3 }}>{title}</DialogTitle>
      {subtitle && <Typography variant="body2" noWrap title={subtitle} color="text.secondary" sx={{ mt: .25 }}>{subtitle}</Typography>}
    </Box>
    <IconButton aria-label={closeLabel} disabled={busy} onClick={onClose}><CloseIcon /></IconButton>
  </Stack>;
}
