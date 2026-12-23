// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useState } from 'react';
import { Alert, Button, FormControlLabel, Radio, RadioGroup, Typography } from '@mui/material';
import NotificationsNoneRounded from '@mui/icons-material/NotificationsNoneRounded';
import { desktopMode, desktopPermission, saveDesktopMode, testDesktopNotification, type DesktopMode } from '../../services/inboxDesktop';
import InboxDialog from './InboxDialog';

export default function DesktopNotifications({ scope, name, close }: { scope: string; name: string; close: () => void }) {
  const [permission, setPermission] = useState(desktopPermission);
  const [mode, setMode] = useState<DesktopMode>(() => desktopMode(scope));
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState('');
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    const refresh = () => setPermission(desktopPermission());
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const unavailable = permission === 'unsupported' || permission === 'denied';
  async function apply(test = false) {
    setBusy(true);
    setWarning('');
    setFeedback('');
    try {
      if ((test || mode !== 'off') && desktopPermission() === 'default') {
        const status = await Notification.requestPermission();
        setPermission(status);
        if (status !== 'granted' && test) {
          setWarning('Notifikasi desktop belum diizinkan.');
          return;
        }
      }
      if (test) {
        const status = await testDesktopNotification();
        if (status === 'failed') setWarning('Browser belum bisa menampilkan notifikasi. Periksa izin situs dan sistem.');
        else setFeedback(status === 'shown' ? 'Browser menerima permintaan uji.' : 'Browser belum mengonfirmasi tampilan notifikasi.');
        return;
      }
      saveDesktopMode(scope, mode);
      close();
    } catch {
      setWarning('Pengaturan belum tersimpan. Periksa izin browser.');
    } finally { setBusy(false); }
  }
  return <InboxDialog title="Notifikasi desktop" subtitle={name} icon={<NotificationsNoneRounded />}
    onClose={close} busy={busy} actions={<>
      <Button disabled={busy} onClick={close}>Batal</Button>
      <Button disabled={busy} variant="contained" onClick={() => void apply()}>Simpan</Button>
    </>}>
    <Typography variant="body2" color="text.secondary">
      Biarkan tab ChatLoop terbuka. Isi pesan disembunyikan.
    </Typography>
    <RadioGroup aria-label="Pesan yang diberi notifikasi" sx={{ my: 1 }} value={mode}
      onChange={event => { setMode(event.target.value as DesktopMode); setWarning(''); setFeedback(''); }}>
      <FormControlLabel disabled={busy} value="off" control={<Radio />} label="Nonaktif" />
      <FormControlLabel disabled={busy} value="direct" control={<Radio />} label="Chat pribadi" />
      <FormControlLabel disabled={busy} value="all" control={<Radio />} label="Chat pribadi dan grup" />
    </RadioGroup>
    {!unavailable && <Button size="small" variant="outlined" disabled={busy} sx={{ mb: 1.5, borderRadius: 6, px: 2 }}
      onClick={() => void apply(true)}>Uji notifikasi</Button>}
    {unavailable ? <Alert severity="info">{permission === 'denied'
      ? 'Desktop diblokir. Izinkan notifikasi di setelan situs.'
      : 'Untuk notifikasi desktop, gunakan HTTPS atau localhost.'} Pemberitahuan di ChatLoop tetap bisa diaktifkan.</Alert>
      : warning ? <Alert severity="warning">{warning}</Alert> :
        feedback ? <Alert role="status" severity="info">{feedback} Jika belum muncul, periksa izin browser di pengaturan notifikasi perangkat dan mode Fokus.</Alert> :
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>Pesan baru ditandai di tab. Chat yang sedang dibaca tidak memunculkan banner.</Typography>}
  </InboxDialog>;
}
