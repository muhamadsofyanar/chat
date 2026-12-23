// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import DownloadIcon from '@mui/icons-material/DownloadOutlined';
import SearchIcon from '@mui/icons-material/SearchRounded';
import api from '../../services/api';
import { inboxOwner } from '../../hooks';
import { Alert, Avatar, Box, Button, Divider, LinearProgress, ListItemButton, Stack, TextField, Typography } from '@mui/material';
import ChannelIcon from '@mui/icons-material/CampaignOutlined';
import { useInboxCommand, useInboxInfo } from './useInboxTools';
import InboxDialog from './InboxDialog';
import { swalToast } from '../../services/swal';

type Channel = { id: string; name: string; count: number; about?: string; following: boolean; managed: boolean; link?: string };
type Page = { live?: boolean; list?: Channel[]; channel?: Channel; posts?: Array<{ id: number; text: string; at: string; kind?: string; downloadable?: boolean }> };
function followers(ch: Channel) { return new Intl.NumberFormat('id-ID').format(ch.count) + ' pengikut'; }
function publicLink(ch: Channel) {
  return ch.link && /^https:\/\/whatsapp\.com\/channel\/[\w-]+$/.test(ch.link) ? ch.link : undefined;
}
export default function WhatsAppChannels({ agentId, close }: { agentId: number; close: () => void }) {
  const qc = useQueryClient();
  const account = inboxOwner(qc, agentId);
  const [term, setTerm] = useState('');
  const [query, setQuery] = useState('');
  const [downloading, setDownloading] = useState(0);
  const transfer = useRef<AbortController | null>(null);
  useEffect(() => () => transfer.current?.abort(), [agentId, account]);
  const [link, setLink] = useState('');
  const [preview, setPreview] = useState<Channel>();
  const [selected, setSelected] = useState<Channel>();
  const [ask, setAsk] = useState(false);
  const info = useInboxInfo<Page>(agentId, 'channels', selected ? { id: selected.id } : query ? { q: query } : {}, !preview, selected && !ask ? 45_000 : undefined);
  const action = useInboxCommand<Page>(agentId, 'channels');
  const channel = preview || (selected && (info.data?.channel ?? selected));
  const busy = action.isPending;
  const search = () => {
    if (busy || term.trim().length < 2) return;
    if (term.trim() === query) void info.refetch();
    else setQuery(term.trim());
  };
  const download = async (post: number) => {
    if (!selected || transfer.current || !post) return;
    const controller = new AbortController();
    transfer.current = controller;
    setDownloading(post);
    try {
      const response = await api.get<Blob>('/agents/' + agentId + '/inbox/channels/media', {
        params: { id: selected.id, post }, signal: controller.signal, timeout: 70_000, responseType: 'blob',
        headers: account ? { 'X-WhatsApp-Account': account } : {},
      });
      if (controller.signal.aborted || account !== inboxOwner(qc, agentId)) return;
      const name = String(response.headers['content-disposition'] || '').match(/saluran-\d+\.[a-z0-9]+/i)?.[0];
      if (!name || !response.data.size) throw new Error('Media belum tersedia.');
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      if (!controller.signal.aborted) swalToast('Media tidak tersedia. Muat ulang saluran.', 'warning');
    } finally {
      transfer.current = null;
      setDownloading(0);
    }
  };
  const back = () => { transfer.current?.abort(); setAsk(false); setSelected(undefined); setPreview(undefined); action.reset(); };
  const previewLink = () => action.mutate({ action: 'preview', link: link.trim() }, {
    onSuccess: data => { if (data.channel) setPreview(data.channel); },
  });
  const change = () => {
    if (!channel || channel.managed || busy) return;
    if (channel.following && !ask) { setAsk(true); return; }
    action.mutate({ action: channel.following ? 'unfollow' : 'follow', id: channel.id, link: publicLink(channel) || link.trim() }, {
      onSuccess: () => {
        swalToast(channel.following ? 'Berhenti mengikuti saluran' : 'Saluran diikuti');
        setLink(''); setQuery(''); setTerm(''); back();
      },
    });
  };
  return <InboxDialog title={channel?.name || 'Saluran WhatsApp'} icon={<ChannelIcon />} busy={busy} onClose={close}
    subtitle={channel ? followers(channel) : 'Pembaruan dari saluran yang Anda ikuti'}
    actions={<><Button disabled={busy} onClick={ask ? () => setAsk(false) : channel ? back : close}>{ask ? 'Batal' : channel ? 'Kembali' : 'Selesai'}</Button>
      {channel && !channel.managed && (channel.following || publicLink(channel) || link.trim() && !query) && <Button disabled={busy} color={channel.following ? 'error' : 'primary'}
        variant={channel.following && !ask ? 'text' : 'contained'} onClick={change}>
        {ask ? 'Konfirmasi' : channel.following ? 'Berhenti mengikuti' : 'Ikuti saluran'}
      </Button>}</>}>
    <Stack spacing={1.5}>
      {!channel && <Stack direction="row" spacing={1} sx={{ pt: 1 }}>
        <TextField fullWidth size="small" label="Cari saluran publik" value={term} disabled={busy}
          slotProps={{ htmlInput: { maxLength: 80 } }} onChange={e => { setTerm(e.target.value); if (!e.target.value.trim()) setQuery(''); }}
          onKeyDown={e => { if (e.key === 'Enter') search(); }} />
        <Button variant="contained" disabled={busy || term.trim().length < 2} onClick={search} startIcon={<SearchIcon />}>Cari</Button>
      </Stack>}
      {!channel && !query && <Stack direction="row" spacing={1}>
        <TextField fullWidth size="small" label="Tautan saluran" placeholder="https://whatsapp.com/channel/…"
          disabled={busy} value={link} onChange={e => { action.reset(); setLink(e.target.value); }}
          onKeyDown={e => { if (e.key === 'Enter' && link.trim() && !busy) previewLink(); }} />
        <Button variant="outlined" disabled={busy || !link.trim()} onClick={previewLink}>Lihat</Button>
      </Stack>}
      {(busy || info.isFetching) && <LinearProgress />}
      {action.isError && <Alert severity="warning">Saluran belum dikonfirmasi. Periksa tautan dan koneksi WhatsApp.</Alert>}
      {info.isError && !preview && <Alert severity="warning" action={<Button onClick={() => void info.refetch()}>Coba lagi</Button>}>Saluran belum dapat dimuat.</Alert>}
      {channel ? ask ? <Alert severity="warning">Berhenti mengikuti {channel.name} di WhatsApp?</Alert> : <>
        {channel.about && <Typography variant="body2" sx={{ overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>{channel.about}</Typography>}
        {preview && <Typography variant="body2" color="text.secondary">{channel.following ? 'Anda sudah mengikuti saluran ini.' : publicLink(channel) || !query ? 'Ikuti saluran untuk melihat pembaruan di sini.' : 'Tautan publik belum tersedia.'}</Typography>}
        {selected && <>
          <Divider />
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography variant="subtitle2">Pembaruan terbaru</Typography>
            {info.isSuccess && <Typography variant="caption" color={info.data.live ? 'success.main' : 'text.secondary'}>{info.data.live ? 'Langsung' : 'Diperbarui berkala'}</Typography>}
          </Stack>
          {info.isSuccess && !info.data.posts?.length && <Typography color="text.secondary" variant="body2">Belum ada pembaruan.</Typography>}
          {info.data?.posts?.map(post => <Box key={post.id} sx={{ bgcolor: 'action.hover', p: 1.75, borderRadius: '16px' }}>
            <Typography variant="caption" color="text.secondary">{new Date(post.at).toLocaleString('id-ID')}</Typography>
            {post.kind && <Typography variant="caption" color="text.secondary"> · {post.kind}</Typography>}
            <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', mt: .5 }}>{post.text}</Typography>
            {post.downloadable && post.id > 0 && <Button size="small" startIcon={<DownloadIcon />} disabled={!!downloading}
              onClick={() => void download(post.id)}>{downloading === post.id ? 'Mengunduh…' : 'Unduh media'}</Button>}
            {publicLink(channel) && post.id > 0 && <Button size="small" href={publicLink(channel) + '/' + post.id} target="_blank" rel="noopener noreferrer">Buka di WhatsApp</Button>}
          </Box>)}
        </>}
      </> : <>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="subtitle2" noWrap>{query ? 'Hasil untuk “' + query + '”' : 'Diikuti'}</Typography>
          {query ? <Button size="small" sx={{ flexShrink: 0 }} onClick={() => { setQuery(''); setTerm(''); }}>Lihat diikuti</Button> :
            <Button size="small" disabled={info.isFetching} onClick={() => void info.refetch()}>Muat ulang</Button>}
        </Stack>
        {info.isSuccess && !info.data.list?.length && <Typography variant="body2" color="text.secondary">{query ? 'Saluran tidak ditemukan.' : 'Belum mengikuti saluran.'}</Typography>}
        <Box>{info.data?.list?.map(ch => <ListItemButton key={ch.id} disabled={busy} sx={{ gap: 1.5, px: 1, borderRadius: '14px' }}
          onClick={() => {
            action.reset();
            if (ch.following) setSelected(ch);
            else if (publicLink(ch)) action.mutate({ action: 'preview', link: publicLink(ch) }, {
              onSuccess: data => { if (data.channel?.following) setSelected(data.channel); else setPreview(data.channel); },
            });
            else setPreview(ch);
          }}>
          <Avatar sx={{ bgcolor: 'action.selected', color: 'primary.main' }}><ChannelIcon /></Avatar>
          <Box sx={{ minWidth: 0 }}><Typography noWrap>{ch.name}</Typography><Typography variant="body2" color="text.secondary">{followers(ch)}</Typography></Box>
        </ListItemButton>)}</Box>
      </>}
    </Stack>
  </InboxDialog>;
}
