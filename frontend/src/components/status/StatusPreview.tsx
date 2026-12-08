// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Box, Stack, Typography } from '@mui/material';
import AutoStoriesOutlinedIcon from '@mui/icons-material/AutoStoriesOutlined';
import WhatsAppText from '../inbox/WhatsAppText';
import type { StatusContentKind } from './statusForm';

type Props = { text: string; url: string | null; kind: StatusContentKind; onDuration: (duration: number) => void; onMediaError: () => void };
export default function StatusPreview({ text, url, kind, onDuration, onMediaError }: Props) {
  return <Box component="section" aria-label="Pratinjau status" sx={{ minWidth: 0 }}>
    <Typography component="h3" sx={{ fontWeight: 600, fontSize: 14, mb: 1.5 }}>Pratinjau status</Typography>
    <Box sx={{ borderRadius: '8px', overflow: 'hidden', bgcolor: '#0B141A', color: '#fff', border: '1px solid #233239', maxWidth: 340, mx: 'auto' }}>
      <Stack direction="row" spacing={1} sx={{ p: 1.5, alignItems: 'center' }}><AutoStoriesOutlinedIcon sx={{ fontSize: 22, color: '#a6d9c4' }} /><Box><Typography sx={{ fontSize: 13, fontWeight: 600 }}>Status Anda</Typography><Typography sx={{ fontSize: 11, color: '#aebbbf' }}>Pratinjau sebelum diposting</Typography></Box></Stack>
      <Box sx={{ mx: 1.5, height: 2, mb: 1.5, bgcolor: '#aebbbf', borderRadius: 1 }} />
      {url && kind !== 'text' ? <>
        {kind === 'video' ? <Box key={url} component="video" src={url} controls preload="metadata" playsInline aria-label="Pratinjau video status"
          onLoadedMetadata={e => onDuration(e.currentTarget.duration)} onError={onMediaError}
          sx={{ width: '100%', height: 290, display: 'block', objectFit: 'contain', bgcolor: '#080d10' }} />
          : <Box component="img" src={url} alt="Pratinjau foto status" onError={onMediaError} sx={{ width: '100%', height: 290, display: 'block', objectFit: 'contain', bgcolor: '#080d10' }} />}
        {text && <Box sx={{ p: 1.5, maxHeight: 140, overflowY: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 13, '& a': { color: '#9ddeff' } }}><WhatsAppText text={text} /></Box>}
      </> : <Box sx={{ minHeight: 320, maxHeight: 460, overflowY: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3, bgcolor: '#128C7E', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textAlign: 'center', fontSize: text ? 17 : 14, '& a': { color: '#fff' } }}>
        {text ? <WhatsAppText text={text} /> : <Typography sx={{ color: 'rgba(255,255,255,.8)', fontSize: 14 }}>{kind === 'text' ? 'Tulis teks atau tambahkan tautan untuk melihat pratinjau.' : `Pilih ${kind === 'image' ? 'foto' : 'video'} untuk melihat pratinjau.`}</Typography>}
      </Box>}
    </Box>
    <Typography variant="caption" sx={{ mt: 1.5, display: 'block', color: 'text.secondary', lineHeight: 1.6 }}>Tampilan akhir dan kartu tautan mengikuti WhatsApp.</Typography>
  </Box>;
}
