// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, Button, Chip, Stack, Tooltip, Typography } from '@mui/material';
import EventAvailableIcon from '@mui/icons-material/EventAvailableOutlined';
import type { CrmSegment, SavedContact } from '../../types';
import WhatsAppText from '../inbox/WhatsAppText';
import { followUpDate } from '../../followUpTasks';

const priorities: { value: Exclude<CrmSegment, ''>; label: string; description: string }[] = [
  { value: 'due', label: 'Jatuh tempo', description: 'Kontak dengan pengingat yang waktunya sudah tiba dan belum selesai. Periksa juga status pengirimannya.' },
  { value: 'unplanned', label: 'Prospek tanpa pengingat', description: 'Prospek Warm atau Hot yang belum memiliki tindak lanjut terbuka.' },
  { value: 'inactive', label: 'Tidak aktif 7 hari', description: 'Kontak yang pernah chat, tetapi tidak memiliki percakapan selama 7 hari terakhir.' },
];

export function ActivePriority({ segment, onClear }: { segment: CrmSegment; onClear: () => void }) {
  const item = priorities.find(priority => priority.value === segment);
  return item ? <Chip color="primary" label={item.label} onDelete={onClear} /> : null;
}

export function ContactPriorities({ counts, active, onPick, disabled }: {
  counts?: Record<Exclude<CrmSegment, ''>, number>;
  active: CrmSegment;
  onPick: (segment: CrmSegment) => void;
  disabled: boolean;
}) {
  return (
    <Box component="section" aria-label="Prioritas tindak lanjut" sx={{ mt: 2 }}>
      <Stack direction="row" sx={{ alignItems: 'baseline', gap: 1, flexWrap: 'wrap', mb: 1 }}>
        <Typography sx={{ fontSize: 13, fontWeight: 600 }}>Prioritas tindak lanjut</Typography>
        <Typography variant="caption" color="text.secondary">Jumlah kontak mengikuti pencarian, tag, dan status.</Typography>
      </Stack>
      <Box sx={{ display: 'grid', gap: 1, '@container crm-contacts (min-width: 690px)': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' } }}>
        {priorities.map(item => (
          <Tooltip key={item.value} title={item.description} arrow>
            <span>
              <Button fullWidth variant="outlined" disabled={disabled || !counts} aria-pressed={active === item.value}
                onClick={() => onPick(active === item.value ? '' : item.value)}
                sx={{ justifyContent: 'space-between', gap: 1, height: '100%', minHeight: 44, borderRadius: '12px', textAlign: 'left', fontSize: 13, px: 1.5,
                  color: active === item.value ? 'primary.dark' : 'text.secondary',
                  bgcolor: active === item.value ? 'action.selected' : 'background.paper',
                  borderColor: active === item.value ? 'primary.main' : 'divider',
                  '&.Mui-disabled': { color: 'text.secondary', borderColor: 'divider' } }}>
                {item.label}
                <Chip component="span" size="small" label={counts ? counts[item.value] : '—'}
                  sx={{ height: 22, fontWeight: 600, fontVariantNumeric: 'tabular-nums', flexShrink: 0, bgcolor: 'action.hover' }} />
              </Button>
            </span>
          </Tooltip>
        ))}
      </Box>
      {active && <Typography role="status" variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
        {priorities.find(item => item.value === active)?.description}
      </Typography>}
    </Box>
  );
}

export function ContactFollowUp({ contact, serverNow, onOpen, disabled }: {
  contact: SavedContact;
  serverNow?: string;
  onOpen: () => void;
  disabled?: boolean;
}) {
  const task = contact.next_follow_up;
  const due = !!task && !!serverNow && new Date(task.due_at).getTime() <= new Date(serverNow).getTime();
  const status = task?.status === 'uncertain' ? 'Periksa pengiriman' : task?.status === 'sending' ? 'Sedang mengirim' : due ? 'Jatuh tempo' : 'Terjadwal';
  return (
    <Box sx={{ minWidth: 0, mt: 0.75 }}>
      <Button size="small" startIcon={<EventAvailableIcon sx={{ fontSize: 16 }} />} onClick={onOpen} disabled={disabled}
        aria-label={`${task ? 'Tinjau follow-up' : 'Buat pengingat'} ${contact.name || contact.number}`}
        sx={{ minHeight: 36, px: 0.75, ml: -0.75, justifyContent: 'flex-start', textAlign: 'left', fontSize: 12, color: due || task?.status === 'uncertain' ? 'warning.dark' : 'primary.main' }}>
        {task ? status : 'Buat pengingat'}
      </Button>
      {task && <>
        <Typography variant="caption" sx={{ display: 'block', fontSize: 11 }}>{followUpDate(task.due_at)}</Typography>
        <Typography title={task.reason} variant="caption" color="text.secondary" noWrap sx={{ display: 'block', maxWidth: '100%', fontSize: 11 }}>
          <WhatsAppText text={task.reason} />
        </Typography>
      </>}
    </Box>
  );
}
