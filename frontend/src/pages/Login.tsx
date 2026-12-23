// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, CircularProgress, IconButton, InputAdornment, Link, Stack, TextField, Typography } from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import { useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../components/common/AuthLayout';
import { inboxLoginDestination } from '../components/inbox/inboxLink';
import api from '../services/api';
import { unlockInboxSound } from '../services/inboxSound';
import { readLocalLauncherUsername } from '../services/memberLauncher';

const loginForm = (theme: Theme) => ({
  '& label': { display: 'block', fontSize: 14, fontWeight: 500, mb: .75 },
  '& .MuiOutlinedInput-root': {
    borderRadius: '10px', fontSize: 16,
    '&:not(.Mui-error, .Mui-disabled, .Mui-focused) .MuiOutlinedInput-notchedOutline': {
      borderColor: alpha(theme.palette.text.primary, .55),
    },
    '&:hover:not(.Mui-error, .Mui-disabled, .Mui-focused) .MuiOutlinedInput-notchedOutline': { borderColor: 'text.primary' },
    '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderWidth: 2 },
    '&.Mui-error .MuiOutlinedInput-notchedOutline': { borderColor: 'error.main' },
    '&.Mui-error.Mui-focused': { boxShadow: `0 0 0 3px ${alpha(theme.palette.error.main, .12)}` },
    '& input::placeholder': { color: 'text.secondary', opacity: .8 },
  },
  '& .MuiFormHelperText-root': { mx: .25, mt: .5, fontSize: 13 },
  '& button[type="submit"]': {
    minHeight: 48, fontSize: 15,
    '&.Mui-disabled': { color: 'text.secondary' },
  },
});

function responseStatus(error: unknown) {
  if (typeof error === 'object' && error && 'response' in error) {
    return (error as { response?: { status?: number; headers?: Record<string, string> } }).response;
  }
  return undefined;
}

export default function Login() {
  const queryClient = useQueryClient();
  const location = useLocation();
  const localUsername = readLocalLauncherUsername(location.search, window.location.hostname);
  const [username, setUsername] = useState(localUsername);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [needVerify, setNeedVerify] = useState(false);
  const usernameInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const navigate = useNavigate();
  const disabled = loading || cooldown > 0;

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleLogin = async () => {
    if (submitting.current || cooldown > 0) return;
    const cleanUsername = username.trim();
    const nextErrors: Record<string, string> = {};
    if (!cleanUsername) nextErrors.username = 'Masukkan username Anda.';
    if (!password) nextErrors.password = 'Masukkan password Anda.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      (nextErrors.username ? usernameInput : passwordInput).current?.focus();
      return;
    }
    if (localStorage.getItem('chatloop_inbox_sound') !== 'off') void unlockInboxSound();
    submitting.current = true;
    setError('');
    setNeedVerify(false);
    setLoading(true);
    try {
      const res = await api.post('/login', { username: cleanUsername, password, turnstile: '' });
      await queryClient.cancelQueries();
      queryClient.clear();
      localStorage.removeItem('wai_agent');
      localStorage.removeItem('wai_tab');
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      navigate(inboxLoginDestination(location.search), { replace: true });
    } catch (failure) {
      const response = responseStatus(failure);
      if (response?.status === 429) {
        const retryAfter = Number(response.headers?.['retry-after'] || 60);
        setCooldown(Number.isFinite(retryAfter) ? Math.min(Math.max(retryAfter, 30), 300) : 60);
        setError('Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.');
      } else if (response?.status === 403) {
        setError('Email Anda belum diverifikasi. Periksa inbox atau folder spam untuk tautan aktivasi.');
        setNeedVerify(true);
      } else if (!response || (response.status ?? 0) >= 500) {
        setError('Server belum siap. Coba lagi sebentar lagi.');
      } else {
        setError('Login belum berhasil. Periksa kembali username dan password Anda.');
      }
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };
  const updateCapsLock = (event: KeyboardEvent) => setCapsLock(event.getModifierState('CapsLock'));

  return <AuthLayout login title="Masuk" subtitle={localUsername ? 'Username sudah diisi. Masukkan password akun Anda.' : 'Kelola percakapan pelanggan dari satu tempat.'}>
    <Box component="form" aria-label="Form masuk" sx={loginForm} noValidate onSubmit={event => { event.preventDefault(); void handleLogin(); }}>
      {error && <Alert severity={cooldown > 0 ? 'warning' : 'error'} sx={{ mb: 2 }}>{error}</Alert>}
      {needVerify && <Link component="button" type="button" onClick={() => navigate('/cek-email', { state: { email: username.trim() } })} sx={{ mb: 2, minHeight: 32, fontSize: 13 }}>Kirim ulang link verifikasi</Link>}
      <Stack spacing={2.5}>
        <Box>
          <Typography component="label" htmlFor="login-username">Username</Typography>
          <TextField id="login-username" name="username" inputRef={usernameInput} fullWidth required placeholder="Masukkan username" value={username} disabled={disabled} autoComplete="username"
            slotProps={{ htmlInput: { autoCapitalize: 'none', spellCheck: false } }}
            onChange={event => { setUsername(event.target.value); setErrors(previous => ({ ...previous, username: '' })); setError(''); setNeedVerify(false); }}
            error={!!errors.username} helperText={errors.username} />
        </Box>
        <Box>
          <Typography component="label" htmlFor="login-password">Password</Typography>
          <TextField id="login-password" name="password" inputRef={passwordInput} fullWidth required placeholder="Masukkan password" type={showPassword ? 'text' : 'password'} value={password} disabled={disabled} autoComplete="current-password"
            onChange={event => { setPassword(event.target.value); setErrors(previous => ({ ...previous, password: '' })); setError(''); }}
            onKeyDown={updateCapsLock} onKeyUp={updateCapsLock} onBlur={() => setCapsLock(false)} error={!!errors.password} helperText={errors.password}
            slotProps={{ input: { endAdornment: <InputAdornment position="end"><IconButton type="button" aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={showPassword} disabled={disabled} onMouseDown={event => event.preventDefault()} onClick={() => setShowPassword(!showPassword)} edge="end">{showPassword ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}</IconButton></InputAdornment> } }} />
          {capsLock && <Typography role="status" variant="caption" sx={{ display: 'block', mt: .75, color: 'warning.main' }}>Caps Lock sedang aktif.</Typography>}
        </Box>
        <Button fullWidth type="submit" variant="contained" size="large" disabled={disabled}
          startIcon={loading ? <CircularProgress size={18} color="inherit" aria-label="Sedang masuk" /> : undefined}>
          {loading ? 'Masuk…' : cooldown > 0 ? `Coba lagi dalam ${cooldown} detik` : 'Masuk'}
        </Button>
      </Stack>
      <Typography variant="caption" sx={{ display: 'block', mt: 2, textAlign: 'center', fontSize: 13, color: 'text.secondary' }}>
        {localUsername ? <Link href="http://127.0.0.1:13330/" underline="hover">Pengaturan / tutup ChatLoop</Link> : 'Gunakan akun yang sudah terdaftar'}
      </Typography>
    </Box>
  </AuthLayout>;
}
