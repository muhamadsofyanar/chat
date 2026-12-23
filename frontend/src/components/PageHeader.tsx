// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, Typography } from '@mui/material';

// Header ringkas untuk halaman dashboard — hierarki tipografi konsisten.
export default function PageHeader({ title, subtitle, action, dense = false, compactMobile = false }: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  dense?: boolean;
  compactMobile?: boolean;
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: { xs: compactMobile ? 'row' : 'column', sm: 'row' },
        alignItems: { xs: compactMobile ? 'center' : 'stretch', sm: compactMobile && !subtitle ? 'center' : 'flex-start' },
        justifyContent: 'space-between',
        gap: compactMobile ? 1 : 2, flexWrap: 'wrap',
        mb: dense ? 2 : 3,
        pb: 0.25,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography
          variant="h4"
          component="h1"
          sx={{
            fontWeight: 400,
            fontSize: { xs: 24, md: 28 },
            letterSpacing: '-0.01em',
            lineHeight: 1.2,
            color: 'text.primary',
          }}
        >
          {title}
        </Typography>
        {subtitle && (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ display: { xs: compactMobile ? 'none' : 'block', sm: 'block' }, mt: 0.75, maxWidth: 640, lineHeight: 1.5 }}
          >
            {subtitle}
          </Typography>
        )}
      </Box>
      {action && (
        <Box sx={{ minWidth: 0, maxWidth: '100%', width: { xs: compactMobile ? 'auto' : '100%', sm: 'auto' }, display: 'flex', justifyContent: { xs: 'flex-start', sm: 'flex-end' }, gap: 1, flexWrap: 'wrap' }}>
          {action}
        </Box>
      )}
    </Box>
  );
}
