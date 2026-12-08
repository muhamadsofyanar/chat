// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useState } from 'react';
import { Alert, Box, Button, FormControl, FormControlLabel, InputLabel, MenuItem, Paper, Select, Stack, Switch, TextField, Typography } from '@mui/material';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import { useSaveAgent } from '../hooks';
import type { Agent } from '../types';
import { swalToast } from '../services/swal';

const PAUSE_OPTIONS = [
  { value: 0, label: 'Sampai CS mengembalikan manual' },
  { value: 30, label: '30 menit' },
  { value: 120, label: '2 jam' },
  { value: 1440, label: '1 hari' },
  { value: 10080, label: '7 hari' },
];

export default function HandoffSettingsPanel({ agent }: { agent?: Agent }) {
  const agentId = agent?.id || 0;
  const save = useSaveAgent(agentId);
  const [triggers, setTriggers] = useState('');
  const [message, setMessage] = useState('');
  const [answerFirst, setAnswerFirst] = useState(false);
  const [pause, setPause] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    setTriggers(agent?.handoff_triggers || '');
    setMessage(agent?.handoff_message || '');
    setAnswerFirst(agent?.handoff_answer_first || false);
    setPause(agent?.handoff_pause_minutes || 0);
  }, [agentId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!agent) return null;

  const dirty = triggers !== (agent.handoff_triggers || '') || message !== (agent.handoff_message || '')
    || answerFirst !== (agent.handoff_answer_first || false) || pause !== (agent.handoff_pause_minutes || 0);

  const submit = async () => {
    setError('');
    try {
      await save.mutateAsync({
        handoff_triggers: triggers,
        handoff_message: message,
        handoff_answer_first: answerFirst,
        handoff_pause_minutes: pause,
      });
      swalToast('Pengaturan pengalihan ke CS disimpan', 'success');
    } catch (e: unknown) {
      setError((e as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Pengaturan belum bisa disimpan. Coba lagi.');
    }
  };

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, mb: 2 }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 0.75 }}>
        <SupportAgentIcon color="primary" />
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Pengalihan ke CS</Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Atur sendiri kapan percakapan dialihkan, pesan apa yang diterima pelanggan, dan berapa lama AI diam. Kosongkan untuk memakai bawaan.
      </Typography>
      <Stack spacing={2.5}>
        <TextField
          label="Kata atau topik tambahan yang langsung dialihkan"
          placeholder={'Satu frasa per baris. Contoh:\ngaransi di atas 1 tahun\nminta ketemu pemilik\nharga untuk reseller'}
          value={triggers} onChange={e => setTriggers(e.target.value)}
          fullWidth multiline minRows={3}
          helperText="Tulis frasa yang cukup khusus. Frasa terlalu umum seperti 'harga' akan mengalihkan terlalu banyak percakapan."
        />
        <FormControlLabel
          control={<Switch checked={answerFirst} onChange={e => setAnswerFirst(e.target.checked)} />}
          label="AI jawab dulu fakta yang bisa dipastikan, baru dialihkan"
        />
        <TextField
          label="Pesan ke pelanggan saat dialihkan"
          placeholder="Contoh: Halo {nama}, saya {cs} teruskan ke tim ya. Kakak tidak perlu mengulang ceritanya dari awal."
          value={message} onChange={e => setMessage(e.target.value)}
          fullWidth multiline minRows={2} slotProps={{ htmlInput: { maxLength: 500 } }}
          helperText="Boleh pakai {nama} untuk nama pelanggan, {cs} untuk nama CS ini, dan {nomor} untuk nomor pelanggan. Kosongkan untuk memakai pesan bawaan."
        />
        <FormControl fullWidth>
          <InputLabel id="handoff-pause-label">AI diam setelah dialihkan selama</InputLabel>
          <Select labelId="handoff-pause-label" label="AI diam setelah dialihkan selama" value={pause} onChange={e => setPause(Number(e.target.value))}>
            {PAUSE_OPTIONS.map(o => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
          </Select>
        </FormControl>
        <Typography variant="caption" color="text.secondary">
          Jeda hanya berlaku untuk antrean yang belum diambil CS. Kalau CS sudah membalas atau mengambil percakapan, AI tetap diam sampai CS mengembalikan kendali.
        </Typography>
        {error && <Alert severity="error">{error}</Alert>}
        <Box>
          <Button variant="contained" startIcon={<SaveOutlinedIcon />} disabled={!dirty || save.isPending} onClick={() => void submit()} sx={{ borderRadius: '8px' }}>
            {save.isPending ? 'Menyimpan...' : 'Simpan pengaturan'}
          </Button>
        </Box>
      </Stack>
    </Paper>
  );
}
