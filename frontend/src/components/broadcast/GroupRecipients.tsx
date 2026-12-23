// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, CircularProgress, InputAdornment, List, ListItemButton, ListItemText, Stack, TextField, Typography } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import GroupDetailsPanel from '../inbox/GroupDetailsPanel';
import api from '../../services/api';
import { useQuery } from '@tanstack/react-query';
import { swalConfirm } from '../../services/swal';
import { MenuItem } from '@mui/material';
import type { WAGroup } from '../../types';

export default function GroupRecipients({ agentId, groups, selected, onChange, loading, failed, onReload, error }: {
  agentId: number; groups: WAGroup[]; selected: string[]; onChange: (ids: string[]) => void; loading: boolean; failed: boolean; onReload: () => void; error?: string;
}) {
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const url = '/agents/' + agentId + '/group-presets';
  const presets = useQuery({
    queryKey: ['group-presets', agentId], retry: false, gcTime: 0,
    queryFn: async ({ signal }) => (await api.get<{data: {name: string; groups: string[]}[]}>(url, { signal })).data.data,
  });
  const rows = presets.data || [];
  const chosen = rows.find(row => row.name === name.trim());
  const update = async (remove: boolean) => {
    if (busy || !name.trim()) return;
    setBusy(true);
    setNotice('');
    try {
      if (remove) {
        if (!await swalConfirm('Hapus preset ' + name.trim() + '?', 'Grup WhatsApp tetap ada.')) return;
        await api.delete(url, { params: { name: name.trim() } });
        setName('');
      } else {
        if (rows.some(row => row.name.toLowerCase() === name.trim().toLowerCase()) &&
          !await swalConfirm('Perbarui preset?', 'Ganti daftar grup pada preset ' + name.trim() + '?')) return;
        await api.put(url, {name: name.trim(), groups: selected});
      }
      await presets.refetch();
      setNotice(remove ? 'Preset dihapus.' : 'Preset disimpan.');
    } catch {
      setNotice('Perubahan belum terkonfirmasi. Muat ulang preset sebelum mencoba lagi.');
    } finally { setBusy(false); }
  };
  const filtered = useMemo(() => groups.filter(group => (group.name || group.jid).toLowerCase().includes(search.trim().toLowerCase())), [groups, search]);
  return <Stack spacing={1.5}>
    <Typography variant="body2" color="text.secondary">Pesan dikirim ke dalam grup yang dipilih.</Typography>
    <Stack spacing={1}>
      <TextField select size="small" label="Pilih preset" value={chosen?.name || ''} disabled={busy || loading || failed || !rows.length}
        onChange={event => {
          const row = rows.find(r => r.name === event.target.value);
          const valid = (row?.groups || []).filter(jid => groups.some(g => g.jid === jid));
          setName(row?.name || '');
          onChange(valid);
          setNotice(row && valid.length !== row.groups.length ? 'Sebagian grup tidak tersedia. Periksa pilihan sebelum mengirim.' : '');
        }}>
        <MenuItem value="">Kosongkan pilihan</MenuItem>
        {rows.map(row => <MenuItem key={row.name} value={row.name}>{row.name} ({row.groups.length})</MenuItem>)}
      </TextField>
      <Stack direction={{xs: 'column', sm: 'row'}} spacing={1}>
        <TextField size="small" fullWidth label="Nama preset" value={name} disabled={busy} onChange={e => { setName(e.target.value); setNotice(''); }} />
        <Button disabled={busy || !presets.isSuccess || !name.trim() || !selected.length || selected.length > 200 || loading || failed} onClick={() => void update(false)}>Simpan</Button>
        <Button color="error" disabled={busy || !chosen} onClick={() => void update(true)}>Hapus</Button>
      </Stack>
      {presets.isError && <Alert severity="warning" action={<Button onClick={() => void presets.refetch()}>Muat ulang</Button>}>Preset belum tersedia.</Alert>}
      {notice && <Typography role="status" variant="caption">{notice}</Typography>}
      <Stack direction="row"><Button onClick={onReload} disabled={loading}>Perbarui grup</Button>
        <Button disabled={!selected.length} onClick={() => { setName(''); onChange([]); }}>Kosongkan pilihan</Button></Stack>
    </Stack>
    <TextField size="small" label="Cari grup" value={search} onChange={event => setSearch(event.target.value)}
      slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }} />
    {loading ? <Box sx={{ py: 3, textAlign: 'center' }}><CircularProgress size={24} /></Box>
      : failed ? <Alert severity="error" action={<Button color="inherit" onClick={onReload}>Coba lagi</Button>}>Grup belum bisa dimuat. Pastikan WhatsApp terhubung.</Alert>
        : !filtered.length ? <Typography color="text.secondary" variant="body2" sx={{ py: 3, textAlign: 'center' }}>{groups.length ? 'Grup tidak ditemukan.' : 'Belum ada grup.'}</Typography>
          : <List disablePadding sx={{ maxHeight: 300, overflowY: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
            {filtered.map(group => <Stack key={group.jid} direction="row" sx={{alignItems:'center'}}>
              <ListItemButton sx={{minWidth: 0}} onClick={() => onChange(selected.includes(group.jid) ? selected.filter(id => id !== group.jid) : [...selected, group.jid])}>
              <Checkbox edge="start" checked={selected.includes(group.jid)} tabIndex={-1} slotProps={{ input: { 'aria-label': `Pilih grup ${group.name || group.jid}` } }} />
              <ListItemText primary={group.name || group.jid} secondary={`${group.participants} anggota`} slotProps={{ primary: { noWrap: true } }} />
            </ListItemButton>
              <GroupDetailsPanel compact agentId={agentId} jid={group.jid} />
            </Stack>)}
          </List>}
    <Typography variant="caption" color={error ? 'error' : 'text.secondary'}>{error || `${selected.length} grup dipilih`}</Typography>
  </Stack>;
}
