// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useId, useState } from 'react';
import {
  Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, IconButton,
  ListItemIcon, Menu, MenuItem, Stack, Tooltip, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import InfoIcon from '@mui/icons-material/InfoOutlined';
import MoreIcon from '@mui/icons-material/MoreVert';
import ScheduleIcon from '@mui/icons-material/ScheduleOutlined';
import UploadFileIcon from '@mui/icons-material/UploadFileOutlined';

type Props = {
  total?: number;
  selected: number;
  filtered: boolean;
  busy: boolean;
  onAdd: () => void;
  onImport: () => void;
  onBroadcast?: () => void;
  onSchedule?: () => void;
};

export default function ContactHeader({ total, selected, filtered, busy, onAdd, onImport, onBroadcast, onSchedule }: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [info, setInfo] = useState(false);
  const menuId = useId();
  const actions = [
    {
      icon: <CampaignIcon fontSize="small" />,
      label: selected ? `Blast ${selected} dipilih` : filtered ? 'Blast hasil filter' : 'Blast semua',
      run: onBroadcast,
    },
    {
      icon: <ScheduleIcon fontSize="small" />,
      label: selected ? `Jadwalkan ${selected}` : filtered ? 'Jadwalkan hasil' : 'Jadwalkan semua',
      run: onSchedule,
    },
  ].filter(action => action.run);

  return (
    <Stack direction="row" sx={{ alignItems: 'center', gap: 0.75, mb: 1.75, flexWrap: 'wrap' }}>
      <Typography component="h1" sx={{ fontSize: { xs: 24, md: 28 }, fontWeight: 400, lineHeight: 1.25 }}>
        Kontak
      </Typography>
      {total != null && <Chip label={total.toLocaleString('id-ID')} size="small" aria-label={`${total} kontak`}
        sx={{ ml: 0.25, fontVariantNumeric: 'tabular-nums', border: 0, bgcolor: 'var(--color-surface-muted)' }} />}
      <Tooltip title="Tentang kontak dan status CRM">
        <IconButton aria-label="Tentang kontak dan status CRM" onClick={() => setInfo(true)}
          sx={{ display: 'none', '@container crm-contacts (min-width: 420px)': { display: 'inline-flex' }, color: 'text.secondary' }}>
          <InfoIcon sx={{ fontSize: 19 }} />
        </IconButton>
      </Tooltip>
      <Box sx={{ flex: 1 }} />
      <Stack direction="row" sx={{ display: 'none', '@container crm-contacts (min-width: 840px)': { display: 'flex' }, alignItems: 'center', gap: 1 }}>
        {actions.map(({ icon, label, run }) =>
          <Button key={label} startIcon={icon} onClick={run} disabled={busy} sx={{ px: 1.25 }}>{label}</Button>)}
        {!!actions.length && <Divider orientation="vertical" sx={{ height: 24, mx: 0.75 }} />}
      </Stack>
      <Button variant="outlined" startIcon={<UploadFileIcon />} onClick={onImport}
        sx={{ display: 'none', '@container crm-contacts (min-width: 560px)': { display: 'inline-flex' } }}>
        Impor
      </Button>
      <Button variant="contained" startIcon={<AddIcon />} onClick={onAdd} aria-label="Tambah Kontak"
        sx={{ px: 1.5, '@container crm-contacts (min-width: 420px)': { px: 2.5 } }}>
        Tambah<Box component="span" sx={{ display: 'none', ml: 0.5, '@container crm-contacts (min-width: 420px)': { display: 'inline' } }}>Kontak</Box>
      </Button>
      <IconButton aria-label="Tindakan kontak lainnya" aria-haspopup="menu" aria-expanded={!!anchor}
        aria-controls={anchor ? menuId : undefined} onClick={event => setAnchor(event.currentTarget)}
        sx={{ width: 40, height: 44, '@container crm-contacts (min-width: 840px)': { display: 'none' } }}>
        <MoreIcon />
      </IconButton>
      <Menu id={menuId} anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <MenuItem onClick={() => { setAnchor(null); onImport(); }}><ListItemIcon><UploadFileIcon fontSize="small" /></ListItemIcon>Impor</MenuItem>
        {actions.map(({ icon, label, run }) =>
          <MenuItem key={label} disabled={busy} onClick={() => { setAnchor(null); run?.(); }}>
            <ListItemIcon>{icon}</ListItemIcon>{label}
          </MenuItem>)}
        <MenuItem onClick={() => { setAnchor(null); setInfo(true); }}><ListItemIcon><InfoIcon fontSize="small" /></ListItemIcon>Tentang kontak</MenuItem>
      </Menu>
      <Dialog open={info} onClose={() => setInfo(false)} maxWidth="xs" aria-labelledby={menuId + '-info'}>
        <DialogTitle id={menuId + '-info'}>Tentang kontak</DialogTitle>
        <DialogContent>
          <Typography variant="body2">Kontak berasal dari chat masuk dan impor. Anda bisa mencari nama, catatan, atau nomor yang diawali 08.</Typography>
          <Typography variant="body2" sx={{ mt: 1.5 }}>Pilih status CRM untuk menyaring daftar. AI membantu menilai status dari chat. Jika Anda mengatur status secara manual, AI tidak akan mengubahnya.</Typography>
        </DialogContent>
        <DialogActions><Button onClick={() => setInfo(false)}>Tutup</Button></DialogActions>
      </Dialog>
    </Stack>
  );
}
