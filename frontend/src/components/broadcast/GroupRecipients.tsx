// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, CircularProgress, InputAdornment, List, ListItemButton, ListItemText, Stack, TextField, Typography } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import type { WAGroup } from '../../types';

export default function GroupRecipients({ groups, selected, onChange, loading, failed, onReload, error }: {
  groups: WAGroup[]; selected: string[]; onChange: (ids: string[]) => void; loading: boolean; failed: boolean; onReload: () => void; error?: string;
}) {
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => groups.filter(group => (group.name || group.jid).toLowerCase().includes(search.trim().toLowerCase())), [groups, search]);
  return <Stack spacing={1.5}>
    <Typography variant="body2" color="text.secondary">Pesan dikirim ke dalam grup yang dipilih.</Typography>
    <TextField size="small" label="Cari grup" value={search} onChange={event => setSearch(event.target.value)}
      slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }} />
    {loading ? <Box sx={{ py: 3, textAlign: 'center' }}><CircularProgress size={24} /></Box>
      : failed ? <Alert severity="error" action={<Button color="inherit" onClick={onReload}>Coba lagi</Button>}>Grup belum bisa dimuat. Pastikan WhatsApp terhubung.</Alert>
        : !filtered.length ? <Typography color="text.secondary" variant="body2" sx={{ py: 3, textAlign: 'center' }}>{groups.length ? 'Grup tidak ditemukan.' : 'Belum ada grup.'}</Typography>
          : <List disablePadding sx={{ maxHeight: 300, overflowY: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
            {filtered.map(group => <ListItemButton key={group.jid} onClick={() => onChange(selected.includes(group.jid) ? selected.filter(id => id !== group.jid) : [...selected, group.jid])}>
              <Checkbox edge="start" checked={selected.includes(group.jid)} tabIndex={-1} slotProps={{ input: { 'aria-label': `Pilih grup ${group.name || group.jid}` } }} />
              <ListItemText primary={group.name || group.jid} secondary={`${group.participants} anggota`} slotProps={{ primary: { noWrap: true } }} />
            </ListItemButton>)}
          </List>}
    <Typography variant="caption" color={error ? 'error' : 'text.secondary'}>{error || `${selected.length} grup dipilih`}</Typography>
  </Stack>;
}
