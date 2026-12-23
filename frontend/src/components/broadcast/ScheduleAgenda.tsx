// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, Button, Chip, Stack, Typography } from '@mui/material';
import AttachmentIcon from '@mui/icons-material/AttachFileRounded';
import DetailsIcon from '@mui/icons-material/VisibilityOutlined';
import type { ScheduledMessage } from '../../types';
import { windowTime } from './scheduleDraft';
import { scheduledTime, scheduleTitle, STATUS_COLOR, STATUS_LABEL } from './calendar';

export default function ScheduleAgenda({ items, onResult, onCancel }: {
  items: ScheduledMessage[];
  onResult: (id: number) => void;
  onCancel: (item: ScheduledMessage) => void;
}) {
  return <Stack component="ul" sx={{ p: 0, m: 0, listStyle: 'none', '& li + li': { borderTop: '1px solid', borderColor: 'divider' } }}>
    {items.map(item => {
      const color = STATUS_COLOR[item.status] || 'default';
      return <Stack component="li" direction="row" key={item.id} sx={{ gap: 1.5, py: 2, minWidth: 0 }}>
        <Box aria-hidden sx={{ width: 4, flexShrink: 0, borderRadius: '8px', bgcolor: color === 'default' ? 'text.disabled' : color + '.main' }} />
        <Box sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
            <Typography sx={{ fontWeight: 500, fontSize: 17, fontVariantNumeric: 'tabular-nums' }}>{scheduledTime(item)}</Typography>
            <Chip size="small" variant="outlined" color={color} label={STATUS_LABEL[item.status] || item.status} />
            <Typography variant="body2" color="text.secondary">{item.recipient_count} {item.target_type === 'group' ? 'grup' : 'nomor'}</Typography>
            {item.risk_level === 'high' && <Chip size="small" label="Perlu perhatian" color="warning" variant="outlined" />}
          </Stack>
          <Typography variant="body2" sx={{ mt: 1, mb: .5, whiteSpace: 'pre-wrap', maxHeight: 150, overflowY: 'auto' }}>{scheduleTitle(item)}</Typography>
          {item.media_type && <Stack direction="row" sx={{ alignItems: 'center', gap: .5, color: 'text.secondary', mb: .5 }}>
            <AttachmentIcon sx={{ fontSize: 16 }} />
            <Typography variant="caption">{item.file_name || 'Lampiran'}</Typography>
          </Stack>}
          {item.start_by && ['scheduled', 'interrupted', 'resuming', 'wa_restricted'].includes(item.status) &&
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{item.status === 'scheduled' ? 'Mulai' : 'Lanjutkan'} sebelum {windowTime(item.start_by)}</Typography>}
          {item.send_until && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>Batas akhir {windowTime(item.send_until)}</Typography>}
          {(item.error || item.status === 'expired') && <Typography variant="body2" sx={{ mt: .5 }} color="text.secondary">
            {item.error || 'Batas waktu pengiriman terlewat.'}
          </Typography>}
          {(!!item.broadcast_id || item.status === 'scheduled') && <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', mt: 1, '& button': { minHeight: 40 } }}>
            {!!item.broadcast_id && <Button size="small" variant="outlined" startIcon={<DetailsIcon />}
              onClick={() => item.broadcast_id && onResult(item.broadcast_id)}>Lihat Hasil</Button>}
            {item.status === 'scheduled' && <Button color="error" size="small" onClick={() => onCancel(item)}>Batalkan</Button>}
          </Stack>}
        </Box>
      </Stack>;
    })}
  </Stack>;
}
