// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import LinkIcon from '@mui/icons-material/LinkRounded';
import CopyIcon from '@mui/icons-material/ContentCopyRounded';
import PersonAddIcon from '@mui/icons-material/PersonAddAltOutlined';
import { inboxOwner } from '../../hooks';
import { normalizePhone } from '../../services/phone';
import GroupContactPicker from './GroupContactPicker';
import { displayNumber, groupDirectory } from './contactDirectory';
import { useDirectorySource } from './useDirectorySource';
import { Alert, Avatar, Box, Button, Divider, FormControlLabel, LinearProgress, Stack, Switch, Tab, Tabs, TextField, Typography } from '@mui/material';
import GroupsIcon from '@mui/icons-material/GroupsOutlined';
import DownloadIcon from '@mui/icons-material/DownloadOutlined';
import InboxDialog from './InboxDialog';
import { useInboxInfo, useInboxCommand } from './useInboxTools';
import { inboxPrivacyError } from './useInboxPeer';
import { exportMembers, groupPhoto, type GroupDetails, type GroupShortcut, type Person } from './groupTools';
import { swalToast } from '../../services/swal';

type Request = { action: string; value?: string; participants?: string[]; enabled?: boolean; photo?: string };
type Result = { group: string; link?: string; can_reset_invite?: boolean; failed?: number };
const personLabel = (p: Person) => p.name || (p.number ? '+' + p.number : 'Anggota tanpa nama');

export default function GroupAdminDialog({ agentId, group, scope = '', close, onCreated, shortcut, groupName, onPhotoUpdated }: {
  agentId: number; group: string; scope?: string; shortcut?: GroupShortcut; groupName?: string; onPhotoUpdated?: () => void;
  close: () => void; onCreated?: (jid: string, name: string) => void;
}) {
  const creating = !group;
  const inviteOnly = shortcut === 'invite';
  const info = useInboxInfo<GroupDetails>(agentId, 'group', shortcut ? { group, shortcut } : { group }, !creating && !inviteOnly);
  const invite = useInboxInfo<Result>(agentId, 'group-link', { group }, inviteOnly);
  const data = info.data?.group === group ? info.data : undefined;
  const update = useInboxCommand<Result>(agentId, 'group');
  const [tab, setTab] = useState(0);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(40);
  const [adding, setAdding] = useState(shortcut === 'add');
  const picking = creating || adding;
  const owner = normalizePhone(inboxOwner(useQueryClient(), agentId) || '');
  const wa = useDirectorySource(agentId, scope, true, creating || (adding && !!data && !info.isError));
  const [selection, setSelection] = useState<{ owner: string; numbers: string[] }>({ owner, numbers: [] });
  const [name, setName] = useState<string>();
  const [topic, setTopic] = useState<string>();
  const [newLink, setLink] = useState<Result>();
  const invitation = newLink ?? invite.data;
  const link = invitation?.group === group ? invitation.link : undefined;
  const [notice, setNotice] = useState('');
  const [ask, setAsk] = useState<{ request: Request; prompt: string }>();
  const [photoBusy, setPhotoBusy] = useState(false);
  const busy = update.isPending || photoBusy;
  const label = name ?? data?.name ?? '';
  const members = data?.members || [];
  const requests = data?.requests || [];
  const directory = useMemo(() => picking ? groupDirectory(wa.data, owner, data?.members) : [],
    [picking, wa.data, owner, data?.members]);
  const byNumber = useMemo(() => new Map(directory.map(row => [row.number, row])), [directory]);
  const selected = owner === selection.owner ? selection.numbers.flatMap(number => byNumber.get(number) ?? []) : [];
  const loading = wa.isFetching || (adding && info.isFetching);
  const ready = !loading && !wa.isError && (creating ? !!label.trim() : !!data && !info.isError) && !!selected.length;
  const select = (numbers: string[]) => setSelection({ owner, numbers });
  const endAdding = () => { setAdding(false); select([]); };
  const refresh = () => {
    void wa.refetch();
    if (adding) void info.refetch();
  };
  const review = () => {
    const participants = selected.map(row => row.number);
    if (creating) confirm('Buat grup “' + label.trim() + '” dengan ' + participants.length + ' anggota?',
      { action: 'create', value: label.trim(), participants });
    else confirm('Tambahkan ' + participants.length + ' anggota ke “' + data?.name + '”?', { action: 'add', participants });
  };
  const send = (request: Request) => {
    setNotice('');
    update.mutate({ group, ...request }, {
      onSuccess: result => {
        setAsk(undefined);
        if (creating) {
          if (onCreated && result.group?.endsWith('@g.us')) onCreated(result.group, label.trim());
          else close();
          swalToast(result.failed ? 'Grup dibuat. ' + result.failed + ' anggota belum ditambahkan.' : 'Grup dibuat', result.failed ? 'warning' : 'success');
          return;
        }
        if (result.link) { setLink(result); return; }
        if (request.action === 'add') {
          if (shortcut === 'add') select([]);
          else endAdding();
          setQuery('');
          if (result.failed) {
            setNotice(result.failed + ' dari ' + request.participants?.length + ' kontak belum ditambahkan oleh WhatsApp.');
            return;
          }
        }
        if (request.action === 'name') setName(undefined);
        if (request.action === 'topic') setTopic(undefined);
        if (request.action === 'photo') onPhotoUpdated?.();
        if (shortcut) close();
        swalToast('Grup diperbarui');
      },
      onError: error => {
        setAsk(undefined);
        if (request.action === 'reset_invite') setLink({ group });
        if (request.participants && (error as { response?: { status?: number } }).response?.status === 409) void wa.refetch();
      },
    });
  };
  const confirm = (prompt: string, request: Request) => setAsk({ prompt, request });
  const changePhoto = async (file: File) => {
    setPhotoBusy(true);
    try { confirm('Gunakan foto ini untuk grup?', { action: 'photo', photo: await groupPhoto(file) }); }
    catch { setNotice('Pilih foto JPG, PNG, atau WebP hingga 8 MB.'); }
    finally { setPhotoBusy(false); }
  };
  const people = (tab === 1 ? requests : members).filter(p =>
    (personLabel(p) + ' ' + (p.number || '')).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const nameField = <TextField fullWidth label="Nama grup" value={label} slotProps={{ htmlInput: { maxLength: 25 } }}
    onChange={e => setName(e.target.value)} disabled={busy} />;
  const renderPerson = (person: Person) => {
    const title = personLabel(person);
    const who = person.number && person.name ? title + ' (+' + person.number + ')' : title;
    const memberAction = (action: string, text: string, prompt: string, danger = false) =>
      <Button size="small" key={action} disabled={busy} color={danger ? 'error' : 'primary'}
        onClick={() => confirm(prompt + ' ' + who + '?', { action, value: person.id })}>{text}</Button>;
    return <Box key={person.id} sx={{ py: 1 }}>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
        <Avatar sx={{ width: 34, height: 34, fontSize: 15, bgcolor: 'action.selected', color: 'text.primary' }}>{title[0]?.toUpperCase()}</Avatar>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="body2" noWrap title={who} sx={{ fontWeight: 500 }}>{title}{person.self ? ' · Anda' : ''}</Typography>
          <Typography variant="caption" color="text.secondary">{[
            person.number && person.name ? '+' + person.number : '',
            person.requested ? new Date(person.requested).toLocaleDateString('id-ID') : person.owner ? 'Pemilik' : person.admin ? 'Admin' : 'Anggota',
          ].filter(Boolean).join(' · ')}</Typography>
        </Box>
      </Stack>
      {!person.self && !person.owner && <Stack direction="row" sx={{ justifyContent: 'end', gap: .5, flexWrap: 'wrap' }}>
        {tab === 1 ? <>
          {memberAction('reject', 'Tolak', 'Tolak permintaan dari', true)}
          {memberAction('approve', 'Terima', 'Terima permintaan dari')}
        </> : <>
          {person.admin ? memberAction('demote', 'Cabut admin', 'Cabut akses admin dari') : memberAction('promote', 'Jadikan admin', 'Berikan akses admin kepada')}
          {memberAction('remove', 'Keluarkan', 'Keluarkan dari grup', true)}
        </>}
      </Stack>}
    </Box>;
  };
  const topicField = <TextField label="Deskripsi grup" autoFocus={shortcut === 'topic'} multiline minRows={shortcut ? 4 : 2}
    maxRows={5} value={topic ?? data?.topic ?? ''} onChange={e => setTopic(e.target.value)} slotProps={{ htmlInput: { maxLength: 2048 } }} />;
  const photoButton = <Button component="label" variant={shortcut === 'photo' ? 'contained' : 'text'} disabled={busy}>
    Ganti foto
    <input hidden type="file" accept="image/jpeg,image/png,image/webp"
      onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void changePhoto(file); }} />
  </Button>;
  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      swalToast('Tautan disalin');
    } catch { setNotice('Salin tautan dari kolom undangan.'); }
  };
  const inviteControls = !link ? <Button disabled={busy} onClick={() => send({ action: 'invite' })}>Lihat tautan undangan</Button> : <>
    <TextField size="small" multiline fullWidth maxRows={4} label="Tautan undangan" value={link}
      sx={{ '& textarea': { overflowWrap: 'anywhere', fontSize: 14, lineHeight: 1.5 } }}
      slotProps={{ input: { readOnly: true } }} onFocus={e => e.target.select()} />
    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, justifyContent: 'space-between', alignItems: 'center' }}>
      <Button variant={inviteOnly ? 'contained' : 'text'} disableElevation disabled={busy} startIcon={<CopyIcon />}
        sx={{ borderRadius: '22px', minHeight: 40 }} onClick={() => void copyLink()}>Salin tautan</Button>
      {invitation?.can_reset_invite && <Button color="error" disabled={busy} onClick={() => confirm('Buat tautan baru? Tautan lama tidak akan berfungsi.', { action: 'reset_invite' })}>Ganti tautan</Button>}
    </Stack>
  </>;
  const title = creating ? 'Buat grup' : adding ? 'Tambah anggota' : inviteOnly ? 'Undang via tautan'
    : shortcut === 'topic' ? 'Deskripsi grup' : shortcut === 'photo' ? 'Foto grup' : 'Kelola grup';
  return <InboxDialog title={title}
    subtitle={data?.name || groupName || (owner ? displayNumber(owner) : 'WhatsApp')} icon={inviteOnly ? <LinkIcon /> : <GroupsIcon />}
    onClose={close} busy={busy} actions={ask ? <>
      <Button disabled={busy} onClick={() => setAsk(undefined)}>Batal</Button>
      <Button variant="contained" disabled={busy || (!!ask.request.participants && (!ready || selected.length !== ask.request.participants.length))}
        onClick={() => send(ask.request)}>Konfirmasi</Button>
    </> : <>
      <Button disabled={busy} onClick={adding && !shortcut ? endAdding : close}>{picking || shortcut === 'topic' ? 'Batal' : 'Selesai'}</Button>
      {shortcut === 'topic' && <Button variant="contained" disabled={busy || !data || info.isError || topic == null || topic === data.topic}
        onClick={() => send({ action: 'topic', value: topic })}>Simpan deskripsi</Button>}
      {picking && <Button variant="contained" disabled={busy || !ready} onClick={review}>
        {creating ? 'Buat grup' : 'Tambahkan'}
      </Button>}
    </>}>
    {ask ? <Stack spacing={2} sx={{ overflowWrap: 'anywhere' }}><Typography>{ask.prompt}</Typography>
      {ask.request.participants && <>
        {selected.length !== ask.request.participants.length && <Alert severity="warning">Daftar kontak berubah. Periksa pilihan Anda.</Alert>}
        <Stack sx={{ maxHeight: '40dvh', overflowY: 'auto', scrollbarWidth: 'thin' }} divider={<Divider />}>
          {selected.map(row => <Box key={row.number} sx={{ py: 1 }}>
            {row.name && <Typography variant="body2" sx={{ fontWeight: 500 }}>{row.name}</Typography>}
            <Typography variant="body2" color="text.secondary">{displayNumber(row.number)}</Typography>
          </Box>)}
        </Stack>
      </>}
      {ask.request.photo && <Avatar alt="Foto grup baru" src={'data:image/jpeg;base64,' + ask.request.photo} sx={{ width: 128, height: 128, alignSelf: 'center' }} />}</Stack> :
      <Stack spacing={2}>
        {update.isError && <Alert severity="error">{inboxPrivacyError(update.error, 'Perubahan belum dikonfirmasi. Periksa grup di WhatsApp.')}</Alert>}
        {notice && <Alert severity="warning">{notice}</Alert>}
        {inviteOnly ? invite.isLoading ? <LinearProgress /> : <>
          <Typography variant="body2" color="text.secondary">Bagikan tautan ini hanya kepada calon anggota.</Typography>
          {invite.isError && !link && <Alert severity="warning">{inboxPrivacyError(invite.error, 'Tautan belum tersedia.')}</Alert>}
          {inviteControls}
        </> : adding && info.isLoading ? <LinearProgress /> : picking ? <>
          {creating && nameField}
          {!loading && !wa.isError && selected.length < selection.numbers.length &&
            <Alert severity="info">Pilihan diperbarui. Beberapa kontak sudah bergabung atau tidak tersedia.</Alert>}
          {wa.isError || (adding && (info.isError || !data)) ?
            <Alert severity="warning" action={<Button onClick={refresh}>Coba lagi</Button>}>
              {inboxPrivacyError(wa.error || info.error, 'Daftar kontak belum tersedia.')}
            </Alert> :
            <GroupContactPicker contacts={directory} selected={selected} onChange={select}
              fetching={loading} refresh={refresh} emptyText={adding && wa.data?.length ?
                'Tidak ada kontak lain yang bisa ditambahkan.' : 'Belum ada kontak WhatsApp. Simpan kontak di WhatsApp lalu muat ulang.'} />}
        </> : info.isLoading ? <LinearProgress /> : !data || info.isError ?
          <Alert severity="warning" action={<Button onClick={() => void info.refetch()}>Coba lagi</Button>}>
            {inboxPrivacyError(info.error, 'Data grup belum tersedia.')}</Alert> : shortcut === 'topic' ? topicField :
          shortcut === 'photo' ? <Stack spacing={1.5} sx={{ alignItems: 'center' }}>
            <Typography variant="body2" color="text.secondary">JPG, PNG, atau WebP hingga 8 MB</Typography>
            {photoButton}
          </Stack> : <>
          <Tabs value={tab} variant="scrollable" allowScrollButtonsMobile onChange={(_, value) => { setTab(value); setLimit(40); setQuery(''); setNotice(''); }}
            sx={{ borderBottom: '1px solid', borderColor: 'divider', '& .MuiTab-root': { px: 1.25, minWidth: 0 } }}>
            <Tab label={'Anggota (' + members.length + ')'} /><Tab label={'Permintaan' + (requests.length ? ' (' + requests.length + ')' : '')} /><Tab label="Pengaturan" />
          </Tabs>
          {tab === 0 && <Button startIcon={<PersonAddIcon />} disabled={busy} sx={{ alignSelf: 'flex-start', borderRadius: 5 }}
            onClick={() => { setNotice(''); setAdding(true); }}>Tambah anggota</Button>}
          {tab < 2 ? tab === 1 && data.requests_unavailable ?
            <Alert severity="info" action={<Button onClick={() => void info.refetch()}>Muat ulang</Button>}>Permintaan belum tersedia.</Alert> : <>
            <Stack direction="row" spacing={1}>
              <TextField fullWidth size="small" type="search" placeholder="Cari nama atau nomor" slotProps={{ htmlInput: { 'aria-label': 'Cari anggota' } }}
                value={query} onChange={e => { setQuery(e.target.value); setLimit(40); }} />
              {tab === 0 && <Button startIcon={<DownloadIcon />} disabled={!members.length} onClick={() => exportMembers(members)}>CSV</Button>}
            </Stack>
            {!people.length && <Typography variant="body2" color="text.secondary">{query ? 'Tidak ditemukan.' : tab === 1 ? 'Belum ada permintaan masuk.' : 'Belum ada anggota.'}</Typography>}
            <Stack divider={<Divider />}>{people.slice(0, limit).map(renderPerson)}</Stack>
            {people.length > limit && <Button onClick={() => setLimit(limit + 40)}>Muat anggota lainnya</Button>}
          </> : <>
            <Stack direction="row" spacing={1}>{nameField}
              <Button disabled={busy || !label.trim() || label === data.name} onClick={() => send({ action: 'name', value: label })}>Simpan</Button>
            </Stack>
            {topicField}
            <Stack direction="row" sx={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              {photoButton}
              <Button disabled={busy || topic == null || topic === data.topic} onClick={() => send({ action: 'topic', value: topic })}>Simpan deskripsi</Button>
            </Stack>
            <Divider />
            {([['announce', 'Hanya admin dapat mengirim pesan'], ['locked', 'Hanya admin dapat mengedit info'], ['approval', 'Setujui anggota baru']] as const).map(([key, text]) =>
              <FormControlLabel key={key} label={text} labelPlacement="start" sx={{ mx: 0, justifyContent: 'space-between', '& .MuiFormControlLabel-label': { fontSize: 14 } }}
                control={<Switch checked={data[key]} disabled={busy || info.isFetching} onChange={(_, enabled) => send({ action: key, enabled })} />} />)}
            <Divider />
            {inviteControls}
          </>}
        </>}
      </Stack>}
  </InboxDialog>;
}
