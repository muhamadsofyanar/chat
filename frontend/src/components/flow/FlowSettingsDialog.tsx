// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Dialog, DialogTitle, DialogContent, DialogActions, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { FLOW_DELAYS, type FlowDraft } from './flowDraft';

export default function FlowSettingsDialog({ draft, onChange, onClose }: { draft: FlowDraft; onChange: (draft: FlowDraft) => void; onClose: () => void }) {
  const delay = `${draft.delayMin}-${draft.delayMax}`;
  return <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
    <DialogTitle>Pengaturan alur</DialogTitle>
    <DialogContent><Stack spacing={2.5} sx={{ pt: 1 }}>
      <TextField select fullWidth label="Pencocokan pemicu" value={draft.matchType} onChange={e => onChange({ ...draft, matchType: e.target.value })}>
        <MenuItem value="exact">Pesan sama persis</MenuItem><MenuItem value="prefix">Pesan diawali pemicu</MenuItem><MenuItem value="contains">Pesan mengandung pemicu</MenuItem>
      </TextField>
      <TextField select fullWidth label="Jeda balasan" value={delay} onChange={e => { const [delayMin, delayMax] = e.target.value.split('-').map(Number); onChange({ ...draft, delayMin, delayMax }); }}>
        {FLOW_DELAYS.map(item => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
        {!FLOW_DELAYS.some(item => item.value === delay) && <MenuItem value={delay}>{draft.delayMin}–{draft.delayMax} detik</MenuItem>}
      </TextField>
      <Typography variant="caption" color="text.secondary">0 = kembali · keluar = tutup menu. Sesi berakhir setelah 30 menit tanpa aktivitas.</Typography>
    </Stack></DialogContent>
    <DialogActions><Button variant="contained" onClick={onClose}>Selesai</Button></DialogActions>
  </Dialog>;
}
