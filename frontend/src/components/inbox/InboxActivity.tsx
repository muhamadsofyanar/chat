// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Alert, Box, Button, Chip, Divider, LinearProgress, ListItemButton, Stack, Typography } from '@mui/material';
import InfoIcon from '@mui/icons-material/InfoOutlined';
import LeaveIcon from '@mui/icons-material/ExitToAppRounded';
import CallIcon from '@mui/icons-material/PhoneOutlined';
import VideoIcon from '@mui/icons-material/VideocamOutlined';
import DoubleTick from '@mui/icons-material/DoneAll';
import MicIcon from '@mui/icons-material/MicRounded';
import { useInboxCommand, useInboxInfo } from './useInboxTools';
import InboxDialog from './InboxDialog';
import type { ChatMsg } from '../../types';
import { swalToast } from '../../services/swal';

type Props = { agentId: number; close: () => void };
type Receipt = { name: string; delivered?: number; read?: number; played?: number };
type Details = { created_at: string; status: string; members: Receipt[] };
type Log = { more: boolean; rows: Array<{id: number; sender: string; name?: string; at: string; call: NonNullable<ChatMsg['call']>}> };
const date = (value: string | number) => new Date(value).toLocaleString('id-ID', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

export function MessageInfo({ agentId, message, close }: Props & { message: ChatMsg }) {
  const info = useInboxInfo<Details>(agentId, 'message-info', { id: String(message.id), sender: message.sender });
  const data = info.data;
  const group = message.sender.endsWith('@g.us');
  const sections = [
    { key: 'played', title: 'Diputar', icon: <MicIcon color="info" /> },
    { key: 'read', title: 'Dibaca', icon: <DoubleTick color="info" /> },
    { key: 'delivered', title: 'Tersampaikan', icon: <DoubleTick color="action" /> },
  ] as const;
  return <InboxDialog title="Info pesan" subtitle={data?.created_at ? 'Dikirim ' + date(data.created_at) : 'Status pengiriman'}
    icon={<InfoIcon />} busy={false} onClose={close}
    actions={<><Button disabled={info.isFetching} onClick={() => void info.refetch()}>Muat ulang</Button><Button onClick={close}>Selesai</Button></>}>
    {info.isLoading ? <LinearProgress /> : info.isError || !data ? <Alert severity="warning">Info pesan belum tersedia.</Alert> :
      <Stack spacing={2} divider={<Divider />}>
        {sections.map(({ key, title, icon }) => {
          const rows = (data.members || []).filter(row => row[key]).sort((a, b) => Number(b[key]) - Number(a[key]));
          if (!rows.length && key === 'played' && message.media_type !== 'audio') return null;
          const known = !group && ['delivered', 'read', 'played'].indexOf(data.status) >= ['delivered', 'read', 'played'].indexOf(key);
          return <Box key={key}>
            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>{icon}
              <Typography sx={{ fontWeight: 500 }}>{title}{group && rows.length ? ' · ' + rows.length : ''}</Typography>
            </Stack>
            {!rows.length && <Typography variant="body2" color="text.secondary" sx={{ pl: 4.25, mt: .5 }}>
              {known ? 'Waktu tidak tersedia' : 'Belum ada laporan'}
            </Typography>}
            {rows.map((row, i) => <Stack key={i} direction="row" sx={{ pl: 4.25, mt: .75, gap: 1, flexWrap: 'wrap', justifyContent: 'space-between' }}>
              {group && <Typography data-inbox-private="contact" variant="body2" sx={{ overflowWrap: 'anywhere' }}>{row.name}</Typography>}
              <Typography variant="body2" color="text.secondary">{date(Number(row[key]) * 1000)}</Typography>
            </Stack>)}
          </Box>;
        })}
        <Typography variant="caption" color="text.secondary">Hanya laporan yang diterima dari WhatsApp yang ditampilkan.</Typography>
      </Stack>}
  </InboxDialog>;
}

const outcomes: Record<string, string> = { missed: 'Tak terjawab', rejected: 'Ditolak', cancelled: 'Dibatalkan', connected: 'Terhubung',
  ended: 'Berakhir', silenced: 'Dibisukan', failed: 'Gagal', ongoing: 'Berlangsung', accepted_elsewhere: 'Dijawab di perangkat lain' };

export function CallHistory({ agentId, close, open, settings }: Props & {open: (sender: string) => void; settings?: () => void}) {
  const [filter, setFilter] = useState('all');
  const [offset, setOffset] = useState(0);
  const logs = useInboxInfo<Log>(agentId, 'call-log', { filter, offset: String(offset) });
  return <InboxDialog title="Riwayat panggilan" subtitle="Pilih panggilan untuk membuka chat" icon={<CallIcon />} busy={false} onClose={close}
    actions={<>{settings && <Button onClick={settings}>Pengaturan</Button>}<Button onClick={close}>Selesai</Button></>}>
    <Stack direction="row" spacing={1} sx={{ pb: 1.5 }}>
      {['all','missed'].map(f => <Chip key={f} label={f === 'all' ? 'Semua' : 'Tak terjawab'} color={filter === f ? 'primary' : 'default'}
        aria-pressed={filter === f} onClick={() => { setFilter(f); setOffset(0); }} />)}
    </Stack>
    {logs.isLoading ? <LinearProgress /> : logs.isError ?
      <Alert severity="warning" action={<Button onClick={() => void logs.refetch()}>Coba lagi</Button>}>Riwayat belum tersedia.</Alert> :
      !logs.data?.rows?.length ? <Typography color="text.secondary" sx={{ p: 2 }}>Belum ada panggilan.</Typography> :
      logs.data.rows.map(({ id, sender, name, at, call }) => {
        const Icon = call.kind === 'video' ? VideoIcon : CallIcon;
        return <ListItemButton key={id} sx={{ px: 1, gap: 1.5, borderRadius: '14px' }} onClick={() => { close(); open(sender); }}>
          <Icon color={call.status === 'missed' ? 'error' : 'action'} />
          <Box sx={{ minWidth: 0 }}>
            <Typography data-inbox-private="contact" noWrap>{name || (sender.endsWith('@g.us') ? 'Grup WhatsApp' : '+' + sender)}</Typography>
            <Typography variant="body2" color="text.secondary">{call.incoming ? 'Masuk' : 'Keluar'} · {outcomes[call.status] || 'WhatsApp'}
              {call.duration_seconds ? ' · ' + Math.floor(call.duration_seconds / 60) + ' mnt ' + call.duration_seconds % 60 + ' dtk' : ''}</Typography>
            <Typography variant="caption" color="text.secondary">{date(at)}</Typography>
          </Box>
        </ListItemButton>;
      })}
    <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
      {!!offset && <Button onClick={() => setOffset(offset - 40)}>Lebih baru</Button>}
      {logs.data?.more && <Button onClick={() => setOffset(offset + 40)}>Lebih lama</Button>}
    </Stack>
  </InboxDialog>;
}

export function LeaveGroup({ agentId, group, name, close }: Props & {group: string; name: string}) {
  const leave = useInboxCommand(agentId, 'group');
  return <InboxDialog title="Keluar dari grup?" subtitle={name} icon={<LeaveIcon />} onClose={close} busy={leave.isPending}
    actions={<><Button disabled={leave.isPending} onClick={close}>Batal</Button>
      <Button color="error" variant="contained" disabled={leave.isPending}
        onClick={() => leave.mutate({ action: 'leave', group, value: group, enabled: true },
          { onSuccess: () => { close(); swalToast('Anda keluar dari grup'); } })}>Keluar dari grup</Button></>}>
    <Typography variant="body2">Nomor WhatsApp ini akan keluar untuk semua perangkat. Riwayat chat di ChatLoop tetap tersimpan.</Typography>
    {leave.isError && <Alert severity="warning" sx={{ mt: 1 }}>WhatsApp belum mengonfirmasi. Periksa grup sebelum mencoba lagi.</Alert>}
  </InboxDialog>;
}
