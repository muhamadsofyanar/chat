// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import type { ReactNode } from 'react';
import { Box, Card, Link, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import ThemeToggle from './ThemeToggle';
import AppFooter from './AppFooter';
import logo from '../../assets/logo-chatloop-1.png';

// Single-card layout adapted from the official MUI Sign-in template (MIT).
export default function AuthLayout({ title, subtitle, children }: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return <Box component="main" sx={{ minHeight: '100svh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
    <Box sx={{ display: 'flex', justifyContent: 'flex-end', p: 2 }}><ThemeToggle /></Box>
    <Stack sx={{ flex: 1, justifyContent: 'center', alignItems: 'center', px: 2, pb: { xs: 4, sm: 8 } }}>
      <Card variant="outlined" sx={{ width: '100%', maxWidth: 420, p: { xs: 3, sm: 4 }, boxShadow: 1 }}>
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 3.5 }}>
          <Box component="img" src={logo} alt="" sx={{ width: 32, height: 32, objectFit: 'contain' }} />
          <Typography sx={{ fontSize: 17, fontWeight: 600, letterSpacing: '-.025em' }}>ChatLoop</Typography>
        </Stack>
        <Typography component="h1" variant="h4" sx={{ mb: .75 }}>{title}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>{subtitle}</Typography>
        {children}
      </Card>
      <Stack direction="row" spacing={2.5} sx={{ justifyContent: 'center', mt: 3, mb: .5 }}>
        <Link component={RouterLink} to="/privacy" variant="caption" underline="hover" sx={{ color: 'text.secondary' }}>Privasi</Link>
        <Link component={RouterLink} to="/terms" variant="caption" underline="hover" sx={{ color: 'text.secondary' }}>Ketentuan</Link>
      </Stack>
      <AppFooter />
    </Stack>
  </Box>;
}
