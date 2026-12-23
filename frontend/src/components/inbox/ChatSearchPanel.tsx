// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { ChatDateJump, DateButton } from './InboxCalendar';
import { useMemo, useState } from 'react';
import { Box, Button, Chip, IconButton, InputAdornment, ListItemButton, Stack, TextField, Typography } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import { InboxSearchResults, Snippet } from './InboxSearch';
import type { ChatMsg } from '../../types';
import { useInboxPalette } from './palette';
import { searchKinds, searchMessages, type SearchKind } from './chatSearch';

export default function ChatSearchPanel({ agentId, sender, before, hasNewer, onOpen, messages, stars, hasOlder, loading, onLoadOlder, onClose, formatDate }: {
  agentId: number;
  sender: string;
  onOpen: (sender: string, id: number) => void;
  messages: ChatMsg[];
  stars: ReadonlySet<string>;
  hasOlder: boolean;
  hasNewer: boolean;
  before?: { before_at: string; before_id: string };
  loading: boolean;
  onLoadOlder: () => void;
  onClose: () => void;
  formatDate: (time: string) => string;
}) {
  const WA = useInboxPalette();
  const [calendar, setCalendar] = useState(false);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<SearchKind>('Semua');
  const [limit, setLimit] = useState(50);
  const results = useMemo(() => searchMessages(messages, kind, search, stars), [messages, kind, search, stars]);
  const active = Boolean(search.trim() || kind !== 'Semua');
  const loaded = useMemo(() => new Set(messages.map(m => m.id)), [messages]);
  const remote = kind === 'Berbintang' ? null : ({ Semua: 'message', Dokumen: 'document', Media: 'media', Tautan: 'link' } as const)[kind];
  return <Stack role="region" aria-label="Cari di chat" sx={{ height: '100%', bgcolor: WA.panel }}>
    <Stack direction="row" sx={{ px: 1.5, minHeight: 60, alignItems: 'center', gap: 1.5 }}>
      <IconButton aria-label="Tutup pencarian" onClick={onClose}><CloseIcon /></IconButton>
      <Typography sx={{ fontWeight: 600, color: WA.text, flex: 1 }}>Cari di chat</Typography>
      <DateButton active={calendar} toggle={() => setCalendar(value => !value)} />
    </Stack>
    <Box sx={{ px: 1.5, pb: 1.5 }}>
      <TextField autoFocus size="small" fullWidth value={search} placeholder="Cari pesan"
        onChange={event => { setSearch(event.target.value); setLimit(50); }}
        onKeyDown={event => {
          if (event.key === 'Enter' && results[0] && !event.nativeEvent.isComposing) onOpen(sender, results[0].id);
        }}
        slotProps={{ htmlInput: { 'aria-label': 'Cari pesan', maxLength: 250 },
          input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
            endAdornment: search && <IconButton size="small" aria-label="Hapus kata kunci" onClick={() => setSearch('')}><CloseIcon fontSize="small" /></IconButton> } }}
        sx={{ '& .MuiOutlinedInput-root': { borderRadius: '24px', bgcolor: WA.searchBg, '& fieldset': { borderColor: 'transparent' }, '&.Mui-focused fieldset': { borderColor: WA.green, borderWidth: 1.5 } } }} />
      {calendar && <ChatDateJump agentId={agentId} sender={sender} onOpen={onOpen} close={() => setCalendar(false)} />}
      <Stack direction="row" sx={{ gap: .5, mt: 1.5, flexWrap: 'wrap' }}>
        {searchKinds.map(option => <Chip key={option} label={option} aria-pressed={kind === option}
          onClick={() => { setKind(option); setLimit(50); }} variant="outlined"
          sx={{ fontSize: 12.5, borderRadius: '20px', '& .MuiChip-label': { px: 1 },
            color: option === kind ? WA.greenDark : WA.meta, bgcolor: option === kind ? WA.chipActive : WA.panel,
            borderColor: option === kind ? WA.chipActive : WA.border }} />)}
      </Stack>
    </Box>
    <Box key={kind + search} sx={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', scrollbarWidth: 'thin' }}>
      <Typography role="status" sx={{ fontSize: 13, color: WA.meta, px: 2, py: 1 }}>
        {!active ? 'Ketik kata kunci atau pilih jenis pesan.' : results.length ? results.length + ' hasil' :
          hasOlder || hasNewer ? 'Belum ditemukan di pesan yang dimuat.' : 'Pesan tidak ditemukan.'}
      </Typography>
      {results.slice(0, limit).map(item => <ListItemButton key={item.id + (item.outgoing ? "-out" : "-in")} onClick={() => onOpen(sender, item.id)}
        sx={{ display: 'block', py: 1.5, borderRadius: 0, borderBottom: '1px solid', borderColor: WA.border }}>
        <Typography sx={{ fontSize: 12, color: WA.meta, mb: 0.5 }}>{formatDate(item.date)}</Typography>
        <Typography data-inbox-private={item.outgoing ? 'outgoing' : 'incoming'}
          sx={{ overflowWrap: 'anywhere', fontSize: 14, color: WA.text }}><Snippet snippet={item.snippet} query={search} /></Typography>
      </ListItemButton>)}
      {active && remote && (hasOlder || hasNewer) && results.length <= limit &&
        <InboxSearchResults agentId={agentId} sender={sender} kind={remote} query={search} before={before} loaded={loaded}
          onOpen={onOpen} formatDate={formatDate} />}
      {results.length > limit ? <Button fullWidth onClick={() => setLimit(value => value + 50)}>Hasil lainnya</Button>
        : hasOlder && <Button fullWidth disabled={loading} onClick={onLoadOlder} sx={{ color: WA.greenDark }}>
          {loading ? 'Memuat…' : 'Muat pesan sebelumnya'}
        </Button>}
    </Box>
  </Stack>;
}
