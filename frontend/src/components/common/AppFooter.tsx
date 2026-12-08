// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Box, Link, Typography } from '@mui/material';

export default function AppFooter() {
  return <Box component="footer" sx={{ py: 1, px: 2, textAlign: 'center', flexShrink: 0 }}>
    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
      © {new Date().getFullYear()} <Link href="https://ngertikode.id" target="_blank" rel="noopener noreferrer" color="inherit" underline="hover">NgertiKode.id</Link>
    </Typography>
  </Box>;
}
