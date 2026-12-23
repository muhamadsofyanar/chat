// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useId, useState } from 'react';
import {
  Alert, Box, Button, ButtonBase, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, InputAdornment, InputBase, Stack, TextField, Tooltip, Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import CheckIcon from '@mui/icons-material/CheckRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import LabelIcon from '@mui/icons-material/LabelRounded';
import LabelOutlinedIcon from '@mui/icons-material/LabelOutlined';
import SearchIcon from '@mui/icons-material/SearchRounded';
import SyncIcon from '@mui/icons-material/SyncRounded';
import { useChatLabels, useCreateWhatsAppLabel, useLabels, useSetChatLabel } from '../../hooks';
import { swalToast } from '../../services/swal';
import { workspaceColors, workspaceFont } from '../../theme/workspace';
import { WA_LABEL_COLORS, waLabelColor } from './palette';

type Props = {
  open: boolean;
  onClose: () => void;
  agentId: number;
  sender: string;
  contactName: string;
};

const colorNames = [
  'Merah koral', 'Biru', 'Kuning', 'Ungu', 'Hijau', 'Jingga', 'Toska', 'Merah muda', 'Lavender', 'Merah',
  'Biru langit', 'Jingga muda', 'Kuning muda', 'Hijau limau', 'Hijau mint', 'Hijau laut', 'Biru muda',
  'Biru pastel', 'Ungu muda', 'Cokelat muda',
];
const inset = { xs: 2, sm: 3 };
const actions = {
  px: inset, pt: 1.5, pb: { xs: 2, sm: 2.5 }, borderTop: 0, flexWrap: 'nowrap', gap: 1,
  '& .MuiButton-root': { minHeight: 42, borderRadius: '24px', whiteSpace: 'nowrap', px: { xs: 1.75, sm: 2.5 } },
};

function NewLabel({ agentId, sender, onCancel, onCreated }: {
  agentId: number;
  sender: string;
  onCancel: () => void;
  onCreated: (name: string) => void;
}) {
  const create = useCreateWhatsAppLabel(agentId, sender);
  const [draft, setDraft] = useState('');
  const [color, setColor] = useState(0);
  const name = draft.trim();
  return <Box component="form" sx={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}
    onSubmit={async event => {
      event.preventDefault();
      if (!name || create.isPending) return;
      try {
        await create.mutateAsync({ name, color });
        onCreated(name);
        swalToast('Label dibuat. Centang untuk menambahkannya ke chat.');
      } catch (error) {
        swalToast((error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Label belum bisa dibuat.', 'error');
      }
    }}>
    <DialogContent sx={{ px: inset, pt: 1, pb: 1.5, overscrollBehavior: 'contain' }}>
      <TextField autoFocus fullWidth label="Nama label" value={draft} disabled={create.isPending}
        onChange={event => setDraft(event.target.value)}
        slotProps={{ htmlInput: { maxLength: 40 }, input: {
          startAdornment: <InputAdornment position="start"><LabelIcon sx={{ color: waLabelColor(color) }} /></InputAdornment>,
          endAdornment: <InputAdornment position="end"><Typography variant="caption">{draft.length}/40</Typography></InputAdornment>,
        } }} sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }} />
      <Typography sx={{ mt: 2.5, mb: 1, fontSize: 14, fontWeight: 500 }}>Warna label</Typography>
      <Box role="group" aria-label="Warna label" sx={{ display: 'grid', rowGap: .5,
        gridTemplateColumns: { xs: 'repeat(5, 1fr)', sm: 'repeat(10, 1fr)' } }}>
        {WA_LABEL_COLORS.map((hex, index) => <Tooltip key={hex} title={colorNames[index]}>
          <ButtonBase type="button" aria-label={`Warna label ${index + 1}, ${colorNames[index]}`}
            aria-pressed={color === index} onClick={() => setColor(index)} disabled={create.isPending}
            sx={{ height: 44, borderRadius: '22px', '&:hover': { bgcolor: 'action.hover' },
              '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' } }}>
            <Box sx={{ bgcolor: hex, color: '#1f1f1f', width: 28, height: 28, borderRadius: '50%', display: 'grid',
              placeItems: 'center', outline: color === index ? '2px solid' : undefined, outlineColor: 'text.primary', outlineOffset: 2 }}>
              {color === index && <CheckIcon fontSize="small" />}
            </Box>
          </ButtonBase>
        </Tooltip>)}
      </Box>
    </DialogContent>
    <DialogActions sx={actions}>
      <Button type="button" onClick={onCancel} disabled={create.isPending}>Batal</Button>
      <Button type="submit" variant="contained" disabled={!name || create.isPending}
        startIcon={create.isPending && <CircularProgress color="inherit" size={16} />}>Buat</Button>
    </DialogActions>
  </Box>;
}

export default function ChatLabelsDialog({ open, onClose, agentId, sender, contactName }: Props) {
  const id = useId();
  const colors = workspaceColors(useTheme().palette.mode);
  const labelsQuery = useChatLabels(agentId, sender, open);
  const setLabel = useSetChatLabel(agentId, sender);
  const sync = useLabels(agentId);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);

  const labels = labelsQuery.data?.data || [];
  const capability = labelsQuery.data?.capability;
  const connected = !!capability?.connected;
  const term = search.trim().toLowerCase();
  const visible = labels.filter(label => label.name.toLowerCase().includes(term));
  const busy = sync.isPending || setLabel.isPending;
  const title = creating ? 'Buat label baru' : 'Label untuk ' + contactName;

  const toggle = async (labelId: string, labeled: boolean) => {
    try {
      await setLabel.mutateAsync({ label_id: labelId, labeled });
    } catch (error) {
      swalToast((error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Label belum bisa diubah di WhatsApp.', 'error');
    }
  };

  return <Dialog open={open} onClose={onClose} aria-labelledby={id} maxWidth={false}
    slotProps={{ paper: { sx: {
      width: 488, m: { xs: 1.5, sm: 3 }, maxWidth: 'calc(100% - 24px)',
      maxHeight: { xs: 'calc(100dvh - 24px)', sm: 'calc(100dvh - 48px)' },
      borderRadius: { xs: '24px', sm: '28px' }, border: 0, bgcolor: colors.surface,
      color: colors.text, boxShadow: colors.shadow, fontFamily: workspaceFont, overflow: 'hidden',
    } } }}>
    <Stack direction="row" sx={{ alignItems: 'center', px: inset, py: { xs: 1.75, sm: 2.5 }, gap: 1.5 }}>
      <Box aria-hidden sx={{ width: 44, height: 44, borderRadius: '50%', display: { xs: 'none', sm: 'grid' },
        flexShrink: 0, placeItems: 'center', bgcolor: colors.selected, color: colors.onSelected }}>
        <LabelOutlinedIcon />
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <DialogTitle id={id} title={title} sx={{ p: 0, border: 0, lineHeight: 1.3, fontSize: { xs: 19, sm: 22 },
          fontWeight: 400, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{title}</DialogTitle>
        {(creating || capability?.can_label) && <Typography sx={{ color: colors.secondary, mt: .25, fontSize: 13 }}>
          {creating ? 'Label baru disimpan di WhatsApp.' : 'Otomatis dikirim ke WhatsApp.'}
        </Typography>}
      </Box>
      <IconButton aria-label="Tutup" onClick={onClose} sx={{ width: 44, height: 44, color: colors.secondary }}><CloseIcon /></IconButton>
    </Stack>
    {creating ? <NewLabel agentId={agentId} sender={sender} onCancel={() => setCreating(false)}
      onCreated={name => { setCreating(false); setSearch(name); }} /> : <>
      {labelsQuery.data && <Stack direction="row" sx={{ alignItems: 'center', gap: 1, px: inset, pb: 1.25 }}>
        <InputBase value={search} onChange={event => setSearch(event.target.value)}
          placeholder="Cari label" inputProps={{ 'aria-label': 'Cari label' }}
          startAdornment={<SearchIcon sx={{ color: colors.secondary, mr: 1.25 }} />}
          endAdornment={search && <IconButton aria-label="Hapus pencarian" onClick={() => setSearch('')}><CloseIcon fontSize="small" /></IconButton>}
          sx={{ flex: 1, minWidth: 0, bgcolor: colors.search, borderRadius: '24px', height: 44, pl: 2, pr: .5,
            fontSize: 14, '& input::placeholder': { color: colors.secondary, opacity: 1 },
            '&.Mui-focused': { outline: '2px solid', outlineColor: colors.primary } }} />
        <Tooltip title="Sinkronkan dari WhatsApp">
          <Box component="span"><IconButton aria-label="Sinkronkan dari WhatsApp" disabled={busy || !connected}
            onClick={() => sync.mutate(undefined, {
              onSuccess: () => swalToast('Label disinkronkan dari WhatsApp.'),
              onError: () => swalToast('Label belum bisa disinkronkan dari WhatsApp.', 'warning'),
            })} sx={{ color: colors.secondary, width: 44, height: 44 }}>
            {sync.isPending ? <CircularProgress size={20} /> : <SyncIcon />}
          </IconButton></Box>
        </Tooltip>
      </Stack>}
      <DialogContent sx={{ px: { xs: 1, sm: 1.5 }, py: .5, overscrollBehavior: 'contain', scrollbarWidth: 'thin' }}>
        {labelsQuery.isPending ? (
          <Stack sx={{ alignItems: 'center', py: 4 }}><CircularProgress size={26} /></Stack>
        ) : labelsQuery.isError ? (
          <Stack spacing={1.5} sx={{ mx: 1, py: 1 }}>
            <Alert severity="error">Label belum dapat dimuat.</Alert>
            <Button onClick={() => void labelsQuery.refetch()}>Coba lagi</Button>
          </Stack>
        ) : <>
          {!capability?.can_label && <Alert severity="warning" sx={{ mx: 1, mb: 1 }}>
            {connected ? 'Buat label pertama atau sinkronkan dari WhatsApp.' : 'Sambungkan WhatsApp untuk mengubah label.'}
          </Alert>}
          {!visible.length && <Typography role="status" sx={{ textAlign: 'center', color: colors.secondary, fontSize: 14, py: 3 }}>
            {term ? 'Label tidak ditemukan.' : 'Belum ada label.'}
          </Typography>}
          {visible.map(label => {
            const pending = setLabel.isPending && setLabel.variables.label_id === label.label_id;
            const enabled = capability?.can_label && !busy && !labelsQuery.isFetching;
            return <Box component="label" key={label.label_id} sx={{
              display: 'flex', alignItems: 'center', gap: 1.25, minHeight: 46, mb: .25, pl: .5, pr: 2,
              cursor: enabled ? 'pointer' : 'default', borderRadius: '24px',
              bgcolor: label.member ? alpha(colors.primary, .1) : undefined,
              '&:hover': enabled ? { bgcolor: label.member ? alpha(colors.primary, .16) : colors.hover } : {},
              '&:focus-within': { outline: '2px solid', outlineColor: colors.primary, outlineOffset: -2 },
            }}>
              <Checkbox checked={!!label.member} disabled={!enabled} onChange={event => void toggle(label.label_id, event.target.checked)}
                slotProps={{ input: { 'aria-label': label.name } }}
                sx={{ color: colors.secondary, mr: -.75, '&.Mui-checked': { color: colors.primary } }} />
              <LabelIcon sx={{ color: waLabelColor(label.color), fontSize: 21 }} />
              <Typography component="span" title={label.name} sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', py: .75,
                fontSize: 14, fontWeight: label.member ? 500 : 400 }}>{label.name}</Typography>
              {pending ? <CircularProgress size={16} /> : <Typography component="span" sx={{ color: colors.secondary, fontSize: 12,
                fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{label.count} chat</Typography>}
            </Box>;
          })}
        </>}
      </DialogContent>
      <DialogActions sx={{ ...actions, justifyContent: 'space-between', '& .MuiButton-text': { pl: 1, pr: 1.25 } }}>
        <Button disabled={!connected || busy} startIcon={<AddIcon />} onClick={() => setCreating(true)}>Buat label baru</Button>
        <Button variant="contained" onClick={onClose}>Selesai</Button>
      </DialogActions>
    </>}
  </Dialog>;
}
