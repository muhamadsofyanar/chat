// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useId, useRef, useState, type ReactNode } from 'react';
import {
  Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, Stack, useMediaQuery,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/CloseRounded';

interface Props {
  title: string;
  icon: ReactNode;
  width: number;
  submitLabel: string;
  busy: boolean;
  disabled?: boolean;
  fullScreenMobile?: boolean;
  children: ReactNode;
  onSubmit: () => Promise<boolean>;
  onDismiss: () => void;
}

// Each opening owns its draft. Dismiss after the exit transition to avoid
// leaving credentials in the dashboard state or showing an empty form on close.
export default function AccountDialog({ title, icon, width, submitLabel, busy, disabled, fullScreenMobile, children, onSubmit, onDismiss }: Props) {
  const id = useId();
  const [open, setOpen] = useState(true);
  const submitting = useRef(false);
  const compact = useMediaQuery('(max-width:599px)');
  const fullScreen = compact && !!fullScreenMobile;
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const close = () => { if (!busy && !submitting.current) setOpen(false); };

  return <Dialog open={open} onClose={close} aria-labelledby={id} maxWidth={false}
    fullScreen={fullScreen} transitionDuration={reducedMotion ? 0 : { enter: 210, exit: 150 }}
    slotProps={{
      transition: { onExited: onDismiss },
      paper: { sx: {
        width: fullScreen ? '100%' : width, m: fullScreen ? 0 : { xs: 1.5, sm: 3 },
        maxWidth: fullScreen ? '100%' : { xs: 'calc(100% - 24px)', sm: 'calc(100% - 48px)' },
        maxHeight: fullScreen ? '100dvh' : { xs: 'calc(100dvh - 24px)', sm: 'calc(100dvh - 48px)' },
        borderRadius: fullScreen ? 0 : '28px',
        border: 0, overflow: 'hidden',
      } },
    }}>
    <Box component="form" aria-busy={busy} noValidate onSubmit={async event => {
      event.preventDefault();
      if (submitting.current || busy || disabled || !open) return;
      const form = event.currentTarget;
      submitting.current = true;
      try {
        if (await onSubmit()) setOpen(false);
        else requestAnimationFrame(() => {
          const issue = form.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]');
          issue?.focus({ preventScroll: true });
          issue?.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
        });
      } finally {
        submitting.current = false;
      }
    }} sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: '1 1 auto' }}>
      <Stack direction="row" sx={{ px: { xs: 2, sm: 3 }, py: { xs: 1.25, sm: 2.5 }, alignItems: 'center', gap: 1.5 }}>
        <Box aria-hidden sx={{
          width: 42, height: 42, display: { xs: 'none', sm: 'grid' }, placeItems: 'center', flexShrink: 0,
          bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)', borderRadius: '50%',
        }}>{icon}</Box>
        <DialogTitle id={id} sx={{ p: 0, flex: 1, border: 0, fontSize: { xs: 20, sm: 23 }, lineHeight: 1.3, overflowWrap: 'anywhere' }}>
          {title}
        </DialogTitle>
        <IconButton type="button" aria-label="Tutup" disabled={busy} onClick={close}><CloseIcon /></IconButton>
      </Stack>
      <DialogContent sx={{
        px: { xs: 2, sm: 3 }, py: { xs: 1.5, sm: 1 }, overscrollBehavior: 'contain',
        '& .MuiFormHelperText-root': { mx: .5, mt: .6 },
        '& .MuiOutlinedInput-root': { borderRadius: '8px' },
      }}>{children}</DialogContent>
      <DialogActions sx={{
        justifyContent: 'flex-end', gap: .5, px: { xs: 2, sm: 3 }, pt: { xs: 1.5, sm: 2 },
        pb: { xs: 'max(12px, env(safe-area-inset-bottom))', sm: 2.5 },
        borderTop: theme => fullScreen ? '1px solid ' + theme.palette.divider : 0,
        '& .MuiButton-root': { minHeight: 44, px: { xs: 1.75, sm: 2.5 } },
      }}>
        <Button type="button" onClick={close} disabled={busy}>Batal</Button>
        <Button type="submit" variant="contained" disabled={busy || disabled}
          startIcon={busy ? <CircularProgress color="inherit" size={16} /> : undefined}>
          {busy ? 'Menyimpan…' : submitLabel}
        </Button>
      </DialogActions>
    </Box>
  </Dialog>;
}
