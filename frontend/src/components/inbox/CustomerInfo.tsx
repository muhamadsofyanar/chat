// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useInboxPalette } from './palette';
import { useInboxInfo, type Customer } from './useInboxTools';

type Profile = {
  address?: string; email?: string; categories?: string[]; timezone?: string;
  hours?: { DayOfWeek: string; Mode: string; OpenTime: string; CloseTime: string }[];
};
const days: Record<string, string> = { mon: 'Senin', tue: 'Selasa', wed: 'Rabu', thu: 'Kamis', fri: 'Jumat', sat: 'Sabtu', sun: 'Minggu' };
const clock = (n: string) => /^\d{4}$/.test(n) ? n.slice(0, 2) + '.' + n.slice(2) : n;

export default function CustomerInfo({ agentId, sender, crmName, customer, connected }: {
  agentId: number; sender: string; crmName?: string; customer?: Customer; connected: boolean;
}) {
  const WA = useInboxPalette();
  const [show, setShow] = useState(false);
  const profile = useInboxInfo<Profile>(agentId, 'customer', { sender, business: '1' }, show && connected);
  const data = profile.data;
  const fields = [['Kontak WhatsApp', customer?.saved], ['Nama di CRM', crmName], ['Profil WhatsApp', customer?.push],
    ['Bisnis', customer?.business], ['Kategori', data?.categories?.join(', ')], ['Alamat', data?.address], ['Email', data?.email]];
  const hours = data?.hours?.flatMap(h => {
    const day = days[h.DayOfWeek.toLowerCase().slice(0, 3)] || h.DayOfWeek;
    const time = h.Mode === 'open_24h' ? '24 jam' : h.Mode === 'appointment_only' ? 'Dengan janji' :
      h.OpenTime && h.CloseTime ? clock(h.OpenTime) + '–' + clock(h.CloseTime) : '';
    return time ? [day + ' · ' + time] : [];
  });
  return <Stack data-inbox-private="contact" spacing={1} sx={{ mx: 1.5, mt: 1.5, px: 2, py: 1.5, border: '1px solid', bgcolor: WA.panel, color: WA.text, borderColor: WA.border, borderRadius: '8px', overflowWrap: 'anywhere' }}>
    <Typography sx={{ fontSize: 13, fontWeight: 600, color: WA.greenDark }}>Profil kontak</Typography>
    {fields.map(([label, value]) => value && <Box key={label}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography variant="body2">{value}</Typography></Box>)}
    {!!hours?.length && <Box><Typography variant="caption">Jam buka {data?.timezone}</Typography>
      {hours.map((h, index) => <Typography key={index} variant="body2">{h}</Typography>)}</Box>}
    {!show || profile.isError ? <Button size="small" sx={{ alignSelf: 'start' }} disabled={!connected || profile.isFetching}
      onClick={() => show ? void profile.refetch() : setShow(true)}>{show ? 'Coba lagi' : 'Lihat profil bisnis'}</Button> : null}
    {show && <Typography role="status" variant="caption" color="text.secondary">
      {profile.isFetching ? 'Memuat profil…' : !data?.address && !data?.email && !data?.categories?.length && !hours?.length ? 'Detail bisnis belum tersedia.' : ''}
    </Typography>}
  </Stack>;
}
