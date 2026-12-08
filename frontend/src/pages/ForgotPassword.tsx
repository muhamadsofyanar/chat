// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';
import { Box, TextField, Button, Typography, Alert, Link } from '@mui/material';
import api from '../services/api';
import AuthLayout from '../components/common/AuthLayout';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!email.trim()) { setError('Email wajib diisi'); return; }
    setError('');
    setLoading(true);
    try {
      await api.post('/forgot-password', { email: email.trim() });
      setSent(true);
    } catch { setError('Gagal mengirim, coba lagi nanti.'); }
    setLoading(false);
  };

  return (
    <AuthLayout title={sent ? 'Periksa email Anda' : 'Lupa password?'} subtitle={sent ? 'Tautan pemulihan dikirim jika email Anda terdaftar.' : 'Masukkan email akun untuk menerima tautan reset password.'}>
          {sent ? (
            <Box sx={{ textAlign: 'center' }}>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Kalau email terdaftar, kami sudah kirim tautan reset password.
              </Typography>
              <Button variant="outlined" href="/login">Kembali ke Login</Button>
            </Box>
          ) : (
            <>
              {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
              <TextField fullWidth label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)}
                disabled={loading} sx={{ mb: 2 }}
                onKeyDown={e => e.key === 'Enter' && handleSubmit()} />
              <Button fullWidth variant="contained" onClick={handleSubmit} disabled={loading} sx={{ py: 1.5 }}>
                {loading ? 'Mengirim…' : 'Kirim Tautan Reset'}
              </Button>
              <Typography variant="body2" sx={{ mt: 2, textAlign: 'center' }}>
                <Link href="/login" underline="hover">Kembali ke Login</Link>
              </Typography>
            </>
          )}
    </AuthLayout>
  );
}
