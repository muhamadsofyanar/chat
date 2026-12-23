// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Box, Chip, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { ENDPOINTS } from './reference';

// Available even if the optional interactive documentation asset is missing.
export default function ApiReferenceFallback() {
  const [id, setId] = useState(ENDPOINTS[0].id);
  const endpoint = ENDPOINTS.find(item => item.id === id) || ENDPOINTS[0];
  const example = (label: string, value: unknown) => <Box>
    <Typography variant="caption" color="text.secondary">{label}</Typography>
    <Box component="pre" sx={{ m: 0, mt: 0.75, p: 2, bgcolor: 'action.hover', borderRadius: 1, overflowX: 'auto', fontSize: 12, lineHeight: 1.7 }}>{JSON.stringify(value, null, 2)}</Box>
  </Box>;
  return <Stack spacing={2} sx={{ p: { xs: 2, sm: 3 } }} aria-label="Referensi API ringkas">
    <TextField select size="small" label="Pilih endpoint" value={id} onChange={event => setId(event.target.value)}>
      {ENDPOINTS.map(item => <MenuItem key={item.id} value={item.id}>{item.method} {item.path} · {item.title}</MenuItem>)}
    </TextField>
    <Box>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}><Chip label={endpoint.method} size="small" variant="outlined" /><Typography component="code" sx={{ fontSize: 13, overflowWrap: 'anywhere' }}>{endpoint.path}</Typography></Stack>
      <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>{endpoint.title}</Typography>
      <Typography variant="body2" color="text.secondary">{endpoint.description}</Typography>
    </Box>
    <Typography variant="body2" sx={{ '& code': { display: 'inline', overflowWrap: 'anywhere' } }}>Gunakan Base URL di tab Akses dan header <code>Authorization: Bearer &lt;API_KEY&gt;</code>.</Typography>
    {endpoint.query?.length ? <Typography variant="body2">Parameter query: {endpoint.query.join(', ')}.</Typography> : null}
    {endpoint.notes?.map(note => <Typography key={note} variant="body2" color="text.secondary">{note}</Typography>)}
    {endpoint.body && example('Contoh body JSON', endpoint.body)}
    {example(endpoint.responseType === 'binary' ? 'Respons file' : 'Contoh respons', endpoint.response)}
  </Stack>;
}
