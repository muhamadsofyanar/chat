// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, CircularProgress, InputAdornment, List, ListItemButton, ListItemText, Stack, TextField, Typography } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import api from '../../services/api';
import type { WAGroup } from '../../types';

export default function GroupRecipients({ groups, selected, onChange, loading, failed, onReload, error, agentId }: {
  agentId: number; groups: WAGroup[]; selected: string[]; onChange: (ids: string[]) => void; loading: boolean; failed: boolean; onReload: () => void; error?: string;
}) {
  const [search, setSearch] = useState('');
  const [presets, setPresets] = useState<Record<string, string[]>>({});
  const [presetName, setPresetName] = useState('');
  const [presetError, setPresetError] = useState('');
  const [busy, setBusy] = useState(true);
  const path = `/agents/${agentId}/group-presets`;
  useEffect(() => {
    let active = true;
    setPresets({}); setBusy(true); setPresetError('');
    api.get(path).then(({data}) => { if (active) setPresets(Object.fromEntries(data.data.map((p: {name: string; groups: string[]}) => [p.name,p.groups]))); }).catch(() => { if (active) setPresetError('Preset server gagal dimuat.'); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [path]);
  const savePreset = async () => {
    const name = presetName.trim();
    if (!name || !selected.length || busy) return;
    if (Object.prototype.hasOwnProperty.call(presets, name) && !window.confirm('Timpa preset ini?')) return;
    const ids = [...new Set(selected)]; setBusy(true);
    try { await api.put(path, {name, groups: ids}); setPresets(old => ({...old,[name]:ids})); setPresetError(''); }
    catch { setPresetError('Preset gagal disimpan di server.'); } finally { setBusy(false); }
  };
  const deletePreset = async (name: string) => {
    if (busy || !window.confirm('Hapus preset ini?')) return;
    setBusy(true);
    try { await api.delete(path, {params:{name}}); setPresets(old => { const next = {...old}; delete next[name]; return next; }); setPresetError(''); }
    catch { setPresetError('Preset gagal dihapus.'); } finally { setBusy(false); }
  };
  const filtered = useMemo(() => groups.filter(group => (group.name || group.jid).toLowerCase().includes(search.trim().toLowerCase())), [groups, search]);
  return <Stack spacing={1.5}>
    <Typography variant="body2" color="text.secondary">Daftar dari Inbox; keanggotaan dapat berubah. Pastikan pengiriman diizinkan pengelola grup.</Typography>
    <TextField size="small" label="Cari grup" value={search} onChange={event => setSearch(event.target.value)}
      slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }} />
    <Stack direction="row" spacing={1}>
      <TextField size="small" label="Nama preset" value={presetName} onChange={event => setPresetName(event.target.value)} fullWidth />
      <Button onClick={savePreset} disabled={!presetName.trim() || !selected.length || loading || failed || busy}>Simpan</Button>
    </Stack>
    {Object.entries(presets).map(([name, ids]) => <Stack key={name} direction="row" spacing={1}>
      <Button sx={{ flex: 1, justifyContent: 'flex-start' }} disabled={loading || failed} onClick={() => { setPresetName(name); const available = ids.filter(id => groups.some(group => group.jid === id)); onChange(available); setPresetError(available.length !== ids.length ? 'Sebagian grup preset tidak tersedia.' : ''); }}>{name} ({ids.length})</Button>
      <Button color="error" disabled={busy} onClick={() => deletePreset(name)}>Hapus</Button>
    </Stack>)}
    <Typography variant="caption">Preset disimpan di server untuk nomor pengirim ini.</Typography>
    {presetError && <Alert severity="warning">{presetError}</Alert>}
    <Button onClick={onReload} disabled={loading}>Muat ulang grup</Button>
    {loading ? <Box sx={{ py: 3, textAlign: 'center' }}><CircularProgress size={24} /></Box>
      : failed ? <Alert severity="error" action={<Button color="inherit" onClick={onReload}>Coba lagi</Button>}>Daftar grup Inbox gagal dimuat. Coba lagi atau periksa log aplikasi.</Alert>
        : !filtered.length ? <Typography color="text.secondary" variant="body2" sx={{ py: 3, textAlign: 'center' }}>{groups.length ? 'Grup tidak ditemukan.' : 'Belum ada grup.'}</Typography>
          : <List disablePadding sx={{ maxHeight: 300, overflowY: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
            {filtered.map(group => <ListItemButton key={group.jid} onClick={() => onChange(selected.includes(group.jid) ? selected.filter(id => id !== group.jid) : [...selected, group.jid])}>
              <Checkbox edge="start" checked={selected.includes(group.jid)} tabIndex={-1} slotProps={{ input: { 'aria-label': `Pilih grup ${group.name || group.jid}` } }} />
              <ListItemText primary={group.name || group.jid} secondary={group.participants ? `${group.participants} anggota` : "Jumlah anggota belum diketahui"} slotProps={{ primary: { noWrap: true } }} />
            </ListItemButton>)}
          </List>}
    <Typography variant="caption" color={error ? 'error' : 'text.secondary'}>{error || `${selected.length} grup dipilih`}</Typography>
  </Stack>;
}
