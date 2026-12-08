// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Chip, Popover, Stack, Typography } from '@mui/material';

export default function MessageVariablePopover({ anchor, variables, onSelect, onClose }: {
  anchor: HTMLElement; variables: string[]; onSelect: (key: string) => void; onClose: () => void;
}) {
  return <Popover open anchorEl={anchor} onClose={onClose} disableRestoreFocus
    anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}
    slotProps={{ paper: { role: 'dialog', 'aria-label': 'Variabel pesan', sx: { p: 2, width: 340, maxWidth: 'calc(100vw - 24px)' } } }}>
    <Stack spacing={1.5}>
      <Typography variant="subtitle2">Variabel pesan</Typography>
      <Typography variant="body2" color="text.secondary">Variabel berasal dari judul kolom data penerima. Klik untuk menyisipkan; nilainya akan mengikuti penerima yang dipilih.</Typography>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: .75 }}>{[...new Set(['nama', 'nomor', ...variables])].map(value => <Chip key={value} label={`{${value}}`} onClick={() => onSelect(value)} size="small" variant="outlined" />)}</Stack>
      <Typography variant="caption" color="text.secondary">Untuk menambah variabel, tambahkan kolom pada file CSV/Excel. Contoh: kolom Tagihan menjadi {'{tagihan}'}.</Typography>
    </Stack>
  </Popover>;
}
