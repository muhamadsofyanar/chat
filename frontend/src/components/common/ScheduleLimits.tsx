// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, Button, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import { localScheduleValue } from '../status/statusForm';
import { scheduleWindow, windowTime } from '../broadcast/scheduleDraft';

interface Props {
  startISO?: string;
  lateMinutes: number;
  onChange: (minutes: number) => void;
  disabled: boolean;
  end?: {
    value: string | null;
    onChange: (value: string | null) => void;
    minimumMinutes: number;
  };
}

export default function ScheduleLimits({ startISO, lateMinutes, onChange, disabled, end }: Props) {
  const limits = scheduleWindow(startISO, lateMinutes, end?.value);
  const start = startISO ? new Date(startISO).getTime() : NaN;
  const tooShort = end && limits.sendUntil && Date.parse(limits.sendUntil) - start <= end.minimumMinutes * 60_000;
  const addEnd = () => end?.onChange(startISO
    ? localScheduleValue(new Date(start + Math.max(60, lateMinutes, Math.ceil(end.minimumMinutes) + 15) * 60_000))
    : '');

  return <Stack className="workspace-enter" spacing={1.25} sx={{ minWidth: 0 }}>
    <TextField select size="small" fullWidth label="Lewati jika terlambat" value={lateMinutes}
      onChange={e => onChange(Number(e.target.value))} disabled={disabled}>
      {[1, 5, 15, 30, 60, 120, 360, 1440].map(m =>
        <MenuItem value={m} key={m}>{m < 60 ? m + ' menit' : (m / 60) + ' jam'}</MenuItem>)}
    </TextField>
    {limits.startBy && <Typography variant="caption" color="text.secondary" role="status">
      {end ? 'Blast harus mulai atau dilanjutkan sebelum ' : 'Status harus dikirim sebelum '}
      <strong>{windowTime(limits.startBy)}</strong>. {end && !limits.sendUntil && 'Blast yang sedang berjalan tetap dilanjutkan.'}
    </Typography>}
    {end && (end.value === null ?
      <Button variant="text" size="small" startIcon={<AddIcon />} onClick={addEnd}
        sx={{ alignSelf: 'flex-start', px: 1 }} disabled={disabled}>Atur batas akhir pengiriman</Button> :
      <Box className="workspace-enter">
        <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
          <TextField type="datetime-local" fullWidth size="small" label="Batas akhir pengiriman"
            disabled={disabled} value={end.value} onChange={e => end.onChange(e.target.value)}
            error={!!limits.error} slotProps={{ inputLabel: { shrink: true }, htmlInput: {
              min: startISO ? localScheduleValue(new Date(start + 60_000)) : undefined,
            } }} sx={{ minWidth: 0 }} />
          <IconButton aria-label="Hapus batas akhir pengiriman" onClick={() => end.onChange(null)} disabled={disabled}><CloseIcon fontSize="small" /></IconButton>
        </Stack>
        <Typography role={limits.error || tooShort ? 'alert' : undefined} variant="caption" color={limits.error ? 'error' : tooShort ? 'warning.main' : 'text.secondary'}
          sx={{ display: 'block', mt: 1 }}>
          {limits.error || (tooShort ? 'Waktu terlalu singkat untuk semua penerima dengan jeda saat ini. Sisa penerima akan dilewati.'
            : 'Saat batas akhir tercapai, sisa penerima akan dilewati.')}
        </Typography>
      </Box>)}
  </Stack>;
}

