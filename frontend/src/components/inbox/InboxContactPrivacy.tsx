// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import {
  Alert, Avatar, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, InputAdornment, Stack, TextField, Tooltip, Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import PersonAddIcon from '@mui/icons-material/PersonAddAltOutlined';
import PersonIcon from '@mui/icons-material/PersonOutlineRounded';
import BlockIcon from '@mui/icons-material/BlockRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import SearchIcon from '@mui/icons-material/SearchRounded';
import RefreshIcon from '@mui/icons-material/RefreshRounded';
import { workspaceColors, workspaceFont } from '../../theme/workspace';
import { swalToast } from '../../services/swal';
import { useInboxPalette } from './palette';
import { inboxPrivacyError, useBlockedContacts, useInboxContactSave, useSetBlocked, type BlockedContact, type PeerAction } from './useInboxPeer';

export function UnknownNumber({ add, block, ignore }: { add: () => void; block?: () => void; ignore: () => void }) {
  const wa = useInboxPalette();
  return <Stack role="region" aria-label="Nomor belum disimpan" direction="row"
    sx={{ bgcolor: wa.panel, color: wa.text, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center',
      gap: { xs: 0, sm: 1.5 }, borderTop: '1px solid ' + wa.border, px: 1, py: .75 }}>
    <Typography sx={{ fontSize: 13.5, fontWeight: 500, textAlign: 'center', width: { xs: '100%', sm: 'auto' } }}>
      Anda kenal nomor ini?
    </Typography>
    <Stack direction="row" sx={{ alignItems: 'center', gap: { xs: .25, sm: 1 }, '& button': {
      minWidth: 0, px: { xs: .9, sm: 1.5 }, py: .75, fontSize: 13, minHeight: 36, whiteSpace: 'nowrap', borderRadius: '22px' } }}>
      <Button onClick={add} sx={{ color: wa.greenDark, bgcolor: alpha(wa.green,.11) }}>Tambah kontak</Button>
      {block && <Button color="error" onClick={block}>Blokir</Button>}
      <Button onClick={ignore} sx={{ color: wa.meta }}>Abaikan</Button>
    </Stack>
  </Stack>;
}

export function BlockedNotice({ unblock }: { unblock?: () => void }) {
  const wa = useInboxPalette();
  return <Stack direction="row" role="status" sx={{ px: 2, py: 1, flexWrap: 'wrap', minHeight: 60,
    alignItems: 'center', justifyContent: 'center', gap: 1, color: wa.meta, bgcolor: wa.panel }}>
    <BlockIcon fontSize="small" />
    <Typography sx={{ fontSize: 13 }}>Nomor ini diblokir di WhatsApp.</Typography>
    {unblock && <Button onClick={unblock} sx={{ color: wa.greenDark }}>Buka blokir</Button>}
  </Stack>;
}

const actions = { px: 2.5, py: 2, '& button': { borderRadius: '24px', minHeight: 40, px: 2.5 } };
const dialogPaper = { width: 'calc(100% - 24px)', m: 1.5, borderRadius: '24px', fontFamily: workspaceFont };

type DialogProps = { agentId: number; close: () => void };

function ContactForm({ agentId, contact, close }: DialogProps & { contact: Extract<PeerAction, { kind: 'contact' }> }) {
  const [name, setName] = useState(contact.name);
  const save = useInboxContactSave(agentId);
  const color = workspaceColors(useTheme().palette.mode);
  const submit = () => {
    if (!name.trim() || save.isPending) return;
    save.mutate({ sender: contact.sender, previous: contact.name, name: name.trim() }, {
      onSuccess: () => { close(); swalToast('Kontak disimpan di ChatLoop.', 'success'); },
    });
  };
  return <Dialog open onClose={save.isPending ? undefined : close} maxWidth="xs" fullWidth
    aria-labelledby="inbox-add-contact" slotProps={{ paper: { sx: dialogPaper } }}>
    <DialogTitle id="inbox-add-contact" sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
      <PersonAddIcon sx={{ color: color.primary }} /> Tambah kontak
    </DialogTitle>
    <DialogContent sx={{ '&&': { pt: 2 } }}>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
        Simpan <b data-inbox-private="contact">+{contact.sender}</b> di ChatLoop.
      </Typography>
      <TextField fullWidth autoFocus label="Nama kontak" value={name} disabled={save.isPending}
        onChange={event => setName(event.target.value)} slotProps={{ htmlInput: { maxLength: 100 } }}
        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }} />
      {save.isError && <Alert severity="error" sx={{ mt: 2 }}>{inboxPrivacyError(save.error, 'Kontak belum tersimpan.')}</Alert>}
    </DialogContent>
    <DialogActions sx={actions}>
      <Button disabled={save.isPending} onClick={close}>Batal</Button>
      <Button variant="contained" disabled={!name.trim() || save.isPending} onClick={submit}>{save.isPending ? 'Menyimpan…' : 'Simpan'}</Button>
    </DialogActions>
  </Dialog>;
}

function ConfirmBlock({ agentId, name, number, entryKey, blocked, close }: DialogProps &
  { name?: string; number?: string; entryKey?: string; blocked: boolean }) {
  const change = useSetBlocked(agentId);
  const title = blocked ? 'Blokir nomor ini?' : 'Buka blokir nomor ini?';
  const apply = () => {
    if (change.isPending || (!entryKey && !number)) return;
    change.mutate(entryKey ? { key: entryKey, blocked: false } : { sender: number!, blocked }, {
      onSuccess: () => { close(); swalToast(blocked ? 'Nomor diblokir di WhatsApp.' : 'Blokir dibuka di WhatsApp.', 'success'); },
    });
  };
  return <Dialog open fullWidth maxWidth="xs" onClose={change.isPending ? undefined : close} aria-labelledby="inbox-block-title"
    slotProps={{ paper: { sx: dialogPaper } }}>
    <DialogTitle id="inbox-block-title">{title}</DialogTitle>
    <DialogContent sx={{ '&&': { pt: 2 } }}>
      <Typography data-inbox-private="contact" sx={{ fontWeight: 600, mb: 1, overflowWrap: 'anywhere' }}>
        {[name, number && '+' + number].filter(Boolean).join(' · ') || 'Akun WhatsApp tanpa nomor'}
      </Typography>
      <Typography variant="body2" color="text.secondary">{blocked
        ? 'Pesan dan panggilan pribadi dari nomor ini akan diblokir di WhatsApp. Riwayat chat tetap ada.'
        : 'Nomor ini bisa kembali mengirim pesan dan menelepon Anda di WhatsApp.'}</Typography>
      {change.isError && <Alert severity="warning" sx={{ mt: 2 }}>{inboxPrivacyError(change.error, 'Periksa kembali daftar blokir di WhatsApp.')}</Alert>}
    </DialogContent>
    <DialogActions sx={actions}>
      <Button disabled={change.isPending} onClick={close}>Batal</Button>
      <Button variant="contained" color={blocked ? 'error' : 'primary'} disabled={change.isPending || change.isError}
        onClick={apply}>{change.isPending ? 'Memproses…' : blocked ? 'Blokir' : 'Buka blokir'}</Button>
    </DialogActions>
  </Dialog>;
}

function BlockedList({ agentId, close }: DialogProps) {
  const list = useBlockedContacts(agentId);
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<BlockedContact>();
  const color = workspaceColors(useTheme().palette.mode);
  const filter = query.trim().toLocaleLowerCase('id-ID');
  const digits = filter.replace(/[\s+()-]/g, '');
  const rows = (list.data || []).filter(item => !filter || item.name?.toLocaleLowerCase('id-ID').includes(filter)
    || (digits && item.number?.includes(digits)));
  return <>
    <Dialog open fullWidth maxWidth="sm" aria-labelledby="inbox-block-list" onClose={close}
      slotProps={{ paper: { sx: { ...dialogPaper, maxHeight: 'min(80dvh, 650px)' } } }}>
      <DialogTitle id="inbox-block-toolbar" sx={{ display: 'flex', alignItems: 'center', gap: 1, pr: 1.5 }}>
        <BlockIcon sx={{ color: color.primary }} />
        <Typography id="inbox-block-list" component="span" sx={{ flex: 1, fontWeight: 550, fontSize: { xs: 17, sm: 20 } }}>Nomor diblokir</Typography>
        <Tooltip title="Muat ulang"><span><IconButton aria-label="Muat ulang daftar blokir" disabled={list.isFetching}
          onClick={() => void list.refetch()}><RefreshIcon /></IconButton></span></Tooltip>
        <IconButton aria-label="Tutup daftar blokir" onClick={close}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent sx={{ px: { xs: 1.75, sm: 3 }, pb: 2.5, '&&': { pt: 1.5 } }}>
        {list.isError && <Alert severity="warning">{inboxPrivacyError(list.error, 'Daftar belum tersedia. Muat ulang untuk mencoba lagi.')}</Alert>}
        {list.isPending && <Box role="status" sx={{ textAlign: 'center', py: 5 }}><CircularProgress size={24} /></Box>}
        {list.isSuccess && <>
          {!!list.data.length && <TextField fullWidth size="small" placeholder="Cari nama atau nomor" value={query}
            onChange={event => setQuery(event.target.value)}
            slotProps={{ htmlInput: { 'aria-label': 'Cari nama atau nomor' }, input: {
              startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
              sx: { fontSize: 14, borderRadius: '24px', bgcolor: color.search, height: 44, '& fieldset': { border: 'none' } },
            } }} sx={{ mb: 1 }} />}
          {!rows.length && <Typography color="text.secondary" sx={{ textAlign: 'center', py: 4, fontSize: 14 }}>
            {list.data.length ? 'Nomor tidak ditemukan.' : 'Tidak ada nomor yang diblokir.'}
          </Typography>}
          {rows.map(item => <Stack key={item.key} direction="row" sx={{ alignItems: 'center', py: 1.25, gap: 1.25 }}>
            <Avatar sx={{ bgcolor: color.selected, color: color.onSelected, width: 36, height: 36 }}>
              {item.name?.slice(0, 1).toUpperCase() || <PersonIcon fontSize="small" />}</Avatar>
            <Box data-inbox-private="contact" sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 550, overflowWrap: 'anywhere' }}>
                {item.name || (item.number ? '+' + item.number : 'Akun tanpa nomor')}</Typography>
              {item.name && item.number && <Typography color="text.secondary" variant="caption">+{item.number}</Typography>}
              {!item.number && <Typography color="text.secondary" variant="caption">Referensi {item.key.slice(-6)}</Typography>}
            </Box>
            <Button size="small" sx={{ flexShrink: 0, borderRadius: '20px' }} onClick={() => setTarget(item)}>Buka blokir</Button>
          </Stack>)}
        </>}
      </DialogContent>
    </Dialog>
    {target && <ConfirmBlock agentId={agentId} name={target.name || (!target.number ? 'Referensi ' + target.key.slice(-6) : '')}
      number={target.number} entryKey={target.key} blocked={false} close={() => setTarget(undefined)} />}
  </>;
}

export function InboxPeerDialog({ agentId, action, close }: DialogProps & { action: PeerAction }) {
  if (action.kind === 'list') return <BlockedList agentId={agentId} close={close} />;
  if (action.kind === 'contact') return <ContactForm agentId={agentId} contact={action} close={close} />;
  return <ConfirmBlock agentId={agentId} name={action.name} number={action.sender} blocked={action.blocked} close={close} />;
}
