// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box } from '@mui/material';

export function WorkspaceBrand({ compact = false }: { compact?: boolean }) {
  return <Box component="span" sx={{
    display: 'inline-flex', flexDirection: 'column', alignItems: compact ? 'center' : 'flex-start',
    whiteSpace: 'nowrap', gap: .125, color: 'text.primary',
  }}>
    <Box component="span" sx={{
      fontSize: compact ? 14 : { xs: 21, sm: 23 }, fontWeight: 500, lineHeight: 1.1, letterSpacing: '-.025em',
      '@media (max-width: 359px)': { fontSize: 19 },
    }}>ChatLoop</Box>
    <Box component="span" sx={{
      fontSize: compact ? 9.5 : 12, fontWeight: 400, lineHeight: 1.2, color: 'text.secondary',
      letterSpacing: compact ? '-.025em' : 0,
      '@media (max-width: 359px)': { fontSize: 11 },
    }}>by NgertiKode.id</Box>
  </Box>;
}
