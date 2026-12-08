// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useInboxPalette } from './palette';
import { Box, Stack, Typography } from '@mui/material';
import CallIcon from '@mui/icons-material/Call';
import VideocamIcon from '@mui/icons-material/Videocam';
import CallReceivedIcon from '@mui/icons-material/CallReceived';
import CallMadeIcon from '@mui/icons-material/CallMade';
import type { ChatMsg } from '../../types';

const statuses: Record<string, string> = {
  missed: 'Tidak terjawab', connected: 'Terhubung', rejected: 'Ditolak',
  cancelled: 'Dibatalkan', failed: 'Gagal tersambung',
  accepted_elsewhere: 'Dijawab di perangkat lain', ongoing: 'Sedang berlangsung',
  received: 'Panggilan diterima WhatsApp', ended: 'Berakhir', silenced: 'Dibisukan', unknown: 'Status tidak tersedia',
};

export default function CallMessage({ message, time }: { message: ChatMsg; time: string }) {
  const call = message.call;
  const incoming = call?.incoming ?? !message.from_human;
  const missed = call?.status === 'missed';
  const title = `Panggilan ${call?.kind === 'video' ? 'video' : call?.kind === 'voice' ? 'suara' : 'WhatsApp'}${missed ? ' tak terjawab' : ''}`;
  const seconds = call?.duration_seconds;
  const duration = call?.status === 'connected' && seconds !== undefined && Number.isFinite(seconds) && seconds >= 0
    ? (seconds >= 60 ? `${Math.floor(seconds / 60)} mnt${seconds % 60 ? ` ${Math.floor(seconds % 60)} dtk` : ''}` : `${Math.floor(seconds)} dtk`)
    : undefined;
  const WA = useInboxPalette();
  const color = missed || call?.status === 'failed' ? '#d94151' : 'text.secondary';
  const Icon = call?.kind === 'video' ? VideocamIcon : CallIcon;
  const Direction = incoming ? CallReceivedIcon : CallMadeIcon;
  return <Box role="group" aria-label={title} sx={{ alignSelf: incoming ? 'flex-start' : 'flex-end', width: 272, maxWidth: '94%', p: 1.5, borderRadius: '8px', bgcolor: incoming ? WA.bubbleIn : WA.bubbleOut, border: '1px solid', borderColor: incoming ? WA.bubbleBorderIn : WA.bubbleBorderOut, boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)' }}>
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
      <Box sx={{ display: 'grid', placeItems: 'center', flexShrink: 0, width: 40, height: 40, bgcolor: 'rgba(0, 0, 0, 0.05)', borderRadius: '50%', color }}><Icon sx={{ fontSize: 22 }} /></Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 500, lineHeight: 1.35, color: 'text.primary' }}>{title}</Typography>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color, mt: 0.5 }}>
          <Direction sx={{ fontSize: 14, flexShrink: 0 }} />
          <Typography sx={{ fontSize: 12 }}>{incoming ? 'Masuk' : 'Keluar'}</Typography>
        </Stack>
        {!missed && <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.25 }}>{duration || statuses[call?.status || 'unknown'] || statuses.unknown}</Typography>}
      </Box>
    </Stack>
    <Typography component="div" sx={{ fontSize: 11, lineHeight: 1, whiteSpace: 'nowrap', textAlign: 'right', color: 'text.secondary', mt: 0.75 }}>{time}</Typography>
  </Box>;
}
