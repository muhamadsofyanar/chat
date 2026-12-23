// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { ReactNode } from 'react';
import { Box, Card, Link, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import ThemeToggle from './ThemeToggle';
import AppFooter from './AppFooter';
import logo from '../../assets/logo-chatloop-1.png';

const loginCard = {
  maxWidth: 448, p: { xs: 3, sm: 4.5 }, borderRadius: { xs: '20px', sm: '24px' },
  '@media (max-width: 384px)': { px: 2.5 },
  '@media (max-height: 600px)': { py: 2 },
};

// Single-card layout adapted from the official MUI Sign-in template (MIT).
export default function AuthLayout({ title, subtitle, children, login = false }: {
  title: string;
  subtitle: string;
  children: ReactNode;
  login?: boolean;
}) {
  return <Box component="main" lang="id" sx={{ minHeight: '100svh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
    <Box sx={{
      display: 'flex', justifyContent: 'flex-end', p: login ? { xs: 1, sm: 2 } : 2,
      ...(login && { '@media (max-height: 600px)': { py: .5 } }),
    }}>
      <ThemeToggle />
    </Box>
    <Stack sx={{ flex: 1, justifyContent: 'center', alignItems: 'center', px: 2, pb: login ? { xs: 1, sm: 6 } : { xs: 4, sm: 8 } }}>
      <Card variant="outlined" sx={{ width: '100%', ...(login ? loginCard : { maxWidth: 420, p: { xs: 3, sm: 4 }, boxShadow: 1 }) }}>
        {!login && <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 3.5 }}>
          <Box component="img" src={logo} alt="" sx={{ width: 32, height: 32, objectFit: 'contain' }} />
          <Typography sx={{ fontSize: 17, fontWeight: 600, letterSpacing: '-.025em' }}>ChatLoop</Typography>
        </Stack>}
        <Typography component="h1" variant="h4" sx={{ mb: .75 }}>{title}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3, ...(login && { textWrap: 'balance' }) }}>{subtitle}</Typography>
        {children}
      </Card>
      <Stack direction="row" spacing={2.5} sx={{
        justifyContent: 'center', mt: login ? 1 : 3, mb: login ? 0 : .5,
        ...(login && { '& a': { display: 'inline-flex', alignItems: 'center', minHeight: 40, fontSize: 13 } }),
      }}>
        <Link component={RouterLink} to="/privacy" variant="caption" underline="hover" sx={{ color: 'text.secondary' }}>Privasi</Link>
        <Link component={RouterLink} to="/terms" variant="caption" underline="hover" sx={{ color: 'text.secondary' }}>Ketentuan</Link>
      </Stack>
      <AppFooter />
    </Stack>
  </Box>;
}
