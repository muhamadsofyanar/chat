// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { isAxiosError } from 'axios';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, Paper, Stack, Tooltip, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import DeleteIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditIcon from '@mui/icons-material/EditOutlined';
import ServiceIcon from '@mui/icons-material/AssignmentOutlined';
import { useAIForms, useAIFormSubmissions, useDeleteAIForm } from '../../hooks';
import type { AIForm } from '../../types';
import { swalToast } from '../../services/swal';
import WorkspaceIllustration from '../common/WorkspaceIllustration';
import AIServiceDialog from './AIServiceDialog';

export default function AIServicePanel({ agentId, aiEnabled }: { agentId: number; aiEnabled: boolean }) {
  const query = useAIForms(agentId);
  const submissions = useAIFormSubmissions(agentId);
  const remove = useDeleteAIForm(agentId);
  const [editor, setEditor] = useState<AIForm | 'new' | null>(null);
  const [target, setTarget] = useState<AIForm | null>(null);
  const forms = query.data || [];
  const active = forms.filter(form => form.enabled).length;
  const clear = () => { if (!remove.isPending) { setTarget(null); remove.reset(); } };
  const confirmRemoval = async () => {
    if (!target || remove.isPending) return;
    try {
      await remove.mutateAsync(target.id);
      setTarget(null);
      swalToast('Layanan dihapus.', 'success');
    } catch { /* The dialog retains the selected service and shows the error. */ }
  };
  return <Stack component="section" aria-labelledby="service-heading" sx={{ gap: 2, minWidth: 0 }}>
    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5 }}>
      <Box sx={{ flex: '1 1 340px' }}>
        <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1.25 }}>
          <Typography id="service-heading" component="h2" sx={{ fontSize: { xs: 20, sm: 22 }, fontWeight: 500 }}>Layanan AI</Typography>
          {query.isSuccess && <Chip size="small" variant="outlined" color={active ? 'primary' : 'default'}
            label={active ? active + ' dari ' + forms.length + ' aktif' : 'Nonaktif'} />}
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>
          Gunakan layanan untuk mencatat booking, pendaftaran, atau permintaan lain setelah pelanggan mengonfirmasi.
        </Typography>
      </Box>
      <Button variant="contained" startIcon={<AddIcon />} disabled={!query.isSuccess} onClick={() => setEditor('new')}>Tambah layanan</Button>
    </Stack>
    {query.isLoading ? <CircularProgress aria-label="Memuat layanan" size={24} /> :
      query.isError ? <Alert severity="error" action={<Button onClick={() => void query.refetch()}>Coba lagi</Button>}>Daftar layanan belum bisa dimuat.</Alert> :
      !forms.length ? <Paper variant="outlined" sx={{ textAlign: 'center', py: { xs: 3, md: 5 }, px: 2, borderRadius: '20px' }}>
        <WorkspaceIllustration kind="knowledge" size={164} />
        <Typography component="h3" sx={{ fontSize: 19, mt: 1, fontWeight: 500 }}>Belum ada layanan</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 470, mx: 'auto', mt: .75 }}>
          Untuk menjawab pertanyaan biasa, cukup isi Pengetahuan. Layanan baru nonaktif sampai Anda mengaktifkannya.
        </Typography>
      </Paper> : <>
        {!aiEnabled && active > 0 && <Alert severity="info">
          Balasan otomatis nonaktif untuk nomor ini. Layanan aktif bisa diuji di Simulasi AI. Pelanggan belum menerima pertanyaan otomatis.
        </Alert>}
        <Paper component="ul" variant="outlined" aria-label="Daftar layanan" sx={{
          listStyle: 'none', m: 0, p: 0, borderRadius: '20px', overflow: 'hidden',
          '& li + li': { borderTop: '1px solid', borderColor: 'divider' },
        }}>
          {forms.map(form => <Box component="li" key={form.id} sx={{
            display: 'grid', alignItems: 'center', columnGap: 1.5, rowGap: 1, px: { xs: 2, sm: 2.5 }, py: 2,
            gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: '40px minmax(0,1fr) auto' }, '&:hover': { bgcolor: 'var(--workspace-hover)' },
          }}>
            <Box sx={{ display: { xs: 'none', sm: 'grid' }, placeItems: 'center', borderRadius: '50%', width: 40, height: 40,
              bgcolor: form.enabled ? 'var(--workspace-selected)' : 'action.hover', color: form.enabled ? 'primary.main' : 'text.secondary' }}><ServiceIcon /></Box>
            <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
              <Stack direction="row" sx={{ alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography sx={{ fontWeight: 500 }}>{form.name}</Typography>
                <Chip size="small" variant="outlined" color={form.enabled ? 'success' : 'default'} label={form.enabled ? 'Aktif' : 'Nonaktif'} />
              </Stack>
              {form.goal && <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{form.goal}</Typography>}
              <Typography variant="caption" color="text.secondary">{form.handoff ? 'Setelah konfirmasi, teruskan ke Butuh CS' : 'Setelah konfirmasi, simpan permintaan'}</Typography>
            </Box>
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'flex-end', gap: 1 }}>
              <Button startIcon={<EditIcon />} onClick={() => setEditor(form)}>Edit</Button>
              <Tooltip title="Hapus layanan"><IconButton aria-label={'Hapus layanan ' + form.name}
                sx={{ '&:hover': { color: 'error.main' } }} onClick={() => setTarget(form)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
            </Stack>
          </Box>)}
        </Paper>
      </>}
    {submissions.isError ? <Alert severity="error" action={<Button onClick={() => void submissions.refetch()}>Coba lagi</Button>}>Permintaan belum bisa dimuat.</Alert> :
      (!!submissions.data?.length || !!forms.length) && <Box sx={{ mt: 1 }}>
        <Typography component="h3" sx={{ fontWeight: 500, fontSize: 18, mb: 1.25 }}>Permintaan terbaru</Typography>
        {submissions.isLoading ? <CircularProgress size={20} aria-label="Memuat permintaan" /> :
         !submissions.data?.length ? <Typography variant="body2" color="text.secondary">Belum ada permintaan yang dikonfirmasi pelanggan.</Typography> :
         <Paper variant="outlined" sx={{ borderRadius: '20px', overflow: 'hidden' }}>
           {submissions.data.slice(0, 5).map(row => <Box key={row.id} component="details" sx={{
             overflowWrap: 'anywhere', '& + details': { borderTop: '1px solid', borderColor: 'divider' },
           }}>
             <Box component="summary" sx={{ p: 2, cursor: 'pointer', fontWeight: 500, '&:hover': { bgcolor: 'var(--workspace-hover)' } }}>
               {row.form?.name || 'Layanan'} · {row.code}
               <Typography component="span" variant="body2" color="text.secondary"> · {row.sender}</Typography>
             </Box>
             <Typography variant="body2" sx={{ px: 2, pb: 2, whiteSpace: 'pre-wrap' }}>{row.summary}</Typography>
           </Box>)}
         </Paper>}
      </Box>}
    {!!editor && <AIServiceDialog agentId={agentId} editingAIForm={editor === 'new' ? undefined : editor} onDismiss={() => setEditor(null)} />}
    <Dialog open={!!target} onClose={clear} aria-labelledby="remove-service" fullWidth maxWidth="xs">
      <DialogTitle id="remove-service">Hapus layanan?</DialogTitle>
      <DialogContent sx={{ overflowWrap: 'anywhere' }}>
        <Typography>Pengisian {target?.name} akan dihentikan. Permintaan yang sudah dikonfirmasi tetap tersimpan.</Typography>
        {remove.isError && <Alert severity="error" sx={{ mt: 1.5 }}>{(isAxiosError(remove.error) && remove.error.response?.data?.error) || 'Layanan belum bisa dihapus.'}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={clear} disabled={remove.isPending}>Batal</Button>
        <Button color="error" variant="contained" disabled={remove.isPending} onClick={() => void confirmRemoval()}>Hapus layanan</Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}
