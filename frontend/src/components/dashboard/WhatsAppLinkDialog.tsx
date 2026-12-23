// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useState } from 'react';
import {
  Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, IconButton, Stack, Tab, Tabs, TextField, Typography, useMediaQuery,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/CloseRounded';
import RefreshIcon from '@mui/icons-material/RefreshRounded';
import QrCodeIcon from '@mui/icons-material/QrCodeScannerRounded';
import PhoneIcon from '@mui/icons-material/PhoneAndroidRounded';
import ClockIcon from '@mui/icons-material/ScheduleRounded';
import MoreIcon from '@mui/icons-material/MoreVertRounded';
import { QRCodeSVG } from 'qrcode.react';
import WorkspaceIllustration, { type IllustrationKind } from '../common/WorkspaceIllustration';

export type LinkMethod = 'qr' | 'pairing';

interface Props {
  open: boolean;
  agentName: string;
  method: LinkMethod;
  status: string;
  qr: string;
  expiresAt: number;
  code: string;
  name: string;
  number: string;
  error: string;
  requesting: boolean;
  onClose: () => void;
  onMethod: (method: LinkMethod) => void;
  onRefresh: () => void;
  onPair: (phone: string) => void;
}

function LinkState({ title, detail, art, busy = false }: {
  title: string; detail?: string; art: IllustrationKind; busy?: boolean;
}) {
  return (
    <Stack role="status" spacing={1} sx={{ alignItems: 'center', textAlign: 'center', maxWidth: 340, px: 1.5, py: 1.5 }}>
      <WorkspaceIllustration kind={art} size={138} />
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        {busy && <CircularProgress size={16} aria-hidden />}
        <Typography variant="body1" sx={{ fontWeight: 500 }}>{title}</Typography>
      </Stack>
      {detail && <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{detail}</Typography>}
    </Stack>
  );
}

// Keep the clock local to the code. Ticking shouldn't redraw the entire dashboard.
function LiveQR({ value, expiresAt }: { value: string; expiresAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  const seconds = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  if (!seconds) return <LinkState art="phone" title="Memperbarui kode QR…" busy />;
  return (
    <Stack spacing={1.25} sx={{ alignItems: 'center', width: '100%' }}>
      <Box sx={{ display: 'grid', bgcolor: '#fff', border: '1px solid', borderColor: 'divider',
        width: { xs: 'min(216px, 100%)', sm: 236 }, overflow: 'hidden', borderRadius: '18px', p: .5 }}>
        <QRCodeSVG role="img" aria-label="Kode QR WhatsApp" value={value} size={240} level="L"
          marginSize={4} style={{ width: '100%', height: 'auto', display: 'block' }} />
      </Box>
      <Stack direction="row" spacing={.75} sx={{ color: 'text.secondary', alignItems: 'center' }}>
        <ClockIcon sx={{ fontSize: 16 }} />
        <Typography variant="caption" sx={{ fontVariantNumeric: 'tabular-nums', fontSize: 13 }}>
          Diperbarui dalam {seconds} detik
        </Typography>
      </Stack>
    </Stack>
  );
}

function Instructions({ scan }: { scan: boolean }) {
  const steps = [
    <>Buka <b>WhatsApp</b> di ponsel Anda.</>,
    <>Ketuk <b>Menu</b><MoreIcon aria-hidden sx={{ verticalAlign: 'text-bottom', fontSize: 18 }} />atau <b>Setelan</b>, lalu pilih <b>Perangkat tertaut</b>.</>,
    scan ? <>Pilih <b>Tautkan perangkat</b>, lalu arahkan kamera ke kode QR ini.</>
      : <>Pilih <b>Tautkan perangkat</b>, lalu <b>Tautkan dengan nomor telepon</b>. Masukkan kode dari ChatLoop.</>,
  ];
  return (
    <Stack component="ol" spacing={{ xs: 1.25, sm: 2.25 }}
      sx={{ p: 0, m: 0, listStyle: 'none', '& b': { fontWeight: 500, color: 'text.primary' } }}>
      {steps.map((step, index) => (
        <Stack key={index} component="li" direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
          <Box aria-hidden sx={{ display: 'grid', placeItems: 'center', flexShrink: 0,
            width: 24, height: 24, fontSize: 13, fontWeight: 500, borderRadius: '50%', color: 'primary.main',
            bgcolor: theme => alpha(theme.palette.primary.main, .1) }}>{index + 1}</Box>
          <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6, pt: '1px' }}>{step}</Typography>
        </Stack>
      ))}
    </Stack>
  );
}

export default function WhatsAppLinkDialog(props: Props) {
  const { open, status, method, qr, code, onClose, onRefresh, requesting } = props;
  const [acknowledged, setAcknowledged] = useState(true);
  const [phone, setPhone] = useState('');
  const [editingPhone, setEditingPhone] = useState(false);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const connected = status === 'connected';
  const scan = method === 'qr';
  const expired = status === 'expired' && !requesting;
  // A QR connection can still be opening when the user chooses phone pairing.
  // Keep the number field usable until a code has actually been requested.
  const busy = requesting || (!editingPhone && status === 'connecting' && !props.error);
  const activeCode = !scan && status === 'pairing' && !!code && !requesting && !editingPhone && !props.error;
  const changeMethod = (next: LinkMethod) => {
    setEditingPhone(next === 'pairing' && status !== 'pairing');
    props.onMethod(next);
    if (next === 'qr' && acknowledged && status !== 'qr' && !requesting) onRefresh();
  };
  const pair = () => {
    if (busy || !acknowledged || !phone.trim()) return;
    setEditingPhone(false);
    props.onPair(phone.trim());
  };

  function renderCode() {
    if (!acknowledged) return <LinkState art="phone" title="Kode disembunyikan"
      detail="Centang persetujuan di bawah untuk melanjutkan." />;
    if (scan) {
      if (props.error && !requesting) return <LinkState art="phone" title="QR belum tersedia" detail={props.error} />;
      if (expired) return <LinkState art="schedule" title="Kode kedaluwarsa" detail="Muat ulang QR untuk melanjutkan." />;
      if (status === 'qr' && qr) return <LiveQR value={qr} expiresAt={props.expiresAt} />;
      if ((status === 'unavailable' || status === 'disconnected') && !requesting) return <LinkState art="phone" title="Koneksi terputus" detail="Periksa koneksi internet Anda, lalu muat ulang QR." />;
      return <LinkState art="phone" title="Menyiapkan QR…" busy />;
    }
    if (activeCode) return (
      <Stack role="status" spacing={1} sx={{ alignItems: 'center', py: 2, textAlign: 'center' }}>
        <WorkspaceIllustration kind="phone" size={122} />
        <Typography variant="body2" color="text.secondary">Masukkan kode ini di WhatsApp</Typography>
        <Typography sx={{ fontSize: { xs: 25, sm: 28 }, fontWeight: 500, userSelect: 'all', letterSpacing: 2, color: 'primary.main' }}>
          {code.length === 8 ? code.slice(0, 4) + '-' + code.slice(4) : code}
        </Typography>
      </Stack>
    );
    if (busy) return <LinkState art="phone" title="Membuat kode…" busy />;
    return (
      <Stack component="form" onSubmit={e => { e.preventDefault(); pair(); }} spacing={1.5}
        sx={{ alignItems: 'center', width: '100%', py: 1 }}>
        <WorkspaceIllustration kind="phone" size={114} />
        <TextField fullWidth type="tel" label="Nomor WhatsApp" placeholder="+62 812 3456 7890" autoComplete="tel"
          value={phone} onChange={e => setPhone(e.target.value)} error={!!props.error}
          helperText={props.error || (expired && !editingPhone
            ? 'Kode kedaluwarsa. Periksa nomor Anda, lalu buat kode baru.'
            : 'Gunakan kode negara atau awali dengan 08 untuk nomor Indonesia.')}
          sx={{ '& .MuiFormHelperText-root': { mx: .5 } }} />
      </Stack>
    );
  }

  return (
    <Dialog open={open} onClose={onClose} aria-labelledby="wa-link-title" fullWidth maxWidth={false}
      transitionDuration={reduceMotion ? 0 : { enter: 190, exit: 140 }}
      slotProps={{ paper: { sx: {
        width: 'calc(100% - 24px)', maxWidth: '680px', m: 1.5, maxHeight: 'calc(100dvh - 24px)',
        borderRadius: { xs: '24px', sm: '28px' },
        '@media (prefers-reduced-motion: reduce)': { '& *': { transitionDuration: '0ms !important', animationDuration: '0ms !important' } },
      } } }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', px: { xs: 2, sm: 3 }, pt: { xs: 2, sm: 2.5 }, pb: 1.5 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <DialogTitle id="wa-link-title" sx={{ p: 0, border: 0, fontSize: { xs: 21, sm: 24 }, lineHeight: 1.35, '@media (max-width: 355px)': { fontSize: 19 } }}>
            {connected ? 'WhatsApp tertaut' : 'Tautkan WhatsApp'}
          </DialogTitle>
          <Typography noWrap variant="body2" color="text.secondary" sx={{ mt: .5 }}>{props.agentName}</Typography>
        </Box>
        <IconButton aria-label="Tutup jendela penautan" onClick={onClose} sx={{ mr: '-6px !important' }}><CloseIcon /></IconButton>
      </Stack>
      <DialogContent sx={{ p: 0, minHeight: 0, overscrollBehavior: 'contain' }}>
        {connected ? (
          <Box className="workspace-enter" sx={{ display: 'grid', placeItems: 'center', py: 4 }}>
            <LinkState art="done" title={props.name || 'Berhasil tersambung'} detail={props.number ? '+' + props.number.replace(/^\+/, '') : 'WhatsApp siap digunakan.'} />
          </Box>
        ) : (
          <>
            <Tabs aria-label="Metode penautan" value={method} variant="fullWidth" onChange={(_, next: LinkMethod) => changeMethod(next)}
              sx={{ px: { xs: 1, sm: 3 }, '& .MuiTab-root': { minWidth: 0, px: .5, fontSize: { xs: 13, sm: 14 }, minHeight: 46 } }}>
              <Tab id="wa-link-qr" value="qr" disabled={requesting && !scan} aria-controls="wa-panel-qr" icon={<QrCodeIcon fontSize="small" />} iconPosition="start" label="Pindai QR" />
              <Tab id="wa-link-pairing" value="pairing" disabled={requesting && scan} aria-controls="wa-panel-pairing" icon={<PhoneIcon fontSize="small" />} iconPosition="start" label="Kode pasangan" />
            </Tabs>
            <Box key={method} role="tabpanel" id={'wa-panel-' + method} aria-labelledby={'wa-link-' + method} className="workspace-enter"
              sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'minmax(0,1fr) minmax(238px, .88fr)' },
                gap: { xs: 2, sm: 3.5 }, px: { xs: 2, sm: 3.5 }, py: { xs: 2, sm: 3 }, alignItems: 'center' }}>
              <Box sx={{ gridRow: { xs: 1, sm: 'auto' }, gridColumn: { xs: 1, sm: 2 }, minWidth: 0, display: 'grid',
                justifyItems: 'center', alignItems: 'center', minHeight: { xs: 205, sm: 266 } }}>
                {renderCode()}
              </Box>
              <Box sx={{ gridColumn: 1, gridRow: { xs: 2, sm: 1 } }}>
                <Instructions scan={scan} />
              </Box>
            </Box>
            <FormControlLabel sx={{ alignItems: 'flex-start', mx: { xs: 2, sm: 3.5 }, mb: 2 }}
              control={<Checkbox checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} size="small" sx={{ p: 0, mr: 1.25 }} />}
              label={<Typography variant="caption" color={acknowledged ? 'text.secondary' : 'error'} sx={{ display: 'block', lineHeight: 1.5 }}>
                Saya paham WhatsApp saya berisiko diblokir dan WhatsApp Blast Source tidak bertanggung jawab atas hal itu.
              </Typography>} />
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: { xs: 1.5, sm: 3 }, py: 1.5,
        '@media (max-width: 355px)': { gap: .5, '& .MuiButton-root': { px: 1.5, minWidth: 0 } } }}>
        <Button onClick={onClose} variant={connected ? 'contained' : 'text'}>{connected ? 'Selesai' : 'Tutup'}</Button>
        {!connected && scan && <Button variant={expired || props.error ? 'contained' : 'outlined'} disabled={requesting || !acknowledged}
          onClick={onRefresh} startIcon={<RefreshIcon />}>Muat ulang QR</Button>}
        {!connected && activeCode && <Button variant="outlined" disabled={!acknowledged}
          onClick={() => setEditingPhone(true)}>Ganti nomor</Button>}
        {!connected && !scan && !activeCode && <Button variant="contained" onClick={pair}
          disabled={busy || !acknowledged || !phone.trim()}>Buat kode</Button>}
      </DialogActions>
    </Dialog>
  );
}
