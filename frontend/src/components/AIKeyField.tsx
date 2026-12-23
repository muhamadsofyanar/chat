// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useId, useRef, useState } from 'react';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton,
  InputAdornment, Stack, TextField, Typography, useMediaQuery,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/CloseRounded';
import HelpIcon from '@mui/icons-material/HelpOutlineRounded';
import KeyIcon from '@mui/icons-material/KeyOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import OpenIcon from '@mui/icons-material/OpenInNewRounded';

const providers = {
  openrouter: {
    name: 'OpenRouter',
    url: 'https://openrouter.ai/settings/keys',
    signIn: 'Masuk ke OpenRouter dan pilih workspace.',
    create: 'Di API keys, pilih Create. Beri nama ChatLoop, lalu simpan.',
    prefix: 'sk-or-…',
  },
  codingportal: {
    name: 'Premium Portal',
    url: 'https://ppe.premiumportal.id/dashboard/ai-gateway?tab=api-key',
    signIn: 'Masuk ke Premium Portal dan buka AI Gateway.',
    create: 'Buka API Key dan gunakan kunci untuk ChatLoop. Pilih Muat model lalu simpan.',
    prefix: 'API key Premium Portal',
  },
  deepseek: {
    name: 'DeepSeek',
    url: 'https://platform.deepseek.com/api_keys',
    signIn: 'Masuk ke DeepSeek Platform.',
    create: 'Di API keys, buat key baru dengan nama ChatLoop.',
    prefix: 'sk-…',
  },
};

interface Props {
  provider: keyof typeof providers;
  value: string;
  onChange: (key: string) => void;
}

export default function AIKeyField({ provider, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const { name, url, prefix, signIn, create } = providers[provider];
  const stored = value.includes('*');
  const close = () => setOpen(false);

  return <Box>
    <TextField label={'API key ' + name} type="password" fullWidth autoComplete="new-password" value={value}
      inputRef={input} placeholder={prefix}
      onFocus={() => { if (stored) input.current?.select(); }}
      onChange={event => onChange(event.target.value)}
      slotProps={{ input: {
        startAdornment: <InputAdornment position="start"><KeyIcon fontSize="small" /></InputAdornment>,
        endAdornment: stored ? <InputAdornment position="end">
          <LockIcon sx={{ fontSize: 17 }} titleAccess="Key tersimpan" />
        </InputAdornment> : undefined,
      } }} />
    <Button size="small" type="button" aria-haspopup="dialog" aria-label={'Cara mendapatkan API key ' + name}
      onClick={() => setOpen(true)} startIcon={<HelpIcon />}
      sx={{ mt: .25, ml: -.75, minHeight: 36, px: 1 }}>
      Cara mendapatkan API key
    </Button>
    <Dialog open={open} onClose={close} maxWidth={false} aria-labelledby={id}
      transitionDuration={reduced ? 0 : { enter: 200, exit: 150 }}
      slotProps={{ paper: { sx: {
        width: 468, maxWidth: 'calc(100% - 24px)', maxHeight: 'calc(100dvh - 24px)',
        m: 1.5, borderRadius: '28px', border: 0,
      } } }}>
      <Stack direction="row" sx={{ px: { xs: 2, sm: 3 }, pt: 2.5, pb: 1.5, alignItems: 'center', gap: 1.5 }}>
        <Box aria-hidden sx={{
          display: 'grid', placeItems: 'center', bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)',
          width: 42, height: 42, borderRadius: '50%', flexShrink: 0,
        }}><KeyIcon /></Box>
        <DialogTitle id={id} sx={{ p: 0, flex: 1, border: 0, fontSize: { xs: 19, sm: 22 }, lineHeight: 1.25 }}>
          API key {name}
        </DialogTitle>
        <IconButton type="button" aria-label="Tutup" onClick={close}><CloseIcon /></IconButton>
      </Stack>
      <DialogContent sx={{ px: { xs: 2.25, sm: 3 }, py: 1.5 }}>
        <Stack component="ol" spacing={2} sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {[signIn, create, 'Salin key, lalu tempel di ChatLoop.'].map((step, index) =>
            <Stack key={step} component="li" direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
              <Box component="span" aria-hidden sx={{
                flexShrink: 0, display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: '50%',
                bgcolor: 'var(--color-surface-muted)', color: 'primary.main', fontWeight: 500, fontSize: 14,
              }}>{index + 1}</Box>
              <Typography sx={{ fontSize: 15, lineHeight: 1.6 }}>{step}</Typography>
            </Stack>)}
        </Stack>
      </DialogContent>
      <DialogActions disableSpacing sx={{ p: { xs: 1.5, sm: 3 }, pt: 1.5, flexWrap: 'wrap', gap: .5,
        '& .MuiButton-root': { minHeight: 44, px: { xs: 1.5, sm: 2.5 } },
      }}>
        <Button type="button" onClick={close}>Selesai</Button>
        <Button href={url} target="_blank" rel="noopener noreferrer" variant="contained" endIcon={<OpenIcon />}>
          Buka {name}
        </Button>
      </DialogActions>
    </Dialog>
  </Box>;
}
