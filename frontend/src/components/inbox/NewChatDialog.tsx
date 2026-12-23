// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Alert, Avatar, Box, Button, ButtonBase, Dialog, IconButton, InputBase, LinearProgress,
  Menu, MenuItem, Stack, Tooltip, Typography, alpha, useTheme } from '@mui/material';
import { useIsFetching } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import ArrowDropDownRounded from '@mui/icons-material/ArrowDropDownRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import RefreshRounded from '@mui/icons-material/RefreshRounded';
import ChatOutlined from '@mui/icons-material/ChatOutlined';
import GroupAddOutlined from '@mui/icons-material/GroupAddOutlined';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import PersonOutlineRounded from '@mui/icons-material/PersonOutlineRounded';
import { useDirectorySource } from './useDirectorySource';
import { isValidPhone, normalizePhone } from '../../services/phone';
import type { Contact } from '../../types';
import { workspaceColors, workspaceFont } from '../../theme/workspace';
import { avatarColor, buildDirectory, contactInitial, displayNumber, searchDirectory, type Source } from './contactDirectory';

export default function NewChatDialog({ agentId, agentName, scope, inbox, allowWhatsApp, inboxError,
  refreshInbox, initialSearch, onOpen, onCreateGroup, onClose }: {
  agentId: number;
  agentName: string;
  scope: string;
  inbox?: Contact[];
  allowWhatsApp: boolean;
  inboxError: boolean;
  refreshInbox: () => void;
  initialSearch: string;
  onOpen: (sender: string, name?: string) => void;
  onCreateGroup?: () => void;
  onClose: () => void;
}) {
  const mode = useTheme().palette.mode;
  const c = workspaceColors(mode);
  const [search, setSearch] = useState(initialSearch);
  const [filter, setFilter] = useState<Source>('Semua');
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [active, setActive] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const crm = useDirectorySource(agentId, scope, false, true);
  const wa = useDirectorySource(agentId, scope, true, allowWhatsApp);
  const source = filter === 'WhatsApp' && !allowWhatsApp ? 'Semua' : filter;
  const sources: Source[] = allowWhatsApp ? ['Semua', 'WhatsApp', 'CRM', 'Inbox'] : ['Semua', 'CRM', 'Inbox'];
  const inboxBusy = useIsFetching({ queryKey: ['contacts', agentId], exact: true }) > 0;
  const busy = crm.isFetching || (allowWhatsApp && wa.isFetching) || inboxBusy;
  const unavailable = [crm.isError && 'CRM', allowWhatsApp && wa.isError && 'WhatsApp', inboxError && 'Inbox'].filter(Boolean);
  const directory = useMemo(() => buildDirectory(allowWhatsApp ? wa.data : undefined, crm.data, inbox),
    [allowWhatsApp, wa.data, crm.data, inbox]);
  const matches = useMemo(() => searchDirectory(directory, search, source), [directory, search, source]);
  const digits = normalizePhone(search);
  const direct = isValidPhone(digits) && matches[0]?.number !== digits;
  const index = active ? matches.findIndex(row => row.number === active) : -1;
  // eslint-disable-next-line react-hooks/incompatible-library
  const list = useVirtualizer({
    count: matches.length, getScrollElement: () => scroll.current,
    estimateSize: () => 64, overscan: 5, getItemKey: i => matches[i].number,
  });

  function resetSelection() {
    setActive('');
    scroll.current?.scrollTo({ top: 0 });
  }
  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (index < 0 && direct) return onOpen(digits);
      const row = matches[index >= 0 ? index : 0];
      if (row && (index >= 0 || search.trim())) onOpen(row.number, row.name);
      return;
    }
    if (!matches.length) return;
    let next: number;
    if (event.key === 'ArrowDown') next = (index + 1) % matches.length;
    else if (event.key === 'ArrowUp') next = index <= 0 ? matches.length - 1 : index - 1;
    else return;
    event.preventDefault();
    setActive(matches[next].number);
    list.scrollToIndex(next, { align: 'auto' });
  }
  const refresh = () => {
    void crm.refetch();
    if (allowWhatsApp) void wa.refetch();
    refreshInbox();
  };
  const pad = { xs: 2, sm: 3 };
  return <Dialog open onClose={onClose} maxWidth={false} aria-labelledby="new-chat-title"
    slotProps={{ paper: { sx: {
      bgcolor: c.surface, color: c.text, backgroundImage: 'none', boxShadow: c.shadow, fontFamily: workspaceFont,
      width: 516, maxWidth: 'calc(100% - 24px)', m: 1.5, borderRadius: '28px', overflow: 'hidden',
      height: 'min(664px, calc(100dvh - 32px))', maxHeight: 'calc(100dvh - 24px)',
      '& .MuiIconButton-root': { color: c.secondary }, '& .MuiIconButton-root:hover': { bgcolor: c.hover },
    } } }}>
    <Stack direction="row" sx={{ alignItems: 'center', pl: pad, pr: { xs: 1, sm: 2 }, pt: 2.5, pb: 2, gap: .25 }}>
      <Avatar sx={{ bgcolor: c.selected, color: c.onSelected, mr: 1.25, width: 42, height: 42 }}><ChatOutlined sx={{ fontSize: 21 }} /></Avatar>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="h2" id="new-chat-title" sx={{ fontFamily: workspaceFont, fontSize: { xs: 20, sm: 22 }, lineHeight: 1.25 }}>Chat baru</Typography>
        <Typography noWrap sx={{ color: c.secondary, fontSize: 13 }}>{agentName}</Typography>
      </Box>
      <Tooltip title="Muat ulang kontak"><IconButton aria-label="Muat ulang kontak" aria-disabled={busy}
        onClick={() => { if (!busy) refresh(); }}><RefreshRounded /></IconButton></Tooltip>
      <IconButton aria-label="Tutup chat baru" onClick={onClose}><CloseRounded /></IconButton>
    </Stack>
    <Box sx={{ mx: pad }}>
      <InputBase fullWidth autoFocus inputRef={input} value={search} placeholder="Cari nama atau nomor"
        onChange={e => { setSearch(e.target.value); resetSelection(); }} onKeyDown={navigate}
        inputProps={{ 'aria-label': 'Nama atau nomor WhatsApp', maxLength: 120, 'aria-controls': 'chat-directory',
          'aria-autocomplete': 'list', 'aria-activedescendant': index >= 0 ? 'contact-' + active : undefined }}
        startAdornment={<SearchRounded sx={{ color: c.secondary, mr: 1.25 }} />}
        endAdornment={search && <IconButton size="small" aria-label="Hapus pencarian kontak"
          onClick={() => { setSearch(''); resetSelection(); input.current?.focus(); }}><CloseRounded fontSize="small" /></IconButton>}
        sx={{ bgcolor: c.search, borderRadius: 30, pl: 2, pr: 1, height: 46, fontSize: 14.5, color: c.text,
          '&.Mui-focused': { outline: '2px solid ' + c.primary, bgcolor: c.surface }, '& input::placeholder': { color: c.secondary, opacity: 1 } }} />
      {onCreateGroup && !search.trim() && <ButtonBase onClick={onCreateGroup} disabled={!allowWhatsApp} aria-label="Buat grup"
        sx={{ mt: 1.25, width: '100%', borderRadius: '16px', px: 1, py: .75, gap: 1.5, color: c.primary,
          justifyContent: 'flex-start', textAlign: 'left', '&:hover, &:focus-visible': { bgcolor: c.hover },
          '&.Mui-disabled': { color: c.secondary }, '@media (max-height: 510px)': { py: .25, mt: .5 } }}>
        <Avatar sx={{ width: 36, height: 36, bgcolor: c.selected, color: c.onSelected }}><GroupAddOutlined sx={{ fontSize: 21 }} /></Avatar>
        <Box sx={{ flex: 1 }}>
          <Typography sx={{ fontSize: 15, fontWeight: 500 }}>Buat grup</Typography>
          {!allowWhatsApp && <Typography sx={{ fontSize: 12 }}>Hubungkan WhatsApp dulu</Typography>}
        </Box>
        <ChevronRightRounded sx={{ fontSize: 20, color: c.secondary }} />
      </ButtonBase>}
      {direct && <Button onClick={() => onOpen(digits)} startIcon={<ChatOutlined />}
        sx={{ mt: 1.25, px: 1.5, borderRadius: 5, color: c.primary, bgcolor: c.hover, textTransform: 'none' }}>Chat dengan +{digits}</Button>}
      {unavailable.length > 0 && <Alert severity="warning" sx={{ mt: 1, py: 0, fontSize: 12.5 }}>
        {unavailable.join(', ')} belum bisa dimuat. Coba muat ulang kontak.
      </Alert>}
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', my: .875 }}>
        <Button size="small" endIcon={<ArrowDropDownRounded />} onClick={e => setMenu(e.currentTarget)}
          aria-haspopup="menu" aria-expanded={!!menu} sx={{ ml: -1, px: 1, color: c.primary, borderRadius: 5, textTransform: 'none', fontSize: 14 }}>
          {source === 'Semua' ? 'Semua kontak' : source}
        </Button>
        <Menu open={!!menu} anchorEl={menu} onClose={() => setMenu(null)}
          slotProps={{ paper: { sx: { bgcolor: c.surface, boxShadow: c.shadow, borderRadius: '16px', minWidth: 180 } } }}>
          {sources.map(item => <MenuItem key={item} selected={item === source}
            onClick={() => { setFilter(item); setMenu(null); resetSelection(); input.current?.focus(); }}>
            <CheckRounded sx={{ mr: 1, fontSize: 18, color: c.primary, visibility: item === source ? 'visible' : 'hidden' }} />
            {item === 'Semua' ? 'Semua kontak' : item}
          </MenuItem>)}
        </Menu>
        <Typography role="status" sx={{ fontSize: 12.5, color: c.secondary }}>
          {busy && !matches.length ? 'Memuat kontak…' : matches.length.toLocaleString('id-ID') + (search.trim() ? ' hasil' : ' kontak')}
        </Typography>
      </Stack>
    </Box>
    <Box sx={{ position: 'relative', borderTop: '1px solid ' + c.border }}>
      {busy && <LinearProgress aria-label="Memuat kontak" sx={{ position: 'absolute', width: '100%', height: 2 }} />}
    </Box>
    <Box ref={scroll} id="chat-directory" role="listbox" aria-label="Daftar kontak" aria-busy={busy}
      sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', scrollbarWidth: 'thin', mx: .75, mb: 1, px: .5 }}>
      {!matches.length && !busy && !direct && <Stack sx={{ height: '100%', minHeight: 90, alignItems: 'center', justifyContent: 'center', color: c.secondary, gap: 1 }}>
        <SearchRounded /><Typography sx={{ fontSize: 14 }}>{search.trim() ? 'Kontak tidak ditemukan' : 'Belum ada kontak'}</Typography>
        <Typography sx={{ fontSize: 13 }}>Masukkan nomor untuk memulai chat.</Typography>
      </Stack>}
      <Box sx={{ position: 'relative', height: list.getTotalSize() }}>
        {list.getVirtualItems().map(({ index: i, start }) => {
          const row = matches[i];
          const color = avatarColor(row.number);
          const initial = contactInitial(row.name);
          const phone = displayNumber(row.number);
          return <ButtonBase key={row.number} id={'contact-' + row.number} role="option" tabIndex={-1} aria-selected={index === i}
            aria-setsize={matches.length} aria-posinset={i + 1} title={row.name ? row.name + ' · ' + phone : phone}
            onClick={() => onOpen(row.number, row.name)}
            sx={{ position: 'absolute', left: 0, top: 0, transform: 'translateY(' + start + 'px)', justifyContent: 'start', px: { xs: 1, sm: 1.75 },
              height: 64, width: '100%', gap: 1.75, borderRadius: '16px', textAlign: 'left', bgcolor: index === i ? c.selected : 'transparent',
              '&:hover': { bgcolor: c.hover }, '&:hover > svg, &[aria-selected=true] > svg': { opacity: 1 } }}>
            <Avatar sx={{ bgcolor: alpha(color, mode === 'dark' ? .2 : .28), color: mode === 'dark' ? color : '#354862', fontSize: 18 }}>
              {initial || <PersonOutlineRounded fontSize="small" />}
            </Avatar>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography noWrap sx={{ fontSize: 15, fontWeight: 500, color: c.text }}>{row.name || phone}</Typography>
              <Typography noWrap sx={{ fontSize: 13, color: c.secondary }}>{row.name ? phone : row.sources.join(' · ')}</Typography>
            </Box>
            <ChatOutlined sx={{ color: c.primary, fontSize: 19, opacity: 0 }} />
          </ButtonBase>;
        })}
      </Box>
    </Box>
  </Dialog>;
}
