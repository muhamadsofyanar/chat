// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import CopyIcon from '@mui/icons-material/ContentCopyOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import HideIcon from '@mui/icons-material/VisibilityOffOutlined';
import ShowIcon from '@mui/icons-material/VisibilityOutlined';
import CheckIcon from '@mui/icons-material/CheckRounded';
import { swalToast } from '../../services/swal';

export type IntegrationSecret = { label: 'Kunci API' | 'Secret webhook'; value: string };

export default function SecretDialog({ secret, onClose }: { secret: IntegrationSecret; onClose: () => void }) {
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const toggleLabel = visible ? 'Sembunyikan' : 'Tampilkan';

  useEffect(() => {
    if (!visible) return;
    const hide = () => setVisible(false);
    const timer = window.setTimeout(hide, 30_000);
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [visible]);

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(secret.value);
      setCopied(true);
      setVisible(false);
    } catch {
      swalToast('Pilih Tampilkan untuk menyalin secara manual.', 'info');
    }
  };

  return <Dialog open fullWidth maxWidth="xs" aria-labelledby="api-secret-title" aria-describedby="api-secret-info"
    onClose={(_, reason) => { if (reason !== 'backdropClick' || copied) onClose(); }}
    slotProps={{ paper: { sx: { m: 1.5, width: 'calc(100% - 24px)', borderRadius: '28px', border: 0 } } }}>
    <DialogTitle id="api-secret-title" sx={{ display: 'flex', gap: 1.5, alignItems: 'center', border: 0, pb: 1 }}>
      <LockIcon color="primary" />{secret.label} baru
    </DialogTitle>
    <DialogContent sx={{ pb: 0 }}>
      <Typography id="api-secret-info" variant="body2" color="text.secondary">
        Simpan di server Anda. Setelah ditutup, nilai ini tidak bisa dilihat lagi.
      </Typography>
      <Stack direction="row" sx={{ alignItems: 'center', gap: 1, mt: 2, pl: 2, pr: 1, py: 1, minHeight: 56, bgcolor: 'var(--color-surface-muted)', borderRadius: '12px' }}>
        <Box sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', userSelect: 'all', fontSize: 14 }}>
          {visible ? secret.value : '•••• •••• •••• ••••'}
        </Box>
        <Tooltip title={toggleLabel} placement="top" disableInteractive>
          <IconButton aria-label={toggleLabel} onClick={() => setVisible(!visible)}>
            {visible ? <HideIcon fontSize="small" /> : <ShowIcon fontSize="small" />}
          </IconButton>
        </Tooltip>
      </Stack>
    </DialogContent>
    <DialogActions sx={{ border: 0, px: { xs: 2, sm: 3 }, pb: 2.5 }}>
      <Button onClick={onClose}>Selesai</Button>
      <Button variant="contained" startIcon={copied ? <CheckIcon /> : <CopyIcon />} onClick={copySecret} aria-live="polite">
        {copied ? 'Disalin' : 'Salin'}
      </Button>
    </DialogActions>
  </Dialog>;
}
