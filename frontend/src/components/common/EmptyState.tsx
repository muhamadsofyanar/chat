// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Typography, Button, Paper } from '@mui/material';
import type { ReactNode } from 'react';
import WorkspaceIllustration, { type IllustrationKind } from './WorkspaceIllustration';

interface EmptyStateProps {
  icon?: ReactNode;
  illustration?: IllustrationKind;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export default function EmptyState({ icon, illustration, title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <Paper variant="outlined" className="workspace-enter"
      sx={{ px: { xs: 2, sm: 3 }, py: { xs: 3, md: 4 }, textAlign: 'center', bgcolor: 'background.paper', borderRadius: '16px' }}>
      <WorkspaceIllustration kind={illustration ?? 'knowledge'}>{illustration ? null : icon}</WorkspaceIllustration>
      <Typography component="h2" sx={{ fontSize: { xs: 18, md: 20 }, fontWeight: 500, mt: 1.5, mb: .75 }}>
        {title}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 400, mx: 'auto', lineHeight: 1.5 }}>
        {description}
      </Typography>
      {actionLabel && onAction && (
        <Button variant="contained" onClick={onAction} sx={{ mt: 2.5 }}>{actionLabel}</Button>
      )}
    </Paper>
  );
}
