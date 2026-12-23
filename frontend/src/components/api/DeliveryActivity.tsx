// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Box, Button, Chip, FormControlLabel, IconButton, Paper, Skeleton,
  Stack, Switch, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import ErrorIcon from '@mui/icons-material/ErrorOutlineRounded';
import RefreshIcon from '@mui/icons-material/RefreshRounded';
import ClockIcon from '@mui/icons-material/ScheduleRounded';
import CopyIcon from '@mui/icons-material/ContentCopyOutlined';
import api from '../../services/api';
import { swalToast } from '../../services/swal';
import { confirmAction, copyValue } from './actions';
import EmptyState from '../common/EmptyState';

type Delivery = {
  id: string;
  event: string;
  status: 'delivered' | 'failed' | 'cancelled' | 'expired' | 'sending' | 'pending';
  attempts: number;
  http_status?: number;
  last_error?: string;
  updated_at: string;
  expires_at: string;
};
type Job = { message_id: string; created_at: string; expires_at: string; status: 'pending' | 'sending' };
type Activity = Delivery | Job;
const label = {
  delivered: 'Diterima', failed: 'Gagal', cancelled: 'Dibatalkan', expired: 'Kedaluwarsa',
  sending: 'Mengirim', pending: 'Menunggu',
};
const clock = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const date = (value: string) => Number.isFinite(Date.parse(value)) ? clock.format(new Date(value)) : '—';

function DeliveryStatus({ item }: { item: Activity }) {
  const ok = item.status === 'delivered';
  const failed = item.status === 'failed';
  const code = 'http_status' in item && item.http_status ? ' · HTTP ' + item.http_status : '';
  return <Chip size="small" variant="outlined" sx={{ width: 'fit-content', fontWeight: 500 }}
    color={ok ? 'success' : failed ? 'error' : 'default'}
    icon={ok ? <CheckCircleIcon /> : failed ? <ErrorIcon /> : <ClockIcon />}
    label={label[item.status] + code} />;
}

const grid = {
  display: 'grid', px: 2, py: 1.25, alignItems: 'center', columnGap: 2, rowGap: 1,
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  '@container (min-width: 740px)': { gridTemplateColumns: 'minmax(185px, 1.6fr) minmax(180px, 1.15fr) minmax(130px, 1fr) 124px' },
};
const wideFirst = { gridColumn: '1 / -1', '@container (min-width: 740px)': { gridColumn: 'auto' } };

export default function DeliveryActivity({ agentId }: { agentId: number }) {
  const [view, setView] = useState<'webhook' | 'queue'>('webhook');
  const [failedOnly, setFailedOnly] = useState(false);
  const hooks = view === 'webhook';
  const base = '/agents/' + agentId + '/api/';
  const qc = useQueryClient();
  const list = useQuery<Activity[]>({
    queryKey: ['integration-activity', agentId, view, hooks && failedOnly],
    queryFn: async ({ signal }) => {
      const url = hooks ? 'webhook/deliveries' + (failedOnly ? '?status=failed' : '') : 'queue';
      const result = await api.get<{ data: Activity[] }>(base + url, { signal });
      return result.data.data ?? [];
    },
    refetchInterval: 15_000,
  });
  const action = useMutation({
    retry: false, networkMode: 'always',
    mutationFn: async (item: Activity) => {
      const path = 'event' in item ? 'webhook/deliveries/' + encodeURIComponent(item.id) + '/retry'
        : 'queue/' + encodeURIComponent(item.message_id) + '/cancel';
      await api.post(base + path);
    },
    onSuccess: (_, item) => swalToast('event' in item ? 'Notifikasi masuk antrean webhook.' : 'Pesan dibatalkan.'),
    onError: (err: { response?: { data?: { error?: string } } }) =>
      swalToast(err.response?.data?.error || 'Status pengiriman belum bisa diubah.', 'error'),
    onSettled: () => qc.invalidateQueries({ queryKey: ['integration-activity', agentId] }),
  });
  const confirm = async (item: Activity) => {
    const yes = 'event' in item
      ? await confirmAction('Coba kirim webhook lagi?', 'Hanya notifikasi webhook yang dikirim ulang.', 'Coba lagi')
      : await confirmAction('Batalkan pesan ini?', 'Pesan yang belum dikirim akan keluar dari antrean.', 'Batalkan pesan');
    if (yes) action.mutate(item);
  };

  return (
    <Stack className="workspace-enter" spacing={1.5} sx={{ minWidth: 0, containerType: 'inline-size' }}>
      <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1.5, rowGap: .5 }}>
        <ToggleButtonGroup size="small" exclusive value={view} aria-label="Jenis aktivitas"
          sx={{ bgcolor: 'var(--color-surface-muted)', borderRadius: '24px', p: .5,
            '@container (max-width: 430px)': { flexGrow: 1 },
            '& .MuiToggleButton-root': { borderRadius: '20px', px: 2, minHeight: 40, flex: '1 0 auto', m: 0, border: 0 },
            '& .MuiToggleButton-root.Mui-selected, & .MuiToggleButton-root.Mui-selected:hover': {
              bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)' } }}
          onChange={(_, next) => { if (next) setView(next); }}>
          <ToggleButton value="webhook">Webhook</ToggleButton>
          <ToggleButton value="queue">Antrean pesan</ToggleButton>
        </ToggleButtonGroup>
        <Stack direction="row" sx={{ flex: '1 0 auto', alignItems: 'center', gap: 1 }}>
          {hooks && <FormControlLabel control={<Switch size="small" checked={failedOnly}
            onChange={(_, value) => setFailedOnly(value)} />} label="Hanya gagal"
            sx={{ m: 0, gap: .5, '& .MuiTypography-root': { fontSize: 13 } }} />}
          <Tooltip title="Segarkan aktivitas">
            <IconButton aria-label="Segarkan aktivitas" sx={{ ml: 'auto' }} onClick={() => void list.refetch()}>
              <RefreshIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>
      <Typography variant="body2" color="text.secondary">
        {hooks ? 'Riwayat 7 hari. Coba ulang dalam 24 jam sejak dibuat.'
          : 'Pesan bisa dibatalkan sebelum dikirim.'}
      </Typography>
      {list.isError ? <Alert severity="warning" action={<Button onClick={() => void list.refetch()}>Muat ulang</Button>}>
        Aktivitas belum bisa dimuat.</Alert>
        : list.isPending ? <Skeleton height={166} variant="rounded" />
          : !list.data.length ? <EmptyState illustration={hooks ? failedOnly ? 'done' : 'activity' : 'message'}
            title={hooks ? failedOnly ? 'Tidak ada webhook yang gagal' : 'Belum ada aktivitas webhook' : 'Antrean pesan kosong'}
            description={hooks ? failedOnly ? 'Matikan filter untuk melihat semua.' : 'Kirim uji dari tab Webhook.'
              : 'Pesan yang menunggu koneksi akan muncul di sini.'} />
            : <Paper variant="outlined" className="workspace-enter" sx={{ overflow: 'hidden', minWidth: 0 }}>
              <Box sx={{ ...grid, display: 'none', '@container (min-width: 740px)': { ...grid['@container (min-width: 740px)'], display: 'grid' },
                color: 'text.secondary', fontSize: 13, fontWeight: 500, bgcolor: 'var(--color-surface-muted)' }}>
                <span>{hooks ? 'Notifikasi' : 'ID pesan'}</span><span>Status</span>
                <span>{hooks ? 'Diperbarui' : 'Batas waktu'}</span><span />
              </Box>
              {list.data.map(item => {
                const event = 'event' in item;
                const id = event ? item.id : item.message_id;
                const actionable = event ? item.status === 'failed' && Date.parse(item.expires_at) > list.dataUpdatedAt : item.status === 'pending';
                return <Box key={id} sx={{ ...grid, borderTop: '1px solid', borderColor: 'divider',
                  '&:hover': { bgcolor: 'action.hover' }, transition: 'background-color 150ms ease-out' }}>
                  <Box sx={{ ...wideFirst, minWidth: 0 }}>
                    {event && <Typography variant="body2" sx={{ fontWeight: 500, overflowWrap: 'anywhere' }}>{item.event}</Typography>}
                    <Stack direction="row" sx={{ alignItems: 'center', minWidth: 0 }}>
                      <Tooltip title={id}>
                        <Typography noWrap variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace', userSelect: 'all' }}>{id}</Typography>
                      </Tooltip>
                      <Tooltip title="Salin ID"><IconButton size="small" aria-label={'Salin ID ' + id} onClick={() => void copyValue(id, 'ID disalin.')}>
                        <CopyIcon sx={{ fontSize: 15 }} /></IconButton></Tooltip>
                    </Stack>
                  </Box>
                  <Box sx={{ ...wideFirst, minWidth: 0 }}>
                    <DeliveryStatus item={item} />
                    {event && item.last_error && (!item.http_status || item.status === 'cancelled') &&
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5 }}>{item.last_error}</Typography>}
                  </Box>
                  <Box>
                    <Typography variant="body2">{date(event ? item.updated_at : item.expires_at)}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {event ? item.attempts + ' percobaan' : 'Masuk ' + date(item.created_at)}
                    </Typography>
                  </Box>
                  {actionable && <Button size="small" variant="outlined" disabled={action.isPending} onClick={() => void confirm(item)}
                    sx={{ justifySelf: 'end', whiteSpace: 'nowrap' }}>{event ? 'Coba lagi' : 'Batalkan'}</Button>}
                </Box>;
              })}
              {list.data.length === 50 && <Typography variant="caption" sx={{ px: 2, py: 1.5, display: 'block' }} color="text.secondary">
                {hooks ? 'Menampilkan 50 notifikasi terbaru.' : 'Menampilkan 50 pesan pertama di antrean.'}
              </Typography>}
            </Paper>}
    </Stack>
  );
}
