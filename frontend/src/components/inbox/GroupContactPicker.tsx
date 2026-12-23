// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Avatar, Box, ButtonBase, Chip, IconButton, InputBase, LinearProgress, Stack, Tooltip, Typography, alpha, useTheme } from '@mui/material';
import { useVirtualizer } from '@tanstack/react-virtual';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import CircleOutlined from '@mui/icons-material/CircleOutlined';
import RefreshRounded from '@mui/icons-material/RefreshRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import { workspaceColors } from '../../theme/workspace';
import { avatarColor, contactInitial, displayNumber, searchDirectory, type Entry } from './contactDirectory';

const maxParticipants = 256;

export default function GroupContactPicker({ contacts, selected, onChange, fetching, refresh, emptyText }: {
  contacts: Entry[];
  selected: Entry[];
  onChange: (numbers: string[]) => void;
  fetching: boolean;
  refresh: () => void;
  emptyText: string;
}) {
  const c = workspaceColors(useTheme().palette.mode);
  const listId = useId();
  const scroll = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('');
  const matches = useMemo(() => searchDirectory(contacts, query, 'Semua'), [contacts, query]);
  const index = active ? matches.findIndex(row => row.number === active) : -1;
  const picked = new Set(selected.map(row => row.number));
  const full = picked.size >= maxParticipants;
  const chipLabel = (row: Entry) => {
    if (!row.name) return displayNumber(row.number);
    return selected.some(other => other.number !== row.number && other.name === row.name)
      ? row.name + ' · ' + displayNumber(row.number) : row.name;
  };
  // eslint-disable-next-line react-hooks/incompatible-library
  const list = useVirtualizer({
    count: matches.length, getScrollElement: () => scroll.current, estimateSize: () => 58,
    overscan: 5, getItemKey: i => matches[i].number,
  });
  const toggle = (number: string) => {
    if (picked.has(number)) onChange([...picked].filter(n => n !== number));
    else if (!full) onChange([...picked, number]);
  };
  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || !matches.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (index >= 0) toggle(matches[index].number);
      else if (query.trim() && matches.length === 1) toggle(matches[0].number);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const next = event.key === 'ArrowDown' ? Math.min(index + 1, matches.length - 1) : Math.max(index - 1, 0);
    setActive(matches[next].number);
    list.scrollToIndex(next, { align: 'auto' });
  }

  return <Box sx={{ minWidth: 0 }}>
    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
      <Typography sx={{ fontSize: 14, fontWeight: 500 }}>Kontak WhatsApp</Typography>
      <Typography role="status" sx={{ fontSize: 12.5, color: picked.size ? c.primary : c.secondary }}>
        {picked.size ? picked.size + ' dipilih' : matches.length.toLocaleString('id-ID') + (query.trim() ? ' hasil' : ' kontak')}
      </Typography>
    </Stack>
    {!!picked.size && <Stack direction="row" sx={{ gap: .75, flexWrap: 'wrap', maxHeight: 76, overflowY: 'auto', mb: 1.25, scrollbarWidth: 'thin' }}>
      {selected.map(row => <Chip key={row.number} label={chipLabel(row)}
        title={[row.name, displayNumber(row.number)].filter(Boolean).join(' · ')} onDelete={() => toggle(row.number)}
        sx={{ maxWidth: '100%', height: 32, bgcolor: c.selected, color: c.onSelected, '& .MuiChip-deleteIcon': { color: 'inherit', opacity: .72 } }} />)}
    </Stack>}
    {full && <Typography variant="caption">Maksimal {maxParticipants} kontak sekali pilih.</Typography>}
    <Stack direction="row" sx={{ alignItems: 'center', height: 46, pl: 1.75, pr: .5, gap: 1.25, borderRadius: '24px',
      bgcolor: c.search, color: c.secondary, '&:focus-within': { boxShadow: 'inset 0 0 0 2px ' + c.primary } }}>
      <SearchRounded sx={{ fontSize: 21 }} />
      <InputBase fullWidth type="search" placeholder="Cari nama atau nomor" value={query} sx={{ fontSize: 14, minWidth: 0 }}
        inputProps={{ role: 'combobox', 'aria-label': 'Cari kontak WhatsApp', 'aria-controls': listId, 'aria-expanded': true,
          'aria-activedescendant': index >= 0 ? listId + '-' + active : undefined, 'aria-autocomplete': 'list', autoComplete: 'off' }}
        onChange={e => { setQuery(e.target.value); setActive(''); scroll.current?.scrollTo({ top: 0 }); }} onKeyDown={navigate} />
      <Tooltip title="Muat ulang kontak WhatsApp">
        <span style={{ display: 'inline-flex' }}><IconButton aria-label="Muat ulang kontak WhatsApp" disabled={fetching} onClick={refresh} sx={{ color: c.secondary }}>
          <RefreshRounded fontSize="small" />
        </IconButton></span>
      </Tooltip>
    </Stack>
    <Box sx={{ height: 8, pt: .5 }}>{fetching && <LinearProgress sx={{ height: 2 }} />}</Box>
    <Box ref={scroll} id={listId} role="listbox" aria-label="Kontak WhatsApp" aria-multiselectable="true" aria-busy={fetching}
      sx={{ height: 'clamp(174px, 35dvh, 290px)', overflowY: 'auto', scrollbarWidth: 'thin', overscrollBehavior: 'contain' }}>
      <Box sx={{ height: list.getTotalSize(), position: 'relative' }}>
        {list.getVirtualItems().map(item => {
          const row = matches[item.index];
          const number = displayNumber(row.number);
          const color = avatarColor(row.number);
          const checked = picked.has(row.number);
          return <ButtonBase key={row.number} id={listId + '-' + row.number} role="option" tabIndex={-1}
            aria-selected={checked} aria-setsize={matches.length} aria-posinset={item.index + 1} disabled={full && !checked}
            onMouseDown={e => e.preventDefault()} onClick={() => toggle(row.number)}
            sx={{ position: 'absolute', top: 0, left: 0, transform: 'translateY(' + item.start + 'px)', width: '100%',
              height: item.size - 2, gap: 1.5, px: 1.25, textAlign: 'left', borderRadius: '14px', justifyContent: 'flex-start',
              bgcolor: checked ? alpha(c.primary, .12) : 'transparent', '&:hover': { bgcolor: checked ? alpha(c.primary, .17) : c.hover },
              boxShadow: item.index === index ? 'inset 0 0 0 2px ' + c.primary : 'none', '&.Mui-disabled': { opacity: .5 } }}>
            <Avatar aria-hidden sx={{ width: 36, height: 36, fontSize: 16, fontWeight: 500, bgcolor: alpha(color, .25), color: theme => theme.palette.mode === 'dark' ? color : c.text }}>
              {contactInitial(row.name) || '#'}
            </Avatar>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography noWrap title={row.name} sx={{ fontSize: 14, fontWeight: 500 }}>{row.name || number}</Typography>
              {row.name && <Typography noWrap sx={{ fontSize: 12.5, color: c.secondary }}>{number}</Typography>}
            </Box>
            {checked ? <CheckCircleRounded sx={{ color: c.primary, fontSize: 22 }} /> : <CircleOutlined sx={{ color: c.secondary, fontSize: 21 }} />}
          </ButtonBase>;
        })}
      </Box>
      {!matches.length && <Typography role="status" sx={{ color: c.secondary, p: 3, textAlign: 'center', fontSize: 14 }}>
        {fetching ? 'Memuat kontak…' : !contacts.length ? emptyText : 'Kontak tidak ditemukan.'}
      </Typography>}
    </Box>
  </Box>;
}
