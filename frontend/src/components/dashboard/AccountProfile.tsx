// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import {
  Alert, Box, Button, ButtonBase, Collapse, Divider, IconButton, Popover, Stack,
  TextField, Typography, useMediaQuery,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/CloseRounded';
import EditIcon from '@mui/icons-material/EditOutlined';
import ExpandIcon from '@mui/icons-material/ExpandMoreRounded';
import KeyIcon from '@mui/icons-material/KeyOutlined';
import LogoutIcon from '@mui/icons-material/LogoutRounded';
import MailIcon from '@mui/icons-material/MailOutlineRounded';
import PhoneIcon from '@mui/icons-material/PhoneIphoneRounded';
import PersonIcon from '@mui/icons-material/PersonOutlineRounded';
import AccountAvatar from '../common/AccountAvatar';
import AccountDialog from '../common/AccountDialog';
import AccountPasswordField from '../common/AccountPasswordField';
import { newPasswordIssue } from '../../services/accountFields';
import api from '../../services/api';
import { swalToast } from '../../services/swal';

export type AccountUser = {
  id?: number; name?: string; username?: string; email?: string; phone?: string;
  role?: string; is_super_admin?: boolean;
};
export type ProfileView = 'profile' | 'password';

function identity(user: AccountUser) {
  const role = user.is_super_admin ? 'Super Admin' : user.role === 'cs' ? 'Customer Service'
    : user.role === 'owner' ? 'Owner' : user.role === 'admin' ? 'Admin' : user.role;
  const username = user.username && '@' + user.username;
  const phone = user.phone ? '+' + user.phone.replace(/^\+/, '') : '';
  return { name: user.name || user.username || 'Pengguna', role, phone, username };
}

interface MenuProps {
  user: AccountUser;
  anchor: HTMLElement | null;
  onClose: () => void;
  onEdit: (view: ProfileView) => void;
  onLogout: () => void;
}

export function AccountMenu({ user, anchor, onClose, onEdit, onLogout }: MenuProps) {
  const { name, username, role, phone } = identity(user);
  const identifier = user.email || username || 'Akun ChatLoop';
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  return <Popover open={!!anchor} anchorEl={anchor} onClose={onClose} marginThreshold={12}
    anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
    transitionDuration={reduced ? 0 : { enter: 210, exit: 150 }}
    slotProps={{ paper: { role: 'dialog', id: 'chatloop-account-menu', 'aria-label': 'Akun ChatLoop', sx: {
      mt: .75, width: 398, maxWidth: 'calc(100vw - 24px)', maxHeight: 'calc(100dvh - 32px)',
      backgroundColor: 'var(--color-surface-muted)', borderRadius: '28px', border: 0, p: 1,
    } } }}>
    <Stack sx={{ alignItems: 'center', textAlign: 'center', minWidth: 0 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr) 44px', width: '100%', alignItems: 'center' }}>
        <Typography variant="body2" title={identifier} sx={{ gridColumn: 2, fontWeight: 500, overflowWrap: 'anywhere', py: .5 }}>{identifier}</Typography>
        <IconButton type="button" aria-label="Tutup menu akun" onClick={onClose} sx={{ justifySelf: 'end' }}><CloseIcon fontSize="small" /></IconButton>
      </Box>
      <Box sx={{ position: 'relative', mt: 1.25, mb: 1.5 }}>
        <AccountAvatar name={name} />
        <IconButton aria-label="Edit profil" onClick={() => onEdit('profile')} sx={{
          position: 'absolute', right: -3, bottom: -2, width: 34, height: 34, minWidth: 34, minHeight: 34,
          bgcolor: 'background.paper', color: 'text.secondary', boxShadow: 1, '&:hover': { bgcolor: 'var(--workspace-hover)' },
        }}><EditIcon sx={{ fontSize: 18 }} /></IconButton>
      </Box>
      <Typography sx={{ fontSize: 24, lineHeight: 1.3, px: 1.5, maxWidth: '100%', overflowWrap: 'anywhere' }}>Halo, {name}!</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: .5, px: 1, overflowWrap: 'anywhere' }}>
        {[role, phone].filter(Boolean).join(' · ')}
      </Typography>
      <Button variant="outlined" onClick={() => onEdit('profile')} sx={{ mt: 2, mb: 2.5, px: 3, minHeight: 42 }}>
        Kelola profil
      </Button>
    </Stack>
    <Stack direction="row" sx={{
      gap: '2px', overflow: 'hidden', borderRadius: '24px',
      '& .MuiButtonBase-root': {
        py: 1.25, px: 1, gap: 1, flex: 1, fontSize: 14, fontWeight: 500, minHeight: 54, bgcolor: 'background.paper',
        '&:hover': { bgcolor: 'action.selected' }, '&.Mui-focusVisible': { outlineOffset: '-4px' },
      },
      '& .MuiSvgIcon-root': { color: 'text.secondary', fontSize: 21 },
    }}>
      <ButtonBase onClick={() => onEdit('password')}><KeyIcon />Ganti password</ButtonBase>
      <ButtonBase onClick={onLogout}><LogoutIcon />Keluar</ButtonBase>
    </Stack>
  </Popover>;
}

interface ProfileProps {
  user: AccountUser;
  view: ProfileView;
  onDismiss: () => void;
}

export function ProfileDialog({ user, view, onDismiss }: ProfileProps) {
  const { name, username, role, phone } = identity(user);
  const [savedName, setSavedName] = useState(user.name || '');
  const [draft, setDraft] = useState(savedName);
  const [passwordOpen, setPasswordOpen] = useState(view === 'password');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const section = useRef<HTMLDivElement>(null);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const nameChanged = draft.trim() !== savedName;
  const changePassword = passwordOpen && !!(oldPassword || newPassword);
  const invalidName = !draft.trim() && (nameChanged || !changePassword);
  const passwordIssue = newPasswordIssue(newPassword);
  const resetError = () => setError('');

  const submit = async () => {
    setSubmitted(true);
    if (invalidName || (changePassword && (!oldPassword || passwordIssue))) return false;
    setBusy(true);
    resetError();
    let nameSaved = false;
    try {
      if (nameChanged) {
        const { data } = await api.put('/profile', { name: draft.trim() });
        const previous = JSON.parse(localStorage.getItem('user') || '{}');
        localStorage.setItem('user', JSON.stringify({ ...previous, ...data.user }));
        setSavedName(data.user.name);
        nameSaved = true;
      }
      if (changePassword) await api.put('/change-password', { old_password: oldPassword, new_password: newPassword });
      swalToast(changePassword && !nameChanged ? 'Password berhasil diganti.' : 'Profil disimpan.');
      return true;
    } catch (cause) {
      const detail = isAxiosError<{ error?: string }>(cause) && cause.response?.data?.error;
      setError((nameSaved ? 'Nama sudah disimpan. ' : '') + (detail || 'Perubahan belum tersimpan. Coba lagi.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return <AccountDialog title="Profil saya" icon={<PersonIcon />} width={694} busy={busy} disabled={!nameChanged && !changePassword}
    submitLabel={changePassword && !nameChanged ? 'Simpan password' : 'Simpan'} onSubmit={submit} onDismiss={onDismiss}>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(150px, 1fr) minmax(0, 2fr)' }, gap: { xs: 2.5, sm: 3 } }}>
      <Stack direction={{ xs: 'row', sm: 'column' }} sx={{
        alignItems: 'center', justifyContent: { sm: 'center' }, gap: 1.5, px: 2, py: { xs: 2, sm: 3 },
        bgcolor: 'var(--color-surface-muted)', borderRadius: '20px', textAlign: { sm: 'center' }, minWidth: 0,
      }}>
        <AccountAvatar compact name={draft.trim() || name} />
        <Box sx={{ minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' }}>
          <Typography sx={{ fontSize: 19, lineHeight: 1.35 }}>{draft.trim() || name}</Typography>
          {username && <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{username}</Typography>}
          {role && <Typography variant="body2" color="text.secondary">{role}</Typography>}
        </Box>
      </Stack>
      <Stack spacing={2} sx={{ minWidth: 0, pt: .5 }}>
        <TextField label="Nama" fullWidth autoComplete="name" autoFocus={!passwordOpen} disabled={busy}
          value={draft} onChange={e => { setDraft(e.target.value); resetError(); }}
          error={submitted && invalidName} helperText={submitted && invalidName ? 'Isi nama Anda.' : undefined} />
        <Stack spacing={1.5} sx={{ px: .5 }}>
          {([[MailIcon, 'Email', user.email], [PhoneIcon, 'Nomor WhatsApp', phone]] as const).map(([Icon, label, value]) =>
            <Stack key={label} direction="row" spacing={1.75} sx={{ alignItems: 'center' }}>
              <Icon sx={{ color: 'text.secondary', fontSize: 21 }} />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="caption">{label}</Typography>
                <Typography sx={{ overflowWrap: 'anywhere' }}>{value || 'Belum terdaftar'}</Typography>
              </Box>
            </Stack>)}
        </Stack>
        <Divider />
        <Box ref={section}>
          <ButtonBase aria-expanded={passwordOpen} aria-controls="profile-password" disabled={busy}
            onClick={() => {
              setPasswordOpen(!passwordOpen);
              setOldPassword(''); setNewPassword(''); setSubmitted(false); resetError();
            }}
            sx={{ width: '100%', alignItems: 'center', gap: 1.75, py: 1, px: .5, minHeight: 44, borderRadius: '12px', '&:hover': { bgcolor: 'action.hover' } }}>
            <KeyIcon sx={{ color: 'text.secondary', fontSize: 21 }} />
            <Typography sx={{ flex: 1, textAlign: 'left', fontWeight: 500 }}>Ganti password</Typography>
            <ExpandIcon sx={{ transform: passwordOpen ? 'rotate(180deg)' : 'none', transition: reduced ? 'none' : 'transform 180ms' }} />
          </ButtonBase>
          <Collapse in={passwordOpen} timeout={reduced ? 0 : 200} unmountOnExit
            onEntered={() => section.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })}>
            <Stack id="profile-password" spacing={2} sx={{ pt: 1.75, pb: .5 }}>
              <AccountPasswordField label="Password lama" current value={oldPassword} disabled={busy} autoFocus
                onChange={value => { setOldPassword(value); resetError(); }}
                error={submitted && changePassword && !oldPassword ? 'Isi password lama Anda.' : ''} />
              <AccountPasswordField label="Password baru" value={newPassword} disabled={busy} hint="Minimal 8 karakter."
                onChange={value => { setNewPassword(value); resetError(); }} error={submitted && changePassword ? passwordIssue : ''} />
            </Stack>
          </Collapse>
        </Box>
        {error && <Alert tabIndex={-1} severity="error">{error}</Alert>}
      </Stack>
    </Box>
  </AccountDialog>;
}
