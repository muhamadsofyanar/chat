// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useState } from 'react';
import { useInboxOnline } from './useInboxOnline';
import { Box, Button, LinearProgress, Stack, Typography, alpha } from '@mui/material';
import { useIsFetching } from '@tanstack/react-query';
import SyncRounded from '@mui/icons-material/SyncRounded';
import type { HistorySyncStatus } from '../../types';
import { useInboxPalette } from './palette';

function Progress({ label, value }: { label: string; value?: number }) {
  const WA = useInboxPalette();
  return <LinearProgress aria-label={label} variant={value === undefined ? 'indeterminate' : 'determinate'}
    value={value} sx={{ height: 3, color: WA.green, bgcolor: alpha(WA.green, .15), borderRadius: 2,
      '& .MuiLinearProgress-bar': { bgcolor: WA.green, borderRadius: 2 },
      '@media (prefers-reduced-motion: reduce)': {
        '& .MuiLinearProgress-bar': { animation: 'none', transition: 'none', ...(value === undefined && { display: 'none' }) },
      },
    }} />;
}

function elapsed(start?: string) {
  const at = Date.parse(start || '');
  const seconds = Number.isFinite(at) ? Math.max(0, Math.floor((Date.now() - at) / 1000)) : 0;
  return seconds < 60 ? seconds + ' dtk' : Math.floor(seconds / 60) + ' mnt ' + seconds % 60 + ' dtk';
}

function ElapsedTime({ start }: { start: string }) {
  const [label, setLabel] = useState(() => elapsed(start));
  useEffect(() => {
    const timer = window.setInterval(() => setLabel(elapsed(start)), 1000);
    return () => window.clearInterval(timer);
  }, [start]);
  return <span>{label}</span>;
}

export function SyncProgress({ status, open, name }: { status: HistorySyncStatus; open?: () => void; name?: string }) {
  const WA = useInboxPalette();
  const connected = useInboxOnline();
  const percent = status.progress > 0 && status.progress <= 100 ? status.progress : undefined;
  const saved = Math.max(0, status.imported || 0);
  const skipped = Math.max(0, status.skipped || 0);
  const summary = saved || skipped ? [saved.toLocaleString('id-ID') + ' ditambahkan',
    skipped ? skipped.toLocaleString('id-ID') + ' dilewati' : ''].filter(Boolean).join(' · ') : '';
  const heading = !connected ? 'Menunggu internet…' : percent === 100 ? 'Menyimpan riwayat…' :
    !summary && !percent ? 'Menunggu riwayat dari WhatsApp…' : 'Menyinkronkan chat';
  return <Box sx={{ color: WA.text, bgcolor: alpha(WA.green, .07), px: 2, py: 1.25, flexShrink: 0 }}>
    <Stack direction="row" sx={{ alignItems: 'center', gap: 1, mb: .8 }}>
      <SyncRounded sx={{ color: WA.greenDark, fontSize: 18 }} />
      <Typography role="status" sx={{ fontSize: 13, flex: 1, fontWeight: 550 }}>{heading}</Typography>
      {percent !== undefined && <Typography sx={{ color: WA.greenDark, fontWeight: 600, fontSize: 13 }}>{percent}%</Typography>}
    </Stack>
    {connected && <Progress label="Sinkronisasi chat" value={percent} />}
    <Stack direction="row" sx={{ mt: .5, alignItems: 'center', gap: .75, color: WA.meta, fontSize: 12, flexWrap: 'wrap' }}>
      {name && <Typography data-inbox-private="contact" noWrap sx={{ fontSize: 12, maxWidth: '46%' }}>{name}</Typography>}
      {summary && <span>{summary}</span>}
      {status.started_at && <ElapsedTime key={status.started_at} start={status.started_at} />}
      {open && <Button size="small" onClick={open} sx={{ ml: 'auto', color: WA.greenDark, py: 0 }}>Buka chat</Button>}
    </Stack>
  </Box>;
}

// Subscribe separately so background refreshes don't rerender the conversation.
// Short requests never flash an indicator or displace existing rows.
export function ChatRefresh({ agentId }: { agentId: number }) {
  const fetching = useIsFetching({ queryKey: ['contacts', agentId], exact: true });
  if (!fetching) return null;
  return <Box sx={{ position: 'relative', zIndex: 1, pointerEvents: 'none', flexShrink: 0 }}>
    <Box sx={{ position: 'absolute', inset: '0 10px auto', visibility: 'hidden',
      '@keyframes showRefresh': { to: { visibility: 'visible' } }, animation: 'showRefresh 0s 350ms forwards' }}>
      <Progress label="Memperbarui daftar chat" />
    </Box>
  </Box>;
}

export function ChatListLoading({ syncing, paused }: { syncing: boolean; paused: boolean }) {
  const WA = useInboxPalette();
  const widths = [48, 37, 54, 42, 32, 47, 38, 45, 56, 33, 51, 40];
  return <Box sx={{ height: '100%', overflow: 'hidden' }}>
    {(!syncing || paused) && <Box sx={{ px: 1.5, pt: .75, pb: 1.25 }}>
      <Typography role="status" sx={{ fontSize: 13, color: WA.meta, mb: .75 }}>{paused ? 'Menunggu koneksi internet…' : 'Memuat chat…'}</Typography>
      {!paused && <Progress label="Memuat daftar chat" />}
    </Box>}
    <Box aria-hidden sx={{ px: 1.5, '& span': { display: 'block', bgcolor: alpha(WA.meta, .16), borderRadius: 10 },
      '@keyframes chatPulse': { '0%, 100%': { opacity: .62 }, '50%': { opacity: 1 } },
      '@media (prefers-reduced-motion: no-preference)': { '& > div': { animation: paused ? 'none' : 'chatPulse 1.8s ease-in-out infinite' } },
    }}>
      {widths.map((width, index) => <Stack key={index} direction="row" sx={{ alignItems: 'center', height: 74, gap: 1.5 }} style={{ animationDelay: index * 90 + 'ms' }}>
        <Box component="span" sx={{ width: 44, height: 44 }} />
        <Box sx={{ flex: 1 }}>
          <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
            <Box component="span" sx={{ width: width + '%', height: 12 }} />
            <Box component="span" sx={{ width: 35, opacity: .75, height: 9 }} />
          </Stack>
          <Box component="span" sx={{ width: 124 - width + '%', mt: 1.25, height: 10, opacity: .65 }} />
        </Box>
      </Stack>)}
    </Box>
  </Box>;
}
