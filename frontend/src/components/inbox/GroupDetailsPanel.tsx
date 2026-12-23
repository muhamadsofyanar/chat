import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, CircularProgress, Chip, Dialog, DialogTitle, DialogContent, Stack, TextField, Typography } from '@mui/material';
import GroupGuardConfigDialog from '../group-guard/GroupGuardConfigDialog';
import api from '../../services/api';
type Member = { number: string; name: string; admin: boolean };
type Details = { name?: string; data: Member[]; admin: boolean; permission: string };
export default function GroupDetailsPanel({agentId, jid, onChat, compact}: {agentId: number; jid: string; compact?: boolean; onChat?: (number: string) => void}) {
  const [guardOpen, setGuardOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [adminsOnly, setAdminsOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const q = useQuery({queryKey: ['group-details', agentId, jid], enabled: open, gcTime: 0, staleTime: 0, retry: false, queryFn: async ({signal}) => (await api.get<Details>(`/agents/${agentId}/group-details`, {params: {jid}, signal, timeout: 22000})).data});
  const members = q.data?.data ?? [];
  const term = search.trim().toLowerCase();
  const filtered = members.filter(m => (!adminsOnly || m.admin) && `${m.name} ${m.number}`.toLowerCase().includes(term)).sort((a,b) => Number(b.admin)-Number(a.admin));
  return <Box sx={compact ? {flexShrink: 0} : {mx: 1.5, mt: 1.5, p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2}}>
    {!compact && <Typography sx={{ fontWeight: 700 }}>Anggota grup</Typography>}
    <Button size="small" onClick={() => setOpen(v => !v)}>{open ? 'Tutup daftar' : compact ? 'Anggota' : 'Lihat anggota'}</Button>
    {open && <Dialog open onClose={() => setOpen(false)} fullWidth maxWidth="sm"><DialogTitle>{q.isError ? 'Anggota grup' : q.data?.name || 'Anggota grup'} <Button onClick={() => setOpen(false)}>Tutup</Button></DialogTitle><DialogContent dividers><Stack spacing={1}>
      {q.isFetching && <CircularProgress size={20}/>}
      {q.isError && <Alert severity="warning">Info grup belum dapat dimuat.</Alert>}
      <Button size="small" disabled={q.isFetching} onClick={() => void q.refetch()}>Muat ulang</Button>
      {q.data && !q.isError && <><Typography variant="body2">{members.length} anggota / {members.filter(m => m.admin).length} admin</Typography>
      <Typography variant="caption">{q.data.admin ? 'Anda admin' : q.data.permission === 'unknown' ? 'Status admin belum diketahui' : 'Anda bukan admin'} / {q.data.permission === 'allowed' ? 'Dapat dikirimi' : q.data.permission === 'admin_only' ? 'Khusus admin' : 'Izin belum diketahui'}</Typography>
      <Button disabled={!q.data.admin} onClick={() => setGuardOpen(true)}>Atur Anti-Spam</Button>
      <Stack direction="row"><Button variant={!adminsOnly ? "contained" : "outlined"} onClick={() => setAdminsOnly(false)}>Semua</Button><Button variant={adminsOnly ? "contained" : "outlined"} onClick={() => setAdminsOnly(true)}>Admin ({members.filter(m => m.admin).length})</Button></Stack>
      <TextField size="small" placeholder="Cari nama atau nomor" value={search} onChange={e => setSearch(e.target.value)}/>
      {notice && <Typography variant="caption">{notice}</Typography>}
      <Box sx={{maxHeight: 350, overflowY: 'auto'}}>{filtered.map((m,i) => <Box key={i} sx={{py: 1, borderBottom: '1px solid', borderColor: 'divider'}}>
        <Typography variant="body2">{m.name || (m.number ? `+${m.number}` : 'Anggota tanpa nomor tersedia')} {m.admin && <Chip size="small" color="primary" label="Admin"/>}</Typography>
        {m.number && <>{m.name && m.name.replace(/\D/g, "") !== m.number && <Typography variant="caption">+{m.number}</Typography>}<Stack direction="row"><Button size="small" onClick={async () => {try {await navigator.clipboard.writeText(`+${m.number}`); setNotice('Nomor disalin');} catch {setNotice('Gagal menyalin nomor');}}}>Salin</Button>{onChat && <Button size="small" onClick={() => {setOpen(false); onChat(m.number);}}>Buka chat</Button>}</Stack></>}
      </Box>)}</Box></>}
    </Stack></DialogContent></Dialog>}
    {guardOpen && q.data?.admin && <GroupGuardConfigDialog agentId={agentId} group={{jid, name: q.data.name || "", participants: members.length, bot_is_admin: true}} onClose={() => setGuardOpen(false)}/>}
  </Box>;
}
