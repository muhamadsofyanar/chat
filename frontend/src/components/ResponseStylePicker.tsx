// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Box, FormControl, FormControlLabel, FormLabel, Paper, Radio, RadioGroup, Typography } from '@mui/material';

import { RESPONSE_STYLES, type ResponseMode } from './responseStyles';

export default function ResponseStylePicker({ value, onChange, compact = false }: { value: ResponseMode; onChange: (mode: ResponseMode) => void; compact?: boolean }) {
  return <FormControl component="fieldset" fullWidth>
    <FormLabel component="legend" sx={{ color: 'text.primary', fontWeight: 700, mb: 1 }}>Panjang jawaban</FormLabel>
    <RadioGroup value={value} onChange={e => onChange(e.target.value as ResponseMode)} aria-label="Panjang jawaban" sx={{ gap: compact ? 1.5 : 1, ...(compact ? { display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' } } : {}) }}>
      {RESPONSE_STYLES.map(style => <Paper key={style.value} variant="outlined" sx={{ borderColor: value === style.value ? 'primary.main' : 'divider', bgcolor: value === style.value ? 'action.selected' : 'background.paper', px: 1.5, py: 1 }}>
        <FormControlLabel value={style.value} control={<Radio size="small" />} sx={{ m: 0, alignItems: 'flex-start', width: '100%', '& .MuiFormControlLabel-label': { py: .5 } }} label={<Box><Typography variant="body2" sx={{ fontWeight: 700 }}>{style.label}</Typography><Typography variant="caption" color="text.secondary">{style.description}</Typography></Box>} />
      </Paper>)}
    </RadioGroup>
    <Box component="details" sx={{ mt: 1.5 }}>
      <Typography component="summary" variant="body2" sx={{ cursor: 'pointer', minHeight: 44, display: 'list-item', alignContent: 'center' }}>Lihat contoh gaya jawaban</Typography>
      <Paper variant="outlined" sx={{ p: 1.5, mt: 1 }}><Typography variant="body2" sx={{ whiteSpace: 'pre-line' }}>{RESPONSE_STYLES.find(style => style.value === value)?.example}</Typography><Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>Contoh ilustrasi. Jawaban nyata mengikuti pengetahuan bisnis Anda.</Typography></Paper>
    </Box>
    <Typography variant="caption" color="text.secondary">Batas ini bukan target panjang. Sapaan dan satu fakta sederhana tetap pendek. Permintaan pelanggan untuk lebih singkat atau rinci didahulukan.</Typography>
  </FormControl>;
}
