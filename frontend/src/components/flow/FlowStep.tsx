// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { ReactNode } from 'react';
import { Box, Paper, Stack, Typography } from '@mui/material';

export default function FlowStep({ step, title, action, children }: {
  step: number; title: string; action?: ReactNode; children: ReactNode;
}) {
  return <Paper variant="outlined" sx={{ p: { xs: 1.75, sm: 2.5 }, minWidth: 0 }}>
    <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 2, justifyContent: 'space-between' }}>
      <Typography component="h2" variant="subtitle1" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, fontSize: { sm: 17 } }}>
        <Box component="span" sx={{ display: 'grid', placeItems: 'center', width: 28, height: 28, borderRadius: '50%',
          fontSize: 14, fontWeight: 500, bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)' }}>{step}</Box>
        {title}
      </Typography>
      {action}
    </Stack>
    {children}
  </Paper>;
}
