// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNewRounded';
import MyLocationIcon from '@mui/icons-material/MyLocation';

function coordinate(input: string, max: number) {
  const value = input.trim().replace(',', '.');
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value) || Math.abs(Number(value)) > max) return null;
  return Number(value);
}

export function useLocationFields(busy: boolean) {
  const [error, setError] = useState('');
  const [place, setPlace] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [finding, setFinding] = useState(false);
  const latitude = coordinate(lat, 90);
  const longitude = coordinate(lng, 180);
  const locate = () => {
    setError('');
    if (!navigator.geolocation) { setError('Browser tidak mendukung lokasi. Isi koordinat secara manual.'); return; }
    setFinding(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLat(coords.latitude.toFixed(7)); setLng(coords.longitude.toFixed(7)); setFinding(false);
    }, () => { setError('Lokasi tidak tersedia. Isi koordinat atau izinkan akses lokasi.'); setFinding(false); }, { timeout: 12000, enableHighAccuracy: true });
  };
  const location = latitude !== null && longitude !== null ? { name: place.trim(), latitude, longitude } : undefined;
  const fields = <>
    <Button startIcon={<MyLocationIcon />} onClick={locate} disabled={busy || finding}
      sx={{ bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)', minHeight: 46, borderRadius: '24px' }}>
      {finding ? 'Mencari lokasi…' : 'Gunakan lokasi saya'}
    </Button>
    <Typography sx={{ fontWeight: 500, fontSize: 14 }}>Koordinat lokasi</Typography>
    <Stack direction="row" spacing={1.5}>
      <TextField fullWidth size="small" label="Lintang" value={lat} placeholder="-6.2000" disabled={busy || finding} error={!!lat && latitude === null}
        helperText="−90 hingga 90" onChange={e => setLat(e.target.value)} />
      <TextField fullWidth size="small" label="Bujur" value={lng} placeholder="106.8167" disabled={busy || finding} error={!!lng && longitude === null}
        helperText="−180 hingga 180" onChange={e => setLng(e.target.value)} />
    </Stack>
    <TextField size="small" label="Nama tempat (opsional)" value={place} disabled={busy} onChange={e => setPlace(e.target.value)} slotProps={{ htmlInput: { maxLength: 120 } }} />
    {location && <Button component="a" sx={{ alignSelf: 'flex-start', px: 1 }} endIcon={<OpenInNewIcon />}
      target="_blank" rel="noreferrer" href={'https://maps.google.com/?q=' + latitude + ',' + longitude}>Periksa di peta</Button>}
    {error && <Alert severity="warning">{error}</Alert>}
  </>;
  return { fields, location, finding };
}
