// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Box, Button, Stack, Typography } from '@mui/material';
import DownloadIcon from '@mui/icons-material/DownloadOutlined';

export default function RecipientExampleDownloads({ customVariables = false, guide = false }: {
  customVariables?: boolean; guide?: boolean;
}) {
  const filename = customVariables ? 'contoh-penerima-variabel' : 'contoh-penerima';
  const base = `${import.meta.env.BASE_URL}assets/examples/${filename}`;
  return <Stack spacing={1}>
    {guide && <Typography variant="body2">Unduh contoh, ganti nomor dan datanya, lalu pilih file yang sudah Anda isi.</Typography>}
    <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
      <Button component="a" href={`${base}.csv`} download={`${filename}.csv`} size="small" startIcon={<DownloadIcon />}>Contoh CSV</Button>
      <Button component="a" href={`${base}.xlsx`} download={`${filename}.xlsx`} size="small" startIcon={<DownloadIcon />}>Contoh Excel</Button>
    </Stack>
    {guide && customVariables && <Box sx={{ p: 1.5, borderRadius: 1, bgcolor: 'action.hover' }}>
      <Typography variant="body2">Kolom Nomor dan Nama berisi penerima. Kolom lainnya menjadi variabel pesan: Paket → {'{paket}'}, Tagihan → {'{tagihan}'}, Tanggal berangkat → {'{tanggal_berangkat}'}.</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Contoh pesan: Halo {'{nama}'}, paket Anda {'{paket}'}. Tagihan {'{tagihan}'}, berangkat {'{tanggal_berangkat}'}.</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Boleh mengganti atau menambah kolom sesuai kebutuhan. Nilainya diisi pada baris masing-masing penerima.</Typography>
    </Box>}
  </Stack>;
}
