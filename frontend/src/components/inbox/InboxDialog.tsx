// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useId, type ReactNode } from 'react';
import { Box, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, Typography, useTheme } from '@mui/material';
import CloseIcon from '@mui/icons-material/CloseRounded';
import { workspaceColors, workspaceFont } from '../../theme/workspace';

export default function InboxDialog({ title, subtitle, icon, busy, onClose, children, actions }: {
  title: string;
  subtitle: string;
  icon: ReactNode;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
  actions: ReactNode;
}) {
  const id = useId();
  const colors = workspaceColors(useTheme().palette.mode);
  return <Dialog open onClose={busy ? undefined : onClose} aria-labelledby={id} maxWidth={false}
    slotProps={{ paper: { sx: {
      width: 488, m: { xs: 1.5, sm: 3 }, maxWidth: 'calc(100% - 24px)',
      maxHeight: { xs: 'calc(100dvh - 24px)', sm: 'calc(100dvh - 48px)' },
      borderRadius: { xs: '24px', sm: '28px' }, border: 0, bgcolor: colors.surface,
      color: colors.text, boxShadow: colors.shadow, fontFamily: workspaceFont, overflow: 'hidden',
    } } }}>
    <Stack direction="row" sx={{ alignItems: 'center', px: { xs: 2, sm: 3 }, py: { xs: 1.75, sm: 2.5 }, gap: 1.5 }}>
      <Box aria-hidden sx={{ width: 44, height: 44, borderRadius: '50%', display: 'grid', flexShrink: 0,
        placeItems: 'center', bgcolor: colors.selected, color: colors.onSelected }}>{icon}</Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <DialogTitle id={id} sx={{ p: 0, border: 0, lineHeight: 1.3, fontSize: { xs: 19, sm: 22 }, fontWeight: 400 }}>{title}</DialogTitle>
        <Typography noWrap title={subtitle} sx={{ color: colors.secondary, mt: .25, fontSize: 13 }}>{subtitle}</Typography>
      </Box>
      <IconButton aria-label="Tutup dialog" onClick={onClose} disabled={busy} sx={{ width: 44, height: 44, color: colors.secondary }}><CloseIcon /></IconButton>
    </Stack>
    <DialogContent sx={{ px: { xs: 2, sm: 3 }, py: 1, overscrollBehavior: 'contain', scrollbarWidth: 'thin',
      '& .MuiOutlinedInput-root': { borderRadius: '10px' }, '& .MuiFormHelperText-root': { mx: .5 } }}>
      {children}
    </DialogContent>
    <DialogActions sx={{ px: { xs: 2, sm: 3 }, pt: 1.5, pb: { xs: 2, sm: 2.5 }, border: 0, gap: .5,
      '& .MuiButton-root': { borderRadius: '24px', minHeight: 42, px: 2.5 } }}>
      {actions}
    </DialogActions>
  </Dialog>;
}
