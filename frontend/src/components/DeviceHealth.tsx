// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Alert, Box, ButtonBase, Collapse, Divider, IconButton, LinearProgress, Skeleton, Stack, Tooltip, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeartOutlined';
import RefreshIcon from '@mui/icons-material/RefreshRounded';
import ShieldOutlined from '@mui/icons-material/ShieldOutlined';
import { protectionReason, reviewTime } from './broadcast/protection';
import type { DeviceHealthQuery, DeviceReport } from './dashboard/useDeviceHealth';
import { disclosureRow, panelInset } from './dashboard/overviewStyles';
import { whatsappStatusLabel } from '../services/whatsappConnection';

const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function when(value: string | null) {
  return value ? dateFormat.format(new Date(value)) : 'Belum tercatat';
}
function bytes(value?: number | null) {
  if (value == null) return 'Tidak tersedia';
  const unit = value >= 1024 ** 3 ? 3 : value >= 1024 ** 2 ? 2 : value >= 1024 ? 1 : 0;
  return (value / 1024 ** unit).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' ' + ['B', 'KB', 'MB', 'GB'][unit];
}
function uptime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) return 'Kurang dari 1 menit';
  if (minutes < 60) return minutes + ' menit';
  return Math.floor(minutes / 60) + ' jam ' + (minutes % 60) + ' menit';
}
function reason(value: string) {
  if (value === 'temporary_ban') return 'Dibatasi sementara';
  if (value === 'logged_out') return 'Perangkat keluar';
  if (value === 'disconnected') return 'Koneksi terputus';
  return whatsappStatusLabel(value);
}

export function DeviceHealthAlerts({ report }: { report?: DeviceReport }) {
  const health = report?.health;
  const queue = report?.queue;
  const protection = report?.blast_protection;
  const pause = protectionReason(protection?.reason);
  const review = reviewTime(protection?.review_at);
  const restricted = health?.temporary_ban || health?.reachout_limited;
  const until = health?.temporary_ban ? health.ban_until : health?.reachout_until;
  return <>
    {restricted && (
      <Alert severity="warning">
        {health?.temporary_ban ? 'WhatsApp membatasi nomor ini' : 'WhatsApp membatasi chat baru'}
        {until ? ' hingga ' + when(until) : ''}. Pengiriman yang terdampak dijeda.
      </Alert>
    )}
    {pause && <Alert severity="warning" icon={<ShieldOutlined />}>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>Blast dijeda · {pause.title}</Typography>
      {pause.advice}{review && ' Periksa lagi pukul ' + review + '.'} Lanjutkan lewat menu Blast.
    </Alert>}
    {!!queue?.uncertain && (
      <Alert severity="warning">
        {queue.uncertain} pengiriman belum terkonfirmasi. Periksa percakapan sebelum mengirim ulang.
      </Alert>
    )}
  </>;
}

export default function DeviceHealth({ agentId, query }: { agentId: number; query: DeviceHealthQuery }) {
  const [expanded, setExpanded] = useState(false);
  const report = query.data;
  const health = report?.health;
  const queue = report?.queue;
  const protection = report?.blast_protection;
  const pause = protectionReason(protection?.reason);
  const restricted = health?.temporary_ban || health?.reachout_limited;
  const total = report?.process?.disk_total_bytes;
  const free = report?.process?.disk_available_bytes;
  const used = total && free != null ? Math.max(0, Math.min(100, (1 - free / total) * 100)) : undefined;
  const panelID = `device-health-${agentId}`;
  return (
    <Box>
      <ButtonBase aria-expanded={expanded} aria-controls={panelID} sx={disclosureRow}
        onClick={() => setExpanded(open => !open)}>
        <MonitorHeartIcon /> Kesehatan nomor <ExpandMoreIcon />
      </ButtonBase>
      {(expanded || query.isError) && <Stack direction="row" sx={{ px: panelInset, alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="caption" color={query.isError ? 'warning.main' : 'text.secondary'}>
          {query.isError ? 'Pembaruan gagal. Coba periksa kembali.' : report ? 'Diperbarui · ' + when(report.checked_at) :
            query.isPending ? 'Memeriksa kondisi nomor…' : 'Data belum tersedia.'}
        </Typography>
        <Tooltip title="Perbarui kondisi nomor">
          <IconButton size="small" aria-label="Perbarui kondisi nomor" disabled={query.isFetching} onClick={() => void query.refetch()}>
            <RefreshIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>}
      <Collapse in={expanded} id={panelID} sx={{ px: panelInset }}>
        {!report && query.isPending ? <Skeleton height={80} /> : report && health && queue && (
          <Box sx={{ pt: 1 }}>
            <Divider sx={{ mb: 1.5 }} />
            {protection && <Box sx={{ borderRadius: 3, bgcolor: 'action.hover', p: 1.5, mb: 1.5 }}>
              <Stack direction="row" sx={{ alignItems: 'center', gap: .75 }}>
                <ShieldOutlined color={pause || restricted ? 'warning' : 'primary'} sx={{ fontSize: 18 }} />
                <Typography variant="body2" sx={{ fontWeight: 600 }}>Perlindungan Blast</Typography>
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5 }}>
                {protection.reason === 'safety_unavailable' ? 'Riwayat belum bisa diperiksa.' :
                  protection.samples ? `${protection.samples} percobaan · ${protection.failed} gagal · ${protection.uncertain} belum pasti · ${protection.stops} STOP` :
                  'Belum ada percobaan dalam 15 menit terakhir.'}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5 }}>
                ChatLoop memeriksa hingga 10 pengiriman terakhir dalam 15 menit. Kirim hanya ke penerima yang memberi izin.
              </Typography>
            </Box>}
            <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 1,
              '& dt': { typography: 'caption', color: 'text.secondary' }, '& dd': { m: 0, typography: 'caption', fontWeight: 600, textAlign: 'right', overflowWrap: 'anywhere' } }}>
              <dt>Status saat diperiksa</dt><dd>{whatsappStatusLabel(report.status)}</dd>
              <dt>Terakhir tersambung</dt><dd>{when(health.last_connected_at)}</dd>
              <dt>Terakhir terputus</dt><dd>{when(health.last_disconnected_at)}</dd>
              {health.last_reason && <><dt>Keterangan</dt><dd>{reason(health.last_reason)}</dd></>}
              <dt>Tersambung ulang hari ini</dt><dd>{health.reconnects_today} kali</dd>
              <dt>Pembatasan</dt><dd>{health.temporary_ban ? 'Sementara' : health.reachout_limited ? 'Chat baru' : 'Tidak terdeteksi'}</dd>
              {queue.scheduled != null && <><dt>Terjadwal di Inbox</dt><dd>{queue.scheduled}</dd></>}
              <dt>Menunggu di Blast</dt><dd>{queue.pending}</dd>
              <dt>Sedang dikirim</dt><dd>{queue.sending}</dd>
              <dt>Belum terkonfirmasi</dt><dd>{queue.uncertain}</dd>
              <dt>Media Inbox</dt><dd>{bytes(report.media_bytes)}</dd>
              {report.process && <>
                <dt>{report.process.go_memory_bytes != null ? 'Memori aplikasi Go' : 'Memori heap aplikasi'}</dt>
                <dd>{bytes(report.process.go_memory_bytes ?? report.process.heap_bytes)}</dd>
                <dt>Aplikasi berjalan</dt><dd>{uptime(report.process.uptime_seconds)}</dd>
              </>}
            </Box>
            {used != null && <Box sx={{ mt: 1.5 }}>
              <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="caption" color="text.secondary">Disk server</Typography>
                <Typography variant="caption" color={used >= 90 ? 'warning.main' : 'text.primary'}>{bytes(free)} tersisa dari {bytes(total)}</Typography>
              </Stack>
              <LinearProgress aria-label="Kapasitas disk terpakai" variant="determinate" color={used >= 90 ? 'warning' : 'primary'} value={used} sx={{ mt: .75, borderRadius: 6 }} />
              {used >= 90 && <Typography variant="caption" color="warning.main">Ruang tersedia 10% atau kurang. Periksa penyimpanan.</Typography>}
            </Box>}
          </Box>
        )}
      </Collapse>
    </Box>
  );
}
