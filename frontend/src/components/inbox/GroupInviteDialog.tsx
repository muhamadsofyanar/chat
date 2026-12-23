// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Alert, Button, LinearProgress, Stack, Typography } from '@mui/material';
import GroupsOutlined from '@mui/icons-material/GroupsOutlined';
import InboxDialog from './InboxDialog';
import { useInboxCommand, useInboxInfo } from './useInboxTools';
import { inboxPrivacyError } from './useInboxPeer';
import { displayNumber } from './contactDirectory';
import { useQueryClient } from '@tanstack/react-query';
import { inboxOwner } from '../../hooks';
import { normalizePhone } from '../../services/phone';

type Invite = {
  name: string; topic?: string; group: string; count?: number; approval?: boolean;
  state: 'preview' | 'member' | 'joined' | 'requested' | 'unconfirmed';
};

export default function GroupInviteDialog({ agentId, code, close, open }: {
  agentId: number; code: string; close: () => void; open: (id: string, name: string) => void;
}) {
  const owner = normalizePhone(inboxOwner(useQueryClient(), agentId) || '');
  const preview = useInboxInfo<Invite>(agentId, 'group-invite', { code });
  const join = useInboxCommand<Invite>(agentId, 'group-invite');
  const info = join.data || preview.data;
  const active = info?.state === 'member' || info?.state === 'joined';
  const name = info?.name || 'Grup WhatsApp';
  const enter = () => { if (info) { close(); open(info.group, name); } };
  return <InboxDialog title="Undangan grup" icon={<GroupsOutlined />} subtitle={owner ? displayNumber(owner) : 'WhatsApp'}
    busy={join.isPending} onClose={close} actions={<>
      <Button disabled={join.isPending} onClick={close}>{info?.state === 'preview' ? 'Batal' : 'Tutup'}</Button>
      {active && <Button variant="contained" onClick={enter}>Buka grup</Button>}
      {info?.state === 'preview' && !join.isError && <Button variant="contained" disabled={join.isPending || preview.isFetching}
        onClick={() => join.mutate({ action: 'join', code, group: info.group })}>
        {info.approval ? 'Minta bergabung' : 'Gabung grup'}
      </Button>}
    </>}>
    <Stack spacing={1.5} sx={{ overflowWrap: 'anywhere' }}>
      {(preview.isFetching || join.isPending) && <LinearProgress />}
      {preview.isError && <Alert severity="warning" action={<Button onClick={() => void preview.refetch()}>Coba lagi</Button>}>
        {inboxPrivacyError(preview.error, 'Undangan belum bisa diperiksa.')}</Alert>}
      {info && <>
        <Typography sx={{ fontWeight: 500, fontSize: 20 }}>{name}</Typography>
        {!!info.count && <Typography variant="body2" color="text.secondary">{info.count.toLocaleString('id-ID')} anggota</Typography>}
        {info.topic && <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', maxHeight: '26dvh', overflowY: 'auto' }}>{info.topic}</Typography>}
        {join.isError ? <Alert severity="warning">{inboxPrivacyError(join.error, 'Periksa status keanggotaan di WhatsApp.')}</Alert>
          : active ? <Alert severity="success">{info.state === 'member' ? 'Anda sudah menjadi anggota.' : 'Anda sudah bergabung.'}</Alert>
          : info.state === 'requested' ? <Alert severity="info">Menunggu persetujuan admin grup.</Alert>
          : info.state === 'unconfirmed' ? <Alert severity="warning">Keanggotaan belum terkonfirmasi. Periksa WhatsApp.</Alert>
          : <Typography variant="body2" color="text.secondary">{info.approval ? 'Perlu persetujuan admin grup.' : 'Gabung dengan nomor WhatsApp ini?'}</Typography>}
      </>}
    </Stack>
  </InboxDialog>;
}
