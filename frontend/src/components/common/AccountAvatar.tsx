// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Avatar, Box } from '@mui/material';

export default function AccountAvatar({ name, compact = false, small = false }: { name: string; compact?: boolean; small?: boolean }) {
  return <Box aria-hidden sx={{
    borderRadius: '50%', flexShrink: 0, width: small ? 52 : compact ? { xs: 54, sm: 86 } : 86, aspectRatio: '1',
    p: '3px', background: 'conic-gradient(from -40deg, #4285f4 0 29%, #34a853 29% 51%, #fbbc04 51% 73%, #ea4335 73% 100%)',
  }}>
    <Avatar sx={{
      width: '100%', height: '100%', bgcolor: '#00796b', color: '#fff', fontWeight: 500,
      border: '3px solid var(--color-surface-muted)', fontSize: small ? 20 : compact ? { xs: 21, sm: 34 } : 34,
    }}>{Array.from(name.trim())[0]?.toUpperCase()}</Avatar>
  </Box>;
}
