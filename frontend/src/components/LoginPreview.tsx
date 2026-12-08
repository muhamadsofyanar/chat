// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';
import { Box, Chip, Paper, Stack, Tab, Tabs, Typography } from '@mui/material';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import SmartToyOutlinedIcon from '@mui/icons-material/SmartToyOutlined';
import SyncOutlinedIcon from '@mui/icons-material/SyncOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlineOutlined';

const previews = [
  { label: 'Blasting', icon: <CampaignOutlinedIcon />, description: 'Pilih penerima, siapkan pesan, lalu jadwalkan kampanye WhatsApp.' },
  { label: 'Chatbot Agentic AI', icon: <SmartToyOutlinedIcon />, description: 'AI mencari informasi dari pengetahuan bisnis dan tool yang tersedia sebelum menyusun jawaban.' },
  { label: 'Rotator CS', icon: <SyncOutlinedIcon />, description: 'Atur rotasi dan nomor CS cadangan untuk melanjutkan antrean blast saat pengirim terhenti.' },
];

export default function LoginPreview() {
  const [active, setActive] = useState(0);
  return <Box component="section" aria-label="Kenali ChatLoop" sx={{ minWidth: 0 }}>
    <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'primary.dark', mb: 1.5 }}>ChatLoop.id</Typography>
    <Typography component="h2" sx={{ fontSize: { md: 30, lg: 34 }, lineHeight: 1.25, fontWeight: 700, letterSpacing: '-.025em', color: 'text.primary', maxWidth: 350 }}>
      Blast lebih teratur.<br />Chatbot lebih tanggap.
    </Typography>
    <Typography sx={{ mt: 2, mb: 3, maxWidth: 370, color: 'text.secondary', fontSize: 14, lineHeight: 1.7 }}>Jadwalkan pesan, jawab pelanggan dengan Agentic AI, dan kelola nomor CS dari satu tempat.</Typography>
    <Paper variant="outlined" sx={{ borderRadius: '8px', overflow: 'hidden', boxShadow: '0 2px 8px rgba(17,24,20,.04)' }}>
      <Tabs value={active} onChange={(_, value: number) => setActive(value)} aria-label="Pratinjau fitur ChatLoop" variant="fullWidth" sx={{
        bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider', minHeight: 84,
        '& .MuiTab-root': { minWidth: 0, px: 1, minHeight: 84, fontSize: 12, lineHeight: 1.35, fontWeight: 600, textTransform: 'none', gap: .5, color: 'text.secondary', '&:hover': { bgcolor: 'action.hover' } },
        '& .MuiTab-root.Mui-selected': { bgcolor: 'action.selected', color: 'primary.dark' },
        '& .MuiTabs-indicator': { bgcolor: 'primary.dark' },
      }}>
        {previews.map((item, index) => <Tab key={item.label} id={`login-preview-tab-${index}`} aria-controls={`login-preview-panel-${index}`} aria-label={item.label} label={index === 1 ? <span>Chatbot<br />Agentic AI</span> : item.label} icon={item.icon} />)}
      </Tabs>
      {previews.map((item, index) => <Box key={item.label} id={`login-preview-panel-${index}`} role="tabpanel" aria-labelledby={`login-preview-tab-${index}`} hidden={active !== index} sx={{ p: 2.5, minHeight: 256 }}>
        {active === index && <>
          <Typography sx={{ fontSize: 11, color: 'text.secondary', mb: 2 }}>PRATINJAU · DATA CONTOH</Typography>
          {index === 0 && <Stack spacing={1.5}>
            <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
              <Typography sx={{ fontWeight: 600, fontSize: 14 }}>Promo akhir pekan</Typography>
              <Chip size="small" label="Terjadwal" sx={{ color: 'primary.dark', bgcolor: 'action.selected', fontSize: 11 }} />
            </Stack>
            <Box sx={{ p: 1.5, bgcolor: 'background.default', border: '1px solid', borderColor: 'divider', borderRadius: '6px' }}>
              <Typography variant="body2">Halo, kak! Ada penawaran spesial untuk pelanggan minggu ini.</Typography>
            </Box>
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, color: 'text.secondary' }}>
              <Typography variant="caption">120 penerima terpilih</Typography>
              <Stack direction="row" spacing={.5} sx={{ alignItems: 'center' }}><ScheduleOutlinedIcon sx={{ fontSize: 15 }} /><Typography variant="caption">Besok, 09.00</Typography></Stack>
            </Stack>
          </Stack>}
          {index === 1 && <Stack spacing={1.25}>
            <Box sx={{ p: 1.25, maxWidth: '88%', bgcolor: 'background.default', border: '1px solid', borderColor: 'divider', borderRadius: '6px' }}><Typography variant="body2">Ada pilihan paket apa saja?</Typography></Box>
            <Stack direction="row" spacing={.75} sx={{ alignItems: 'center', color: 'primary.dark' }}><CheckCircleOutlineIcon sx={{ fontSize: 15 }} /><Typography variant="caption">Pengetahuan diperiksa</Typography></Stack>
            <Box sx={{ p: 1.25, width: '92%', alignSelf: 'flex-end', bgcolor: 'action.selected', border: '1px solid', borderColor: 'divider', borderRadius: '6px' }}>
              <Typography variant="body2">Ada dua pilihan, kak:</Typography>
              <Box component="ul" sx={{ pl: 2, my: .75, fontSize: 14, lineHeight: 1.6 }}><li>Paket Dasar: Rp190.000</li><li>Paket Lengkap: Rp200.000</li></Box>
            </Box>
          </Stack>}
          {index === 2 && <Stack spacing={1.25}>
            <Typography sx={{ fontWeight: 600, fontSize: 14 }}>Nomor utama & cadangan</Typography>
            {[{ name: 'CS Utama', status: 'Pengirim utama' }, { name: 'CS Kedua', status: 'Nomor cadangan' }].map(agent => <Stack key={agent.name} direction="row" sx={{ alignItems: 'center', gap: 1.25, p: 1.5, bgcolor: 'background.default', border: '1px solid', borderColor: 'divider', borderRadius: '6px' }}>
              <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main', flexShrink: 0 }} />
              <Typography variant="body2" sx={{ flex: 1, fontWeight: 600 }}>{agent.name}</Typography>
              <Typography variant="caption" color="text.secondary">{agent.status}</Typography>
            </Stack>)}
            <Typography variant="caption" sx={{ color: 'primary.dark' }}>Antrean mengikuti pengaturan rotasi.</Typography>
          </Stack>}
        </>}
      </Box>)}
    </Paper>
    <Typography aria-live="polite" variant="body2" sx={{ color: 'text.secondary', mt: 2, minHeight: 64, lineHeight: 1.6 }}>{previews[active].description}</Typography>
  </Box>;
}
