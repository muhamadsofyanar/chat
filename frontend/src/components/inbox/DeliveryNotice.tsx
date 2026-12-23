// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useRef, useState, useSyncExternalStore } from 'react';
import { Box, Button, IconButton, Stack, Typography } from '@mui/material';
import ErrorOutlineRounded from '@mui/icons-material/ErrorOutlineRounded';
import AccessTimeRounded from '@mui/icons-material/AccessTimeRounded';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import { useQueryClient } from '@tanstack/react-query';
import { inboxOwner } from '../../hooks';
import api from '../../services/api';
import type { Attempt, InboxAttempts, RetryPayload } from '../../services/inboxRecovery';
import { useInboxPalette } from './palette';

export default function DeliveryNotice({ agentId, sender, receipts, disabled, retry, resolved, notify }: {
  agentId: number; sender: string; receipts: InboxAttempts; disabled: boolean;
  retry: (payload: RetryPayload, file?: File) => Promise<void>;
  resolved: (payload: RetryPayload) => void;
  notify: (message: string) => void;
}) {
  const rows = useSyncExternalStore(receipts.subscribe, receipts.snapshot);
  const list = rows.filter(row => row.payload.to === sender && !row.hidden && row.state !== 'sending');
  const [selected, select] = useState('');
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState({ key: '', text: '' });
  const file = useRef<HTMLInputElement>(null);
  const query = useQueryClient();
  const owner = inboxOwner(query, agentId);
  const WA = useInboxPalette();
  const index = Math.max(0, list.findIndex(row => row.key === selected));
  const row = list[index];
  if (!row) return null;
  const failed = row.state === 'failed';
  const data = row.payload;
  const preview = data.file?.name || data.contact?.name || data.message || 'Pesan';
  const current = (item: Attempt) => receipts.snapshot().includes(item) && inboxOwner(query, agentId) === owner;
  const explain = (text: string) => setHint({ key: row.key, text });

  async function check() {
    if (busy || !owner || !current(row)) return;
    setBusy(true);
    try {
      const response = await api.post<{ status: string }>(`/agents/${agentId}/inbox/delivery-status`, {}, {
        timeout: 9000, headers: { 'Idempotency-Key': row.key, 'X-WhatsApp-Account': owner },
      });
      if (!current(row)) return;
      const status = response.data.status;
      if (['sent', 'delivered', 'read', 'played'].includes(status)) {
        receipts.update(row.key, 'done');
        resolved(data);
        void query.invalidateQueries({ queryKey: ['conversation', agentId, sender] });
        void query.invalidateQueries({ queryKey: ['contacts', agentId] });
        notify(status === 'sent' ? 'Pesan sudah dikirim.' : 'Pesan sudah diterima.');
      } else if (['failed', 'expired', 'cancelled'].includes(status)) {
        receipts.update(row.key, 'failed');
        explain('Pengiriman gagal. Silakan coba lagi.');
      } else if (status === 'not_found') {
        explain('Belum tercatat. Coba lagi dengan ID pengiriman yang sama.');
      } else if (status === 'sending' || status === 'pending') {
        explain('Masih diproses. Periksa lagi sebentar lagi.');
      } else {
        explain('Belum ada konfirmasi. Periksa chat sebelum mencoba lagi.');
      }
    } catch {
      explain('Status belum dapat diperiksa. Periksa koneksi.');
    } finally { setBusy(false); }
  }

  async function resend(attachment?: File) {
    if (busy || disabled || !current(row)) return;
    if (data.file && (!attachment || data.file.name !== attachment.name ||
        data.file.size !== attachment.size || data.file.type !== attachment.type)) {
      explain('Pilih kembali berkas asli yang sama.');
      return;
    }
    setBusy(true);
    try { await retry(data, attachment); }
    catch { explain('Belum berhasil. Periksa status sebelum mencoba lagi.'); }
    finally { setBusy(false); }
  }

  return <Box role="region" aria-label="Pengiriman tertunda" sx={{ position: 'relative', px: { xs: 1, sm: 3 },
    py: .75, maxHeight: '32dvh', overflowY: 'auto', flexShrink: 0 }}>
    <Box sx={{ ml: 'auto', width: 'fit-content', maxWidth: 'min(100%, 420px)', bgcolor: WA.panel,
      color: WA.text, boxShadow: '0 1px 4px #0002', borderRadius: '16px 4px 16px 16px', px: 1.5, pt: .85, pb: .45 }}>
      <Stack direction="row" sx={{ alignItems: 'center', gap: .75 }}>
        {failed ? <ErrorOutlineRounded color="error" fontSize="small" /> : <AccessTimeRounded color="warning" fontSize="small" />}
        <Typography role="status" sx={{ fontSize: 13, fontWeight: 600, flex: 1 }}>
          {failed ? 'Pesan gagal dikirim' : 'Belum terkonfirmasi'}
        </Typography>
        {list.length > 1 && <>
          <IconButton aria-label="Pesan tertunda sebelumnya" size="small" disabled={busy || index === 0}
            onClick={() => select(list[index-1].key)}><ChevronLeftRounded fontSize="small" /></IconButton>
          <Typography variant="caption">{index+1}/{list.length}</Typography>
          <IconButton aria-label="Pesan tertunda berikutnya" size="small" disabled={busy || index === list.length-1}
            onClick={() => select(list[index+1].key)}><ChevronRightRounded fontSize="small" /></IconButton>
        </>}
      </Stack>
      <Typography data-inbox-private="outgoing" sx={{ fontSize: 14, mt: .4, overflowWrap: 'anywhere',
        display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2 }}>{preview}</Typography>
      {(hint.key === row.key || data.file) && <Typography role="status" sx={{ color: WA.meta, fontSize: 12, mt: .5 }}>
        {hint.key === row.key ? hint.text : 'Pilih ulang berkas asli untuk mencoba lagi.'}
      </Typography>}
      <Stack direction="row" sx={{ flexWrap: 'wrap', alignItems: 'center', '& button': {
        minWidth: 0, px: .75, py: .55, fontSize: 12.5, borderRadius: '18px', color: WA.greenDark } }}>
        <Button disabled={busy || !owner} onClick={() => void check()}>Periksa status</Button>
        <Button disabled={disabled || busy} onClick={() => data.file ? file.current?.click() : void resend()}>Coba lagi</Button>
        <Button disabled={busy} onClick={() => {
          receipts.update(row.key, 'dismiss');
          notify('Percobaan ulang dibatalkan. Pesan yang sudah dikirim tetap ada.');
        }}>Batalkan</Button>
      </Stack>
      {data.file && <input key={row.key} type="file" ref={file} hidden aria-label="Pilih ulang berkas asli" onChange={event => {
        const chosen = event.target.files?.[0];
        event.target.value = '';
        if (chosen) void resend(chosen);
      }} />}
    </Box>
  </Box>;
}
