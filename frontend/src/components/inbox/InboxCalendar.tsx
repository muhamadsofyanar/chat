// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Box, Button, IconButton, Stack, TextField, Tooltip, Typography } from '@mui/material';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import CloseRounded from '@mui/icons-material/CloseRounded';
import { inboxOwner } from '../../hooks';
import api from '../../services/api';
import { inboxDay } from './inboxDate';
import { useInboxPalette } from './palette';

export function DateButton({ active, toggle }: { active: boolean; toggle: () => void }) {
  const WA = useInboxPalette();
  return <Tooltip title="Cari berdasarkan tanggal"><IconButton size="small" aria-label="Cari berdasarkan tanggal"
    aria-expanded={active} onClick={toggle} sx={{ color: active ? WA.greenDark : WA.meta, bgcolor: active ? WA.chipActive : undefined }}>
    <CalendarMonthOutlined sx={{ fontSize: 21 }} />
  </IconButton></Tooltip>;
}

export function DateFilter({ value, change, close, action }: {
  value: string; change: (date: string) => void; close: () => void; action?: React.ReactNode;
}) {
  const WA = useInboxPalette();
  return <Stack direction="row" sx={{ alignItems: 'center', mt: 1.5, gap: .75 }}>
    <TextField label="Tanggal (WIB)" type="date" size="small" fullWidth value={value}
      onChange={e => change(e.target.value)}
      slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: '2009-01-01', max: '9999-12-30' } }}
      sx={{ minWidth: 0, '& .MuiInputBase-root': { fontSize: 14, borderRadius: '14px', color: WA.text } }} />
    {action}
    <IconButton aria-label="Hapus filter tanggal" size="small" onClick={close} sx={{ color: WA.meta }}><CloseRounded fontSize="small" /></IconButton>
  </Stack>;
}

export function ChatDateJump({ agentId, sender, onOpen, close }: {
  agentId: number; sender: string; onOpen: (sender: string, id: number) => void; close: () => void;
}) {
  const query = useQueryClient();
  const owner = inboxOwner(query, agentId);
  const [date, setDate] = useState('');
  const WA = useInboxPalette();
  const day = inboxDay(date);
  const jump = useMutation({
    mutationFn: async () => {
      const response = await api.post<{ data: { id: number; sender: string }[] }>(`/agents/${agentId}/inbox/search`,
        { ...day, kind: 'message', sender, first: true },
        { timeout: 10000, headers: owner ? { 'X-WhatsApp-Account': owner } : undefined });
      return response.data.data[0];
    },
    retry: false, networkMode: 'always',
  });
  const open = () => {
    if (!day || jump.isPending) return;
    jump.mutate(undefined, { onSuccess: hit => {
      if (hit?.sender === sender && hit.id && owner === inboxOwner(query, agentId)) onOpen(sender, hit.id);
    } });
  };
  return <Box onKeyDown={e => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) open(); }}>
    <DateFilter value={date} change={value => { jump.reset(); setDate(value); }} close={close}
      action={<Button disabled={!day || jump.isPending} onClick={open} sx={{ color: WA.greenDark, borderRadius: '20px' }}>
        {jump.isPending ? 'Mencari…' : 'Buka'}
      </Button>} />
    {(jump.isError || (jump.isSuccess && !jump.data)) && <Typography role="status" sx={{ fontSize: 13, mt: .75, color: WA.meta }}>
      {jump.isError ? 'Tanggal belum bisa diperiksa.' : 'Tidak ada pesan pada tanggal ini.'}
    </Typography>}
  </Box>;
}
