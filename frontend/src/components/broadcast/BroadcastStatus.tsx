// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Chip } from '@mui/material';
import { STATUS_LABEL } from './presentation';

const STATUS_COLOR: Record<string, 'primary' | 'success' | 'warning' | 'error' | 'default'> = {
  done: 'success', running: 'primary', pending: 'default', failed: 'error', interrupted: 'error',
  expired: 'warning', resuming: 'primary', wa_restricted: 'warning', cancel_requested: 'warning', cancelled: 'default',
};

export default function BroadcastStatus({ status }: { status: string }) {
  return <Chip size="small" color={STATUS_COLOR[status] ?? 'default'} variant="outlined"
    label={STATUS_LABEL[status] ?? status} sx={{ flexShrink: 0, fontWeight: 500, maxWidth: '100%' }} />;
}
