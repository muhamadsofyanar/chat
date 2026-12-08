// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';
import { Autocomplete, Box, Button, Chip, Divider, IconButton, Popover, Stack, TextField, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { buildSpinText, spinTextChoices } from './textInsertion';

export default function SpinTextPopover({ anchor, choices: initial, editing, onClose, onInsert }: {
  anchor: HTMLElement; choices: string[]; editing: boolean; onClose: () => void; onInsert: (text: string) => void;
}) {
  const [choices, setChoices] = useState(initial);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const insert = () => {
    const result = buildSpinText([...choices, input]);
    if (result.error) { setError(result.error); return; }
    onInsert(result.text!);
  };
  return <Popover open anchorEl={anchor} onClose={onClose} disableRestoreFocus
    anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}
    slotProps={{ paper: { role: 'dialog', 'aria-label': 'Spin text', sx: { width: 360, maxWidth: 'calc(100vw - 24px)', mt: 1 } } }}>
    <Box sx={{ p: 2.5 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: .5 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>Spin text</Typography>
        <IconButton size="small" aria-label="Tutup spin text" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Ketik pilihan, lalu Enter.</Typography>
      <Autocomplete multiple freeSolo options={[]} value={choices} inputValue={input} open={false}
        onInputChange={(_, value) => { setInput(value); setError(''); }}
        onChange={(_, value) => { setChoices(spinTextChoices(value)); setError(''); }}
        renderValue={(values, getItemProps) => values.map((value, index) => {
          const { key, ...props } = getItemProps({ index });
          return <Chip key={key} label={value} size="small" {...props} sx={{ maxWidth: '100%' }} />;
        })}
        renderInput={params => <TextField {...params} autoFocus label="Pilihan kata" placeholder={choices.length ? 'Tambah pilihan' : 'Halo'} error={!!error} helperText={error} />}
        sx={{ '& .MuiAutocomplete-inputRoot': { minHeight: 100, alignContent: 'flex-start', gap: .75 } }} />
    </Box>
    <Divider /><Box sx={{ px: 2.5, py: 2, display: 'flex', justifyContent: 'flex-end' }}>
      <Button variant="contained" onClick={insert}>{editing ? 'Simpan perubahan' : 'Tambah spin text'}</Button>
    </Box>
  </Popover>;
}
