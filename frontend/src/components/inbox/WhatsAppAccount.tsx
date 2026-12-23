// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Alert, Avatar, Box, Button, Divider, LinearProgress, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import PersonIcon from '@mui/icons-material/PersonOutlineRounded';
import CameraIcon from '@mui/icons-material/PhotoCameraOutlined';
import { useInboxCommand, useInboxInfo } from './useInboxTools';
import { groupPhoto } from './groupTools';
import { profilePictureURL } from './mediaDownload';
import InboxDialog from './InboxDialog';
import { swalToast } from '../../services/swal';

type Profile = { name: string; number: string; photo_token: string; privacy?: Record<string, string> };
const labels = { photo: 'Foto profil', about: 'Info', last: 'Terakhir dilihat', online: 'Online',
  read: 'Laporan dibaca', groups: 'Undangan grup', calls: 'Panggilan dari' };
const values: Record<string, string> = { all: 'Semua orang', contacts: 'Kontak saya', contact_blacklist: 'Kontak saya, kecuali…',
  contact_allowlist: 'Kontak tertentu', match_last_seen: 'Sama dengan terakhir dilihat', none: 'Tidak ada', known: 'Nomor dikenal' };

export default function WhatsAppAccount({ agentId, close }: { agentId: number; close: () => void }) {
  const query = useInboxInfo<Profile>(agentId, 'account-info', {});
  const update = useInboxCommand(agentId, 'account-info');
  const profile = query.data;
  const [name, setName] = useState<string>();
  const [photo, setPhoto] = useState('');
  const [encoding, setEncoding] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const busy = encoding || update.isPending;
  const newName = name?.trim();
  const changeName = newName !== undefined && newName !== profile?.name;
  const invalid = changeName && (!newName || [...newName].length > 25);
  const choose = async (file: File) => {
    setEncoding(true);
    try { setPhoto(await groupPhoto(file)); }
    catch { swalToast('Pilih gambar JPG, PNG, atau WebP hingga 8 MB.', 'warning'); }
    finally { setEncoding(false); }
  };
  const save = async () => {
    if (!profile?.number || busy || invalid) return;
    if (!confirm) { setConfirm(true); return; }
    const number = profile.number;
    try {
      if (changeName) {
        await update.mutateAsync({ action: 'name', number, name: newName });
        setName(undefined);
      }
      if (photo) await update.mutateAsync({ action: 'photo', number, photo });
      close();
      swalToast('Profil WhatsApp diperbarui');
    } catch { setConfirm(false); }
  };
  return <InboxDialog title="Profil WhatsApp" subtitle={profile?.number ? '+' + profile.number : 'Nomor aktif'} icon={<PersonIcon />} onClose={close} busy={busy}
    actions={<><Button disabled={busy} onClick={() => confirm ? setConfirm(false) : close()}>{confirm ? 'Kembali' : 'Tutup'}</Button>
      {!privacy && <Button variant="contained" disabled={busy || !profile?.number || invalid || (!photo && !changeName)}
        onClick={() => void save()}>{confirm ? 'Konfirmasi' : 'Simpan'}</Button>}</>}>
    {query.isLoading ? <LinearProgress /> : !profile || query.isError ?
      <Alert severity="warning" action={<Button onClick={() => void query.refetch()}>Coba lagi</Button>}>Profil belum tersedia.</Alert> :
      <Stack spacing={2}>
        {!confirm && <Tabs variant="fullWidth" value={privacy ? 1 : 0} onChange={(_, n) => setPrivacy(n === 1)}>
          <Tab label="Profil" /><Tab label="Privasi" />
        </Tabs>}
        {privacy ? <>
          <Typography color="text.secondary" variant="body2">Pengaturan dari WhatsApp. Ubah melalui HP utama.</Typography>
          {profile.privacy ? <Stack spacing={1.5} divider={<Divider />}>
            {Object.entries(labels).map(([key, label]) => {
              const raw = profile.privacy?.[key] || '';
              const value = key === 'read' && (raw === 'all' || raw === 'none') ? (raw === 'all' ? 'Aktif' : 'Nonaktif') : values[raw];
              return <Stack key={key} direction="row" sx={{ justifyContent: 'space-between', gap: 1.5 }}>
                <Typography variant="body2">{label}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'right' }}>{value || 'Tidak tersedia'}</Typography>
              </Stack>;
            })}
          </Stack> : <Alert severity="info">WhatsApp belum mengirim data privasi.</Alert>}
          <Button disabled={query.isFetching} onClick={() => void query.refetch()}>Muat ulang</Button>
        </> : <>
          <Box sx={{ textAlign: 'center', pt: 1 }}>
            <Avatar data-inbox-private="photos" alt="Foto profil" sx={{ width: 104, height: 104, mx: 'auto', mb: 1, bgcolor: 'action.selected', color: 'primary.main', fontSize: 38 }}
              src={photo ? 'data:image/jpeg;base64,' + photo : profilePictureURL(agentId, profile.number, profile.photo_token, query.dataUpdatedAt)}>
              {Array.from(profile.name?.trim() || '')[0]?.toLocaleUpperCase('id-ID') || <PersonIcon fontSize="large" />}
            </Avatar>
            {!confirm && <Button component="label" startIcon={<CameraIcon />} disabled={busy}>Ganti foto
              <input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
                const file = e.target.files?.[0]; e.target.value = ''; if (file) void choose(file);
              }} />
            </Button>}
          </Box>
          <TextField label="Nama WhatsApp" value={name ?? profile.name ?? ''} onChange={e => setName(e.target.value)}
            disabled={busy || confirm} error={invalid} helperText={invalid ? 'Gunakan 1–25 karakter.' : 'Nama yang terlihat di WhatsApp.'} />
          {confirm && <Alert severity="info">Terapkan perubahan ke akun WhatsApp +{profile.number}?</Alert>}
          {update.isError && <Alert severity="warning">Perubahan belum sepenuhnya dikonfirmasi. Periksa profil sebelum mencoba lagi.</Alert>}
        </>}
      </Stack>}
  </InboxDialog>;
}
