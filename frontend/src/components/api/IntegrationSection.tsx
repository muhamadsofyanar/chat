// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { ReactNode } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Box, Typography } from '@mui/material';
import ExpandIcon from '@mui/icons-material/ExpandMoreRounded';

export default function IntegrationSection({ id, icon, title, hint, children, open, disabled }: {
  id: string; icon: ReactNode; title: string; hint?: string; children: ReactNode; open?: boolean; disabled?: boolean;
}) {
  return <Accordion defaultExpanded={open} disabled={disabled} slotProps={{ transition: { unmountOnExit: true } }}
    sx={{ minWidth: 0, overflow: 'hidden', '&.Mui-disabled': { bgcolor: 'background.paper' } }}>
    <AccordionSummary id={id} aria-controls={id + '-content'} expandIcon={<ExpandIcon />}
      sx={{ px: { xs: 2, sm: 3 }, minHeight: 72, '&.Mui-disabled': { opacity: 1, '& .MuiAccordionSummary-expandIconWrapper': { display: 'none' } },
        '& .MuiAccordionSummary-content': { gap: 2, alignItems: 'center', mr: 1 }, '&:hover': { bgcolor: 'var(--workspace-hover)' } }}>
      <Box component="span" sx={{ display: 'inline-flex', color: 'text.secondary', '& svg': { fontSize: 22 } }}>{icon}</Box>
      <Box component="span">
        <Typography component="span" variant="subtitle1" sx={{ display: 'block' }}>{title}</Typography>
        {hint && <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block', fontSize: 13 }}>{hint}</Typography>}
      </Box>
    </AccordionSummary>
    <AccordionDetails sx={{ px: { xs: 2, sm: 3 }, pt: 1, pb: 2.5, minWidth: 0 }}>{children}</AccordionDetails>
  </Accordion>;
}
