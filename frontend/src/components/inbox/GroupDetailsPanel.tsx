import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, CircularProgress, Stack, TextField, Typography } from '@mui/material';
import api from '../../services/api';
type Member = { number: string; name: string; admin: boolean };
type Details = { data: Member[]; admin: boolean; permission: string };
export default function GroupDetailsPanel({agentId, jid, onChat}: {agentId: number; jid: string; onChat: (number: string) => void}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const q = useQuery({queryKey: ['group-details', agentId, jid], enabled: open, staleTime: 60000, retry: false, queryFn: async ({signal}) => (await api.get<Details>(`/agents/${agentId}/group-details`, {params: {jid}, signal, timeout: 22000})).data});
  const members = q.data?.data ?? [];
  const term = search.trim().toLowerCase();
  const filtered = members.filter(m => `${m.name} ${m.number}`.toLowerCase().includes(term));
  return <Box sx={{mx: 1.5, mt: 1.5, p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2}}>
    <Typography sx={{ fontWeight: 700 }}>Anggota grup</Typography>
    <Button size="small" onClick={() => setOpen(v => !v)}>{open ? 'Tutup daftar' : 'Lihat anggota'}</Button>
    {open && <Stack spacing={1}>
      {q.isFetching && <CircularProgress size={20}/>}
      {q.isError && <Alert severity="warning">Info grup belum dapat dimuat.</Alert>}
      <Button size="small" disabled={q.isFetching} onClick={() => void q.refetch()}>Muat ulang</Button>
      {q.data && <><Typography variant="body2">{members.length} anggota Â· {members.filter(m => m.admin).length} admin</Typography>
      <Typography variant="caption">{q.data.admin ? 'Anda admin' : 'Admin tidak terkonfirmasi'} Â· {q.data.permission === 'allowed' ? 'Dapat dikirimi' : q.data.permission === 'admin_only' ? 'Khusus admin' : 'Izin belum diketahui'}</Typography>
      <TextField size="small" placeholder="Cari nama atau nomor" value={search} onChange={e => setSearch(e.target.value)}/>
      {notice && <Typography variant="caption">{notice}</Typography>}
      <Box sx={{maxHeight: 350, overflowY: 'auto'}}>{filtered.map((m,i) => <Box key={i} sx={{py: 1, borderBottom: '1px solid', borderColor: 'divider'}}>
        <Typography variant="body2">{m.name || (m.number ? `+${m.number}` : 'Anggota tanpa nomor tersedia')} {m.admin && 'Â· Admin'}</Typography>
        {m.number && <><Typography variant="caption">+{m.number}</Typography><Stack direction="row"><Button size="small" onClick={async () => {try {await navigator.clipboard.writeText(`+${m.number}`); setNotice('Nomor disalin');} catch {setNotice('Gagal menyalin nomor');}}}>Salin</Button><Button size="small" onClick={() => onChat(m.number)}>Buka chat</Button></Stack></>}
      </Box>)}</Box></>}
    </Stack>}
  </Box>;
}

