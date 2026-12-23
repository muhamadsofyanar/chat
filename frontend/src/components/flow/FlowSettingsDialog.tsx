// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { FLOW_DELAYS, type FlowDraft } from './flowDraft';

export default function FlowSettingsDialog({ draft, onChange, onClose }: { draft: FlowDraft; onChange: (draft: FlowDraft) => void; onClose: () => void }) {
  const [matchType, setMatchType] = useState(draft.matchType);
  const [delay, setDelay] = useState(`${draft.delayMin}-${draft.delayMax}`);
  const trigger = draft.trigger.trim() || 'menu';
  const example = matchType === 'prefix' ? trigger + ' layanan' : matchType === 'contains' ? 'Boleh lihat ' + trigger + '?' : trigger;
  const apply = () => {
    const [delayMin, delayMax] = delay.split('-').map(Number);
    onChange({ ...draft, delayMin, delayMax, matchType });
    onClose();
  };

  return <Dialog open onClose={onClose} maxWidth="xs" fullWidth aria-labelledby="flow-settings"
    slotProps={{ paper: { sx: { m: 1.5, width: 'calc(100% - 24px)', border: 0 } } }}>
    <DialogTitle id="flow-settings" sx={{ border: 0, pb: 1.75 }}>Pengaturan alur</DialogTitle>
    <DialogContent sx={{ pb: 1.5 }}>
      <Stack spacing={2} sx={{ pt: 1 }}>
        <TextField select size="small" fullWidth label="Pencocokan pemicu" value={matchType} onChange={e => setMatchType(e.target.value)}
          helperText={`Contoh pesan pelanggan “${example}”`} sx={{ '& .MuiFormHelperText-root': { overflowWrap: 'anywhere' } }}>
          <MenuItem value="exact">Pesan sama persis</MenuItem>
          <MenuItem value="prefix">Pesan diawali pemicu</MenuItem>
          <MenuItem value="contains">Pesan mengandung pemicu</MenuItem>
        </TextField>
        <TextField select size="small" fullWidth label="Jeda balasan" value={delay} onChange={e => setDelay(e.target.value)}>
          {FLOW_DELAYS.map(item => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
          {!FLOW_DELAYS.some(item => item.value === delay) && <MenuItem value={delay}>{draft.delayMin}–{draft.delayMax} detik</MenuItem>}
        </TextField>
        <Typography variant="body2" color="text.secondary">
          Ketik <strong>0</strong> untuk kembali atau <strong>keluar</strong> untuk menutup menu. Sesi berakhir setelah 30 menit tanpa aktivitas.
        </Typography>
      </Stack>
    </DialogContent>
    <DialogActions sx={{ border: 0, pt: 1 }}>
      <Button color="inherit" onClick={onClose}>Batal</Button>
      <Button variant="contained" onClick={apply}>Selesai</Button>
    </DialogActions>
  </Dialog>;
}
