// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useInboxSearch, type Cursor } from './useInboxSearch';
import { useMemo } from 'react';
import { Box, Button, Chip, CircularProgress, ListItemButton, Stack, Typography } from '@mui/material';
import TextSnippetOutlined from '@mui/icons-material/TextSnippetOutlined';
import LinkOutlined from '@mui/icons-material/LinkOutlined';
import InsertDriveFileOutlined from '@mui/icons-material/InsertDriveFileOutlined';
import PhotoOutlined from '@mui/icons-material/PhotoOutlined';
import type { Contact } from '../../types';
import { useInboxPalette } from './palette';
import { whatsappTextParts, type TextPart } from './messagePresentation';

const options = { chat: 'Chat', message: 'Pesan', media: 'Media', link: 'Tautan', document: 'Dokumen' };
export type InboxSearchKind = keyof typeof options;
type Kind = Exclude<InboxSearchKind, 'chat'>;

function plainText(parts: TextPart[]): string {
  return parts.map(part => 'text' in part ? part.text : plainText(part.children)).join('');
}

export function Snippet({ snippet, query }: { snippet: string; query: string }) {
  const value = plainText(whatsappTextParts(snippet));
  const term = query.trim().toLowerCase();
  const index = value.toLowerCase().indexOf(term);
  if (!term || index < 0) return value;
  return <>{value.slice(0, index)}<Box component="mark" sx={{ bgcolor: '#ffe392', color: '#222', borderRadius: '3px' }}>
    {value.slice(index, index + term.length)}
  </Box>{value.slice(index + term.length)}</>;
}

export function InboxSearchTabs({ kind, change }: { kind: InboxSearchKind; change: (value: InboxSearchKind) => void }) {
  const WA = useInboxPalette();
  return <Stack direction="row" role="group" aria-label="Jenis pencarian" sx={{ gap: .5, mt: 1.25, flexWrap: 'wrap' }}>
    {(Object.keys(options) as InboxSearchKind[]).map(value => <Chip key={value} label={options[value]}
      aria-pressed={kind === value} onClick={() => change(value)} variant="outlined"
      sx={{ height: 31, fontWeight: 500, fontSize: 12.5, '& .MuiChip-label': { px: 1 }, borderRadius: '20px',
        color: kind === value ? WA.greenDark : WA.meta, bgcolor: kind === value ? WA.chipActive : WA.panel,
        borderColor: kind === value ? WA.chipActive : WA.border,
        '@media (max-width: 390px), (min-width: 900px) and (max-width: 1199px)': {
          fontSize: 12, '& .MuiChip-label': { px: .75 } } }} />)}
  </Stack>;
}

export function InboxSearchResults({ agentId, sender, before, kind, query, date = '', archived = false, contacts, loaded, onOpen, formatDate }: {
  agentId: number; sender?: string; before?: Cursor; kind: Kind; query: string; date?: string; archived?: boolean;
  contacts?: Contact[]; loaded?: ReadonlySet<number>; onOpen: (sender: string, id: number) => void;
  formatDate: (date: string) => string;
}) {
  const WA = useInboxPalette();
  const { result, waiting, empty } = useInboxSearch({ agentId, sender, kind, query, date, archived, before });
  const names = useMemo(() => new Map(contacts?.map(row => [row.sender, row.name || row.inbox_name || row.profile_name])), [contacts]);
  const hits = result.data?.pages.flatMap(page => page.data.filter(item => !loaded?.has(item.id))) || [];
  const Icon = kind === 'document' ? InsertDriveFileOutlined : kind === 'media' ? PhotoOutlined : kind === 'link' ? LinkOutlined : TextSnippetOutlined;
  const more = result.hasNextPage;
  const loading = waiting || result.isPending;
  return <Box role="region" aria-label={sender ? 'Hasil riwayat sebelumnya' : 'Hasil pencarian Inbox'}>
    <Stack direction="row" role="status" sx={{ px: 1.5, py: 1.25, alignItems: 'center', gap: 1, color: WA.meta, fontSize: 13 }}>
      {!empty && loading && !result.isPaused && <CircularProgress size={14} sx={{ color: WA.greenDark }} />}
      {empty ? 'Ketik kata kunci untuk mencari pesan.' : result.isPaused ? 'Menunggu koneksi internet…' : loading ? 'Mencari di riwayat…'
        : result.isError ? 'Pencarian belum selesai.' : sender ? hits.length || more ? 'Riwayat lain di chat ini' : 'Tidak ada hasil lainnya.'
        : hits.length ? hits.length + (more ? '+' : '') + ' hasil' + (archived ? ' di arsip' : ' di riwayat tersimpan')
        : 'Tidak ada hasil di riwayat tersimpan.'}
      {!waiting && result.isError && <Button size="small" onClick={() => void result.refetch()}>Coba lagi</Button>}
    </Stack>
    {!loading && !empty && hits.map(item => <ListItemButton key={item.id} onClick={() => onOpen(item.sender, item.id)}
      sx={{ gap: 1.5, px: 1.5, py: 1.25, borderRadius: '12px', '&:hover': { bgcolor: WA.listHover } }}>
      <Box sx={{ display: 'grid', placeItems: 'center', width: 38, height: 38, flexShrink: 0,
        borderRadius: '50%', bgcolor: WA.chipActive, color: WA.greenDark }}><Icon fontSize="small" /></Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Stack direction="row" sx={{ alignItems: 'baseline', gap: .75 }}>
          <Typography data-inbox-private="contact" noWrap sx={{ color: WA.text, fontWeight: 550, flex: 1, fontSize: 14 }}>
            {sender ? item.outgoing ? 'Anda' : 'Pesan masuk' : names.get(item.sender) || (item.sender.endsWith('@g.us') ? 'Grup WhatsApp' : '+' + item.sender)}
          </Typography>
          <Typography sx={{ color: WA.meta, fontSize: 11.5 }}>{formatDate(item.date)}</Typography>
        </Stack>
        <Box data-inbox-private="previews">
          <Typography data-inbox-private={item.outgoing ? 'outgoing' : 'incoming'} sx={{ color: WA.meta, fontSize: 13.5, mt: .35,
            overflowWrap: 'anywhere', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 3, overflow: 'hidden' }}>
            {!sender && item.outgoing && 'Anda · '}<Snippet snippet={item.snippet} query={query} />
          </Typography>
        </Box>
      </Box>
    </ListItemButton>)}
    {!loading && !empty && more && <Button fullWidth disabled={result.isFetching} onClick={() => void result.fetchNextPage()}
      sx={{ color: WA.greenDark }}>{result.isFetchingNextPage ? 'Memuat…' : 'Hasil lainnya'}</Button>}
  </Box>;
}
