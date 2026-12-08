// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import type { ReactNode } from 'react';
import { Box, Card, CardContent, Stack, Typography, type SxProps, type Theme } from '@mui/material';

/** Shared MUI surface for settings, summaries and list sections. */
export default function SectionCard({ title, description, action, children, flush = false, sx }: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  sx?: SxProps<Theme>;
}) {
  return <Card variant="outlined" sx={sx}>
    {(title || action) && <Stack direction="row" sx={{ px: { xs: 2, sm: 2.5 }, py: 2, gap: 1.5, alignItems: 'flex-start', justifyContent: 'space-between', borderBottom: '1px solid', borderColor: 'divider' }}>
      <Box sx={{ minWidth: 0 }}>
        {title && <Typography component="h2" variant="subtitle1">{title}</Typography>}
        {description && <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{description}</Typography>}
      </Box>
      {action && <Box sx={{ flexShrink: 0 }}>{action}</Box>}
    </Stack>}
    {flush ? children : <CardContent>{children}</CardContent>}
  </Card>;
}
