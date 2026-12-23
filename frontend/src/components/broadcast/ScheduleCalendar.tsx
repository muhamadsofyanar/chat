// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, ButtonBase, Paper, Stack, Typography } from '@mui/material';
import type { ScheduledMessage } from '../../types';
import { asDate, DOW, monthDays, scheduleTitle, scheduledTime, shortDate, STATUS_LABEL } from './calendar';

interface Props {
  selected: string;
  today: string;
  days: Record<string, ScheduledMessage[]>;
  onOpen: (key: string) => void;
}

const narrow = '@container month (max-width: 660px)';
const appointments = {
  scheduled: { light: ['#d3e3fd', '#0842a0'], dark: ['#0842a0', '#d3e3fd'] },
  done: { light: ['#c4eed0', '#0a522b'], dark: ['#164b35', '#a8efc6'] },
  paused: { light: ['#feefc3', '#794606'], dark: ['#64400b', '#ffe29a'] },
  error: { light: ['#fce8e6', '#a50e0e'], dark: ['#752b26', '#ffd8d4'] },
  cancelled: { light: ['#eff1f3', '#5f6368'], dark: ['#3c4043', '#c4c7c5'] },
};
const palette = (status: string) => {
  if (status === 'done') return appointments.done;
  if (status === 'failed' || status === 'interrupted') return appointments.error;
  if (status === 'expired' || status === 'wa_restricted') return appointments.paused;
  if (status === 'cancelled') return appointments.cancelled;
  return appointments.scheduled;
};

export default function ScheduleCalendar({ selected, today, days, onOpen }: Props) {
  const current = asDate(selected);
  const dates = monthDays(current.getFullYear(), current.getMonth());
  return <Paper component="section" aria-label="Kalender pengiriman" variant="outlined" sx={{
    borderRadius: '20px', overflow: 'hidden', containerName: 'month', containerType: 'inline-size',
    display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0,1fr))',
  }}>
    {DOW.map(day => <Typography key={day} component="div" align="center" variant="caption" color="text.secondary"
      sx={{ py: 1.25, fontWeight: 500, bgcolor: 'var(--color-surface-muted)', [narrow]: { py: 1 } }}>{day}</Typography>)}
    {dates.map((key, i) => {
      const items = days[key] || [];
      const isToday = key === today, isSelected = key === selected;
      const outside = key.slice(0, 7) !== selected.slice(0, 7);
      const day = Number(key.slice(-2));
      const heading = shortDate(key);
      const summary = items.slice(0, 4).map(s => scheduledTime(s) + ' · ' + (STATUS_LABEL[s.status] || s.status) + ' · ' + scheduleTitle(s).slice(0, 65));
      return <ButtonBase key={key} aria-haspopup="dialog" aria-label={heading} aria-pressed={isSelected}
        aria-current={isToday ? 'date' : undefined}
        aria-description={items.length ? items.length + ' jadwal. ' + summary.join('. ') : key < today ? 'Belum ada jadwal' : 'Buat jadwal Blast'}
        title={[heading, ...summary].join('\n')} onClick={() => onOpen(key)}
        sx={{
          minWidth: 0, height: 'clamp(94px, 12vh, 144px)', display: 'flex', flexDirection: 'column', alignItems: 'stretch',
          justifyContent: 'flex-start', gap: .375, p: .625, borderTop: '1px solid', borderLeft: i % 7 ? '1px solid' : 0,
          borderColor: 'divider', bgcolor: isSelected ? 'action.selected' : outside ? 'var(--color-surface-muted)' : 'background.paper',
          color: outside ? 'text.secondary' : 'text.primary',
          '&:hover': { bgcolor: 'var(--workspace-hover)' },
          '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: '-2px' },
          [narrow]: { height: 'clamp(60px, 9vh, 86px)', gap: .75, px: 0, py: .875 },
        }}>
        <Box component="span" sx={{
          alignSelf: 'center', display: 'grid', placeItems: 'center', width: 28, height: 28, flexShrink: 0,
          fontSize: 13, fontWeight: isToday || isSelected ? 600 : 400, borderRadius: '50%', fontVariantNumeric: 'tabular-nums',
          bgcolor: isToday ? 'primary.main' : undefined, color: isToday ? 'primary.contrastText' : isSelected ? 'primary.main' : 'inherit',
          border: isSelected && !isToday ? '1px solid currentColor' : 0,
          [narrow]: { width: 26, height: 26 },
        }}>{day}</Box>
        {!!items.length && <>
          <Stack aria-hidden sx={{ minWidth: 0, gap: .375, [narrow]: { display: 'none' } }}>
            {items.slice(0, items.length > 2 ? 1 : 2).map(item => {
              const colors = palette(item.status);
              return <Box component="span" key={item.id} sx={theme => {
                const [backgroundColor, color] = colors[theme.palette.mode];
                return { display: 'block', textAlign: 'left', borderRadius: '6px', backgroundColor, color, fontSize: 12, fontWeight: 500,
                  lineHeight: '22px', px: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
                  textDecoration: item.status === 'cancelled' ? 'line-through' : 'none' };
              }}>{scheduledTime(item)} · {scheduleTitle(item)}</Box>;
            })}
            {items.length > 2 && <Typography variant="caption" color="text.secondary" sx={{ px: 1, textAlign: 'left', lineHeight: '20px', fontWeight: 500 }}>
              +{items.length - 1} lagi
            </Typography>}
          </Stack>
          <Stack aria-hidden direction="row" sx={{ justifyContent: 'center', alignItems: 'center', gap: .375, display: 'none', [narrow]: { display: 'flex' } }}>
            {items.length > 3 ? <Typography component="span" variant="caption" color="primary" sx={{ fontWeight: 600 }}>{items.length}</Typography> :
              items.map(item => <Box component="span" key={item.id} sx={theme => ({ width: 6, height: 6, borderRadius: '50%',
                bgcolor: palette(item.status)[theme.palette.mode][1] })} />)}
          </Stack>
        </>}
      </ButtonBase>;
    })}
  </Paper>;
}
