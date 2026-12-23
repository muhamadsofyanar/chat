// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Box, Button, ButtonBase, Checkbox, IconButton, InputBase, LinearProgress, ListItemButton, Stack, Tab, Tabs, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import CollectionsOutlinedIcon from '@mui/icons-material/CollectionsOutlined';
import SearchIcon from '@mui/icons-material/Search';
import ChatOutlinedIcon from '@mui/icons-material/ChatOutlined';
import DocumentCard from './DocumentCard';
import { DateButton, DateFilter } from './InboxCalendar';
import LinkIcon from '@mui/icons-material/Link';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import type { ChatMsg } from '../../types';
import { useInboxSearch } from './useInboxSearch';
import { isOutgoingHistoryMessage } from './messagePresentation';
import { canDownload, mediaLabel, mediaURL } from './mediaDownload';
import { useInboxPalette } from './palette';
import DownloadSelection from './DownloadSelection';
import MediaViewer from './MediaViewer';

const tabs = ['Media', 'Dokumen', 'Tautan'] as const;
type GalleryTab = typeof tabs[number];
const month = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });

function monthLabel(time: string) {
  const date = new Date(time);
  return Number.isNaN(date.getTime()) ? 'Lainnya' : month.format(date);
}

const kinds = { Media: 'media', Dokumen: 'document', Tautan: 'link' } as const;
const placeholders = { Media: 'Cari nama file atau keterangan', Dokumen: 'Cari nama atau jenis file', Tautan: 'Cari tautan' };

export default function MediaGallery({ agentId, sender, revoked, hidden, formatDate, onClose, onNavigate }: {
  agentId: number;
  sender: string;
  revoked: ReadonlySet<string>;
  hidden: readonly string[];
  formatDate: (time: string) => string;
  onClose: () => void;
  onNavigate: (id: number) => void;
}) {
  const WA = useInboxPalette();
  const [tab, setTab] = useState<GalleryTab>('Media');
  const [query, setQuery] = useState('');
  const [date, setDate] = useState('');
  const [showDate, setShowDate] = useState(false);
  const [chosen, setChosen] = useState(new Set<number>());
  const [preview, setPreview] = useState<number>();
  const resetSelection = () => { setChosen(new Set()); setPreview(undefined); };
  const { result, waiting } = useInboxSearch({ agentId, sender, kind: kinds[tab], query, date, gallery: true });
  const loading = waiting || result.isPending;
  const token = result.data?.pages.at(-1)?.media_token || '';
  const hits = waiting ? [] : result.data?.pages.flatMap(page => page.data)
    .filter(hit => !hit.wa_msg_id || (!revoked.has(hit.wa_msg_id) && !hidden.includes(hit.wa_msg_id))) || [];
  const files: ChatMsg[] = hits.flatMap(hit => hit.file && hit.media ? [{
    id: hit.id, sender: hit.sender, wa_msg_id: hit.wa_msg_id, created_at: hit.date, media_type: hit.media,
    message: '', reply: '', from_human: hit.outgoing, ...hit.file,
  }] : []);
  const links = tab === 'Tautan' ? hits : [];
  const available = files.filter(canDownload);
  const selected = available.filter(m => chosen.has(m.id));
  const all = available.length > 0 && selected.length === available.length;
  const selectLabel = result.hasNextPage ? `Pilih ${available.length} berkas` : 'Pilih semua';
  const toggle = (id: number) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setChosen(next);
  };
  const viewing = files.find(m => m.id === preview);
  const url = (m: ChatMsg) => mediaURL(agentId, m.id, token);
  const open = (m: ChatMsg) => {
    if (selected.length) toggle(m.id);
    else if (m.media_type === 'image' && canDownload(m)) setPreview(m.id);
    else onNavigate(m.id);
  };
  return <Stack role="region" aria-label="Media, tautan, dan dokumen" sx={{ height: '100%', minHeight: 0, bgcolor: WA.panel, color: WA.text }}>
    <Stack direction="row" sx={{ px: 1, gap: 1, alignItems: 'center', minHeight: 60 }}>
      <IconButton aria-label="Tutup galeri" onClick={onClose} sx={{ color: WA.text }}><CloseIcon /></IconButton>
      <Typography sx={{ fontWeight: 600, fontSize: 15 }}>Media, tautan, dan dokumen</Typography>
    </Stack>
    <Tabs variant="fullWidth" value={tab} onChange={(_, value: GalleryTab) => { setTab(value); resetSelection(); }}
      sx={{ borderBottom: '1px solid ' + WA.border, '& .MuiTabs-indicator': { bgcolor: WA.green },
        '& .MuiTab-root': { minWidth: 0, px: 1, textTransform: 'none', color: WA.meta, '&.Mui-selected': { color: WA.greenDark } } }}>
      {tabs.map(name => <Tab key={name} label={name} value={name} />)}
    </Tabs>
    <Box sx={{ px: 1.5, pt: 1.5, pb: .75 }}>
      <Stack direction="row" sx={{ alignItems: 'center', gap: .75 }}>
        <Stack direction="row" sx={{ flex: 1, minWidth: 0, alignItems: 'center', gap: .75, bgcolor: WA.panelAlt,
          color: WA.meta, borderRadius: '24px', height: 40, px: 1.25, '&:focus-within': { outline: '2px solid ' + WA.green } }}>
          <SearchIcon fontSize="small" />
          <InputBase value={query} placeholder={placeholders[tab]} onChange={event => { setQuery(event.target.value); resetSelection(); }}
            inputProps={{ 'aria-label': 'Cari di galeri', maxLength: 250 }}
            sx={{ fontSize: 14, color: WA.text, flex: 1, minWidth: 0 }} />
          {query && <IconButton aria-label="Hapus pencarian" size="small" onClick={() => { setQuery(''); resetSelection(); }}>
            <CloseIcon fontSize="small" />
          </IconButton>}
        </Stack>
        <DateButton active={showDate} toggle={() => { if (showDate && date) { setDate(''); resetSelection(); } setShowDate(!showDate); }} />
      </Stack>
      {showDate && <DateFilter value={date} change={v => { setDate(v); resetSelection(); }}
        close={() => { setDate(''); setShowDate(false); resetSelection(); }} />}
    </Box>
    {loading && !result.isPaused && <LinearProgress aria-label="Mencari di riwayat" sx={{ flexShrink: 0, height: 2 }} />}
    {available.length > 0 && <Stack direction="row" sx={{ px: .75, minHeight: 52, alignItems: 'center' }}>
      <Box component="label" title="Pilih semua berkas yang sudah dimuat" sx={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
        <Checkbox checked={all} indeterminate={!all && !!selected.length}
          onChange={() => setChosen(new Set(all ? [] : available.map(m => m.id)))}
          slotProps={{ input: { 'aria-label': all ? 'Batalkan semua pilihan' : selectLabel } }}
          sx={{ color: WA.meta, '&.Mui-checked, &.MuiCheckbox-indeterminate': { color: WA.green } }} />
        <Typography sx={{ fontSize: 14 }}>{all ? 'Batal' : selectLabel}</Typography>
      </Box>
      <Typography role="status" sx={{ flex: 1, textAlign: 'right', fontSize: 13, color: WA.meta, mx: 1 }}>
        {selected.length ? selected.length + ' dipilih' : available.length + (result.hasNextPage ? '+' : '') + ' berkas'}
      </Typography>
      <DownloadSelection files={selected} agentId={agentId} token={token} onComplete={failed => setChosen(new Set(failed))} />
    </Stack>}
    <Box key={JSON.stringify([tab, date, query])} aria-busy={loading} sx={{ overflowY: 'auto', overscrollBehavior: 'contain', scrollbarWidth: 'thin', pb: 2, flex: 1 }}>
      {result.isPaused && <Typography role="status" sx={{ p: 2, color: WA.meta }}>Menunggu koneksi…</Typography>}
      {!loading && !result.isError && !files.length && !links.length && !result.hasNextPage && <Stack sx={{ alignItems: 'center', color: WA.meta, gap: 1.5, py: 5, px: 2 }}>
        <CollectionsOutlinedIcon sx={{ fontSize: 42 }} />
        <Typography sx={{ fontSize: 14 }}>{query || date ? 'Tidak ada hasil yang cocok.' : 'Belum ada ' + tab.toLowerCase() + ' di chat ini.'}</Typography>
      </Stack>}
      <Box sx={tab === 'Media' ? { px: 1.5, display: 'grid', gap: '4px', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' } : {}}>
        {files.map((file, index) => {
          const checked = chosen.has(file.id);
          const date = formatDate(file.created_at);
          const name = file.file_name || mediaLabel(file);
          const side = isOutgoingHistoryMessage(file) ? 'outgoing' : 'incoming';
          const box = <Checkbox checked={checked} disabled={!canDownload(file)} onChange={() => toggle(file.id)}
            slotProps={{ input: { 'aria-label': 'Pilih ' + name + ' · ' + date } }}
            sx={{ color: WA.meta, '&.Mui-checked': { color: WA.green },
              ...(tab === 'Media' && { position: 'absolute', top: 0, right: 0, color: '#fff',
                '& svg': { filter: 'drop-shadow(0 1px 2px #0009)' } }) }} />;
          if (tab === 'Dokumen') return <Stack key={file.id} direction="row"
            sx={{ px: .5, alignItems: 'center', bgcolor: checked ? WA.chipActive : undefined, borderBottom: '1px solid ' + WA.border }}>
            {box}
            <Box data-inbox-private={side} sx={{ minWidth: 0, flex: 1 }}>
              <DocumentCard message={file} date={date} url={token && canDownload(file) ? url(file) : undefined} />
            </Box>
            <IconButton title="Ke pesan asal" aria-label={'Ke pesan asal ' + name} onClick={() => onNavigate(file.id)}
              sx={{ color: WA.meta }}><ChatOutlinedIcon fontSize="small" /></IconButton>
          </Stack>;
          const heading = monthLabel(file.created_at);
          return <Box key={file.id} sx={{ display: 'contents' }}>
            {(!index || heading !== monthLabel(files[index - 1].created_at)) && <Typography
              sx={{ gridColumn: '1 / -1', pt: index ? 2 : .5, pb: 1, fontSize: 13, color: WA.meta }}>{heading}</Typography>}
            <Box sx={{ position: 'relative', aspectRatio: '1', bgcolor: checked ? WA.green : WA.panelAlt, borderRadius: '5px', overflow: 'hidden' }}>
              <ButtonBase aria-label={(selected.length ? (checked ? 'Batal pilih ' : 'Pilih berkas ') : 'Buka ') + name + ' · ' + date} onClick={() => open(file)}
                sx={{ width: '100%', height: '100%', color: WA.meta, bgcolor: WA.panelAlt,
                  transform: checked ? 'scale(.89)' : undefined, '&:focus-visible': { outline: '2px solid ' + WA.green, outlineOffset: '-3px' } }}>
                {file.media_type === 'image' ? <>
                  <CollectionsOutlinedIcon />
                  {token && file.media_available && <Box component="img" key={url(file)} data-inbox-private={side} alt="" loading="lazy" src={url(file)}
                    onError={event => { event.currentTarget.hidden = true; }}
                    sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
                </> : <PlayCircleIcon sx={{ fontSize: 32 }} />}
                <Box sx={{ position: 'absolute', inset: 0, background: 'linear-gradient(215deg, #0008, transparent 45%)' }} />
              </ButtonBase>
              {box}
            </Box>
          </Box>;
        })}
      </Box>
      {links.map(link => <ListItemButton key={link.id + ':' + link.outgoing} onClick={() => onNavigate(link.id)}
        sx={{ gap: 1.5, py: 1.5, borderBottom: '1px solid ' + WA.border }}>
        <LinkIcon sx={{ color: WA.meta }} />
        <Box data-inbox-private={link.outgoing ? 'outgoing' : 'incoming'} sx={{ minWidth: 0 }}>
          <Typography sx={{ color: WA.link, fontSize: 14, overflowWrap: 'anywhere' }}>{link.snippet}</Typography>
          <Typography sx={{ color: WA.meta, fontSize: 12 }}>{formatDate(link.date)}</Typography>
        </Box>
      </ListItemButton>)}
      {!waiting && (result.isError ? <Stack role="alert" sx={{ alignItems: 'center', p: 1 }}>
        <Typography variant="body2">Galeri belum bisa dimuat.</Typography>
        <Button onClick={() => void (result.isFetchNextPageError ? result.fetchNextPage() : result.refetch())}>Coba lagi</Button>
      </Stack> : result.hasNextPage && <Button fullWidth disabled={result.isFetching}
        onClick={() => void result.fetchNextPage()} sx={{ color: WA.greenDark, mt: 1 }}>
        {result.isFetchingNextPage ? 'Memuat…' : 'Muat lainnya'}
      </Button>)}
    </Box>
    {viewing && <MediaViewer key={viewing.id} message={viewing} url={url(viewing)}
      image={viewing.media_type === 'image' ? url(viewing) : undefined} onClose={() => setPreview(undefined)} />}
  </Stack>;
}
