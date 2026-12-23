// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { isAxiosError } from 'axios';
import {
  Alert, Avatar, Box, Button, ButtonBase, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, IconButton, InputBase, Stack, Tooltip, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import CheckIcon from '@mui/icons-material/CheckCircleRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import DeleteIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditIcon from '@mui/icons-material/EditOutlined';
import NumbersIcon from '@mui/icons-material/ContactPhoneOutlined';
import SearchIcon from '@mui/icons-material/SearchRounded';
import { whatsappStatusLabel } from '../../services/whatsappConnection';
import { swalToast } from '../../services/swal';
import type { Agent } from '../../types';

interface Props {
  agents: Agent[];
  agentId: number;
  statuses: Record<number, string>;
  loading: boolean;
  error: boolean;
  deleting: boolean;
  onRetry: () => void;
  onSelect: (id: number) => void;
  onRename: (agent: Agent) => void;
  onDelete: (id: number) => Promise<void>;
  onAdd: () => void;
  onClose: () => void;
}

const label = (agent: Agent) => agent.name?.trim() || 'CS ' + agent.id;
const phone = (agent: Agent) => agent.number ? '+' + agent.number.replace(/^\+/, '') : 'Belum ditautkan';
const colors = ['#0b57d0', '#137333', '#8430ce', '#ad3b00', '#006c75'];
const padding = { xs: 2, sm: 3 };

export default function ManageNumbersDialog(p: Props) {
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<Agent | null>(null);
  const [error, setError] = useState('');
  const query = search.trim().toLocaleLowerCase('id-ID');
  const digits = /^[+()\d\s.-]+$/.test(query) ? query.replace(/\D/g, '').replace(/^0/, '62') : '';
  const visible = p.agents.filter(a => !query || label(a).toLocaleLowerCase('id-ID').includes(query)
    || !!(digits && a.number?.replace(/\D/g, '').includes(digits)));
  const online = p.agents.filter(a => p.statuses[a.id] === 'connected').length;
  const last = p.agents.length <= 1;
  const close = () => {
    if (p.deleting) return;
    if (target) { setTarget(null); setError(''); }
    else p.onClose();
  };
  const remove = async () => {
    if (!target || p.deleting || last || !p.agents.some(a => a.id === target.id)) return;
    try {
      setError('');
      await p.onDelete(target.id);
      setTarget(null);
      setSearch('');
      swalToast('Nomor dihapus.', 'success');
    } catch (e) {
      setError((isAxiosError(e) && e.response?.data?.error) || 'Nomor belum bisa dihapus. Coba lagi.');
    }
  };

  return <Dialog open onClose={close} fullWidth maxWidth={false} aria-labelledby="manage-numbers-title"
    slotProps={{ paper: { sx: {
      m: { xs: 1.5, sm: 3 }, width: target ? 480 : 620, maxWidth: 'calc(100% - 24px)',
      maxHeight: 'calc(100dvh - 32px)', border: 0, borderRadius: '28px', overflow: 'hidden',
    } } }}>
    <Stack direction="row" sx={{ alignItems: 'center', gap: 1.5, px: padding, pt: { xs: 2, sm: 2.75 }, pb: 2 }}>
      <Box aria-hidden sx={{ display: { xs: 'none', sm: 'grid' }, placeItems: 'center', width: 44, height: 44, borderRadius: '50%',
        bgcolor: target ? 'action.hover' : 'var(--workspace-selected)', color: target ? 'error.main' : 'var(--workspace-on-selected)' }}>
        {target ? <DeleteIcon /> : <NumbersIcon />}
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <DialogTitle id="manage-numbers-title" sx={{ p: 0, border: 0, fontSize: { xs: 20, sm: 23 }, lineHeight: 1.3 }}>
          {target ? 'Hapus nomor WhatsApp?' : 'Kelola nomor WhatsApp'}
        </DialogTitle>
        {!target && !p.loading && !p.error && <Typography variant="body2" color="text.secondary" sx={{ mt: .35 }}>
          {p.agents.length} nomor terdaftar · {online} online
        </Typography>}
      </Box>
      <IconButton aria-label={target ? 'Batalkan penghapusan' : 'Tutup pengelola nomor'} onClick={close} disabled={p.deleting}><CloseIcon /></IconButton>
    </Stack>
    {target ? <>
      <DialogContent sx={{ px: padding, py: 0 }}>
        <Box className="workspace-enter" sx={{ bgcolor: 'var(--color-surface-muted)', borderRadius: '16px', px: 2, py: 1.5, mb: 2, overflowWrap: 'anywhere' }}>
          <Typography sx={{ fontWeight: 500 }}>{label(target)}</Typography>
          <Typography color="text.secondary" variant="body2">{phone(target)}</Typography>
        </Box>
        <Typography variant="body2">Semua pengetahuan, percakapan, dan arsip akun WhatsApp pada nomor CS ini akan dihapus permanen.</Typography>
        {!!error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ borderTop: 0, px: padding, py: 2.5 }}>
        <Button autoFocus onClick={close} disabled={p.deleting}>Batal</Button>
        <Button variant="contained" color="error" disabled={p.deleting || last || !p.agents.some(a => a.id === target.id)} onClick={() => void remove()}>
          {p.deleting ? 'Menghapus…' : 'Hapus nomor'}
        </Button>
      </DialogActions>
    </> : <>
      {p.agents.length > 1 && <Stack direction="row" sx={{
        alignItems: 'center', gap: 1.5, mx: padding, mb: 1.5, pl: 2, pr: 1, minHeight: 48,
        bgcolor: 'var(--workspace-search, var(--color-surface-muted))', borderRadius: '28px',
        '&:focus-within': { outline: '2px solid', outlineColor: 'primary.main', bgcolor: 'background.paper' },
      }}>
        <SearchIcon color="action" />
        <InputBase fullWidth slotProps={{ input: { 'aria-label': 'Cari nama atau nomor WhatsApp' } }} placeholder="Cari nama atau nomor" value={search}
          onChange={e => setSearch(e.target.value)} sx={{ minWidth: 0, fontSize: 15 }} />
        {!!search && <IconButton size="small" aria-label="Hapus pencarian nomor" onClick={() => setSearch('')}><CloseIcon fontSize="small" /></IconButton>}
      </Stack>}
      <DialogContent sx={{ py: .5, px: { xs: 1, sm: 1.5 }, overscrollBehavior: 'contain' }}>
        {p.loading ? <Box sx={{ textAlign: 'center', py: 4 }}><CircularProgress size={24} aria-label="Memuat nomor" /></Box>
          : p.error ? <Alert severity="error" action={<Button onClick={p.onRetry}>Coba lagi</Button>}>Daftar nomor belum bisa dimuat.</Alert>
          : !visible.length ? <Box sx={{ p: 3, textAlign: 'center' }}>
            <Typography>{query ? 'Nomor tidak ditemukan' : 'Belum ada nomor WhatsApp'}</Typography>
            {query ? <Button sx={{ mt: 1 }} onClick={() => setSearch('')}>Lihat semua nomor</Button>
              : <Typography color="text.secondary" variant="body2" sx={{ mt: .5 }}>Tambahkan nomor untuk menghubungkan WhatsApp.</Typography>}
          </Box>
          : <Stack component="ul" aria-label="Daftar nomor WhatsApp" sx={{ listStyle: 'none', p: 0, m: 0, gap: .5 }}>
            {visible.map(a => {
              const name = label(a), selected = a.id === p.agentId, status = p.statuses[a.id];
              const dot = status === 'connected' ? 'success.main' : ['qr','connecting','pairing'].includes(status) ? 'warning.main' : 'text.disabled';
              return <Stack component="li" direction="row" key={a.id} sx={{ alignItems: 'center', pr: { xs: .5, sm: 1 },
                borderRadius: '18px', bgcolor: selected ? 'var(--workspace-selected)' : undefined,
                color: selected ? 'var(--workspace-on-selected)' : 'text.primary',
                '&:hover': { bgcolor: selected ? 'var(--workspace-selected)' : 'var(--workspace-hover)' } }}>
                <ButtonBase aria-pressed={selected} aria-label={`Pilih ${name}, ${phone(a)}, ${whatsappStatusLabel(status)}`}
                  onClick={() => p.onSelect(a.id)}
                  sx={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', textAlign: 'left', gap: { xs: 1, sm: 1.5 },
                    px: { xs: 1, sm: 1.5 }, py: 1.5, borderRadius: '16px', '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' } }}>
                  <Avatar aria-hidden sx={{ width: { xs: 34, sm: 40 }, height: { xs: 34, sm: 40 }, fontSize: 17, color: '#fff', bgcolor: colors[(a.id - 1) % colors.length] }}>
                    {Array.from(name)[0]?.toUpperCase()}
                  </Avatar>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Stack direction="row" sx={{ alignItems: 'center', gap: .75 }}>
                      <Typography title={name} noWrap sx={{ fontSize: 15, fontWeight: 500 }}>{name}</Typography>
                      {selected && <CheckIcon aria-label="Nomor terpilih" sx={{ fontSize: 17, color: 'primary.main' }} />}
                    </Stack>
                    <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1.5, rowGap: .25, mt: .25, fontSize: 13 }}>
                      <Box component="span" sx={{ overflowWrap: 'anywhere' }}>{phone(a)}</Box>
                      <Stack component="span" direction="row" sx={{ alignItems: 'center', gap: .75 }}>
                        <Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', flexShrink: 0, bgcolor: dot }} />
                        {whatsappStatusLabel(status)}
                      </Stack>
                    </Stack>
                  </Box>
                </ButtonBase>
                <Tooltip title="Ganti nama"><IconButton aria-label={'Ganti nama ' + name} onClick={() => p.onRename(a)} sx={{ color: 'inherit' }}><EditIcon fontSize="small" /></IconButton></Tooltip>
                <Tooltip title={last ? 'Minimal satu nomor harus tersisa' : 'Hapus nomor'}>
                  <span><IconButton aria-label={'Hapus nomor ' + name} disabled={last || p.deleting} onClick={() => setTarget(a)}
                    sx={{ color: 'inherit', '&:hover': { color: 'error.main' } }}><DeleteIcon fontSize="small" /></IconButton></span>
                </Tooltip>
              </Stack>;
            })}
          </Stack>}
      </DialogContent>
      <DialogActions sx={{ px: padding, pt: 1.5, pb: 2.25, borderTop: 0, '& .MuiButton-root': { minHeight: 42 } }}>
        <Button onClick={p.onClose}>Tutup</Button>
        <Button variant="contained" startIcon={<AddIcon />} onClick={p.onAdd} disabled={p.loading || p.error}>Tambah nomor</Button>
      </DialogActions>
    </>}
  </Dialog>;
}
