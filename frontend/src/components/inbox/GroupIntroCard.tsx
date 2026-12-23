// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Avatar, Box, Button, IconButton, Skeleton, Stack, Tooltip, Typography, useTheme } from '@mui/material';
import CameraIcon from '@mui/icons-material/PhotoCameraOutlined';
import GroupIcon from '@mui/icons-material/GroupsRounded';
import EditIcon from '@mui/icons-material/EditOutlined';
import PersonAddIcon from '@mui/icons-material/PersonAddAltOutlined';
import LinkIcon from '@mui/icons-material/LinkRounded';
import { workspaceColors, workspaceFont } from '../../theme/workspace';
import { groupCreationLabel, type GroupIntro, type GroupShortcut } from './groupTools';
import { profilePictureURL } from './mediaDownload';
import { useInboxInfo } from './useInboxTools';

export type GroupIntroProps = {
  agentId: number; group: string; name?: string; mediaToken: string; photoVersion?: number; connected: boolean; selecting?: boolean;
  activity?: string; onAction?: (action: GroupShortcut) => void;
};

export default function GroupIntroCard({ agentId, group, name, mediaToken, photoVersion, connected, selecting, activity, onAction }: GroupIntroProps) {
  const colors = workspaceColors(useTheme().palette.mode);
  const query = useInboxInfo<GroupIntro>(agentId, 'group-intro', { group }, connected);
  const info = query.data?.group === group ? query.data : undefined;
  const action = connected && !query.isError && info && !info.left ? onAction : undefined;
  const edit = (info?.can_edit_info ?? info?.admin) ? action : undefined;
  const invite = (info?.can_add_members ?? info?.admin) ? action : undefined;
  const [expanded, setExpanded] = useState(false);
  const topic = info?.topic?.trim();
  const photo = profilePictureURL(agentId, group, mediaToken, photoVersion);
  const meta = info && !info.left && [info.count + ' anggota', info.contacts != null && info.contacts + ' kontak'].filter(Boolean).join(' · ');
  const created = info && groupCreationLabel(info);
  const button = { fontFamily: workspaceFont, fontSize: 14, fontWeight: 500, textTransform: 'none',
    borderRadius: '24px', minHeight: 42, boxShadow: 'none', lineHeight: 1.25, px: 1.5 };
  return <Box data-group-intro inert={selecting} component="section" aria-label="Info grup" sx={{
    width: 'min(404px, calc(100% - 32px))', mx: 'auto', mt: 1, mb: 1.5, p: { xs: 2.25, sm: 3 },
    textAlign: 'center', bgcolor: colors.surface, color: colors.text, fontFamily: workspaceFont,
    borderRadius: { xs: '24px', sm: '28px' }, border: '1px solid', borderColor: colors.border,
    boxShadow: colors.shadow, overflowWrap: 'anywhere', '& .MuiTypography-root': { fontFamily: workspaceFont },
  }}>
    <Box sx={{ position: 'relative', width: 72, mx: 'auto', mb: 1.5 }}>
      <Avatar data-inbox-private="photos" src={photo} alt="" sx={{
        width: 72, height: 72, bgcolor: colors.selected, color: colors.onSelected,
      }}><GroupIcon sx={{ fontSize: 38 }} /></Avatar>
      {edit && <Tooltip title="Ganti foto grup">
        <IconButton aria-label="Ganti foto grup" onClick={() => edit('photo')} sx={{
          position: 'absolute', right: -5, bottom: -2, width: 34, height: 34, p: 0,
          bgcolor: colors.primary, color: colors.onPrimary, border: '3px solid', borderColor: colors.surface,
          '&:hover, &:focus-visible': { bgcolor: colors.onSelected, color: colors.selected },
        }}><CameraIcon sx={{ fontSize: 17 }} /></IconButton>
      </Tooltip>}
    </Box>
    <Typography data-inbox-private="contact" component="h3" sx={{ m: 0, fontSize: { xs: 20, sm: 22 }, fontWeight: 500, lineHeight: 1.3 }}>
      {info?.name || name || 'Grup WhatsApp'}
    </Typography>
    {query.isLoading && !info ? <Stack aria-label="Memuat info grup" role="status" sx={{ alignItems: 'center', mt: 1 }}>
      <Skeleton width="46%" /><Skeleton width="72%" />
    </Stack> : <>
      {meta && <Typography sx={{ mt: .5, color: colors.secondary, fontSize: 14 }}>{meta}</Typography>}
      {info?.added_by && <Typography data-inbox-private="contact" sx={{ mt: 1.25, fontSize: 14 }}>Ditambahkan oleh {info.added_by}</Typography>}
      {(created || activity) && <Typography data-inbox-private="contact" sx={{ mt: info?.added_by ? .25 : 1, color: colors.secondary, fontSize: 13 }}>
        {created || activity}
      </Typography>}
      {topic && <Box data-inbox-private="contact" sx={{ mt: 1.5, bgcolor: colors.muted, px: 1.75, py: 1.25, borderRadius: '14px' }}>
        <Typography sx={{ fontSize: 14, whiteSpace: 'pre-line', textAlign: 'left' }}>{expanded || topic.length <= 146 ? topic : topic.slice(0, 146) + '…'}</Typography>
        {topic.length > 146 && <Button size="small" aria-expanded={expanded} sx={{ color: colors.primary }}
          onClick={() => setExpanded(value => !value)}>{expanded ? 'Tutup' : 'Selengkapnya'}</Button>}
      </Box>}
      {edit && <Button onClick={() => edit('topic')} startIcon={<EditIcon />} sx={{ ...button, minHeight: 38, color: colors.primary, mt: .75,
        '& .MuiButton-startIcon svg': { fontSize: 17 }, '&:hover': { bgcolor: colors.hover } }}>
        {topic ? 'Edit deskripsi' : 'Tambah deskripsi'}
      </Button>}
      {invite ? <Stack spacing={1} sx={{ mt: 1.75 }}>
        <Button variant="contained" disableElevation startIcon={<PersonAddIcon />} onClick={() => invite('add')}
          sx={{ ...button, bgcolor: colors.primary, color: colors.onPrimary, '&:hover': { bgcolor: colors.primary, filter: 'brightness(.94)' } }}>
          Tambah anggota
        </Button>
        <Button variant="outlined" startIcon={<LinkIcon />} onClick={() => invite('invite')}
          sx={{ ...button, color: colors.primary, borderColor: colors.border, '&:hover': { bgcolor: colors.hover, borderColor: colors.primary } }}>
          Undang ke grup via tautan
        </Button>
      </Stack> : action && <Typography sx={{ mt: 1.5, fontSize: 13, color: colors.secondary }}>
        Pengaturan grup membatasi undangan dan penambahan anggota.
      </Typography>}
      {connected && (query.isError || !info) && <Button disabled={query.isFetching} sx={{ ...button, color: colors.primary, mt: .75 }}
        onClick={() => void query.refetch()}>Muat ulang info grup</Button>}
    </>}
  </Box>;
}
