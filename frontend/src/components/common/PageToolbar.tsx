// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import type { ReactNode } from 'react';
import { InputAdornment, Stack, TextField, Typography } from '@mui/material';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';

/** The same accessible search/filter row is used by the saved-message lists. */
export default function PageToolbar({ search, onSearch, placeholder, count, children }: {
  search: string;
  onSearch: (value: string) => void;
  placeholder: string;
  count?: string;
  children?: ReactNode;
}) {
  return <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' }, mb: 2 }}>
    <TextField value={search} onChange={event => onSearch(event.target.value)} placeholder={placeholder} size="small"
      sx={{ width: { xs: '100%', sm: 340 }, maxWidth: '100%' }}
      slotProps={{ htmlInput: { 'aria-label': placeholder }, input: { startAdornment: <InputAdornment position="start"><SearchOutlinedIcon fontSize="small" /></InputAdornment> } }} />
    {children}
    {count && <Typography variant="caption" sx={{ ml: { sm: 'auto !important' }, whiteSpace: 'nowrap' }}>{count}</Typography>}
  </Stack>;
}
