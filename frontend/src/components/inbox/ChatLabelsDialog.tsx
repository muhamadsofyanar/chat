// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';
import {
  Alert, Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, Stack, TextField, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import LabelOutlinedIcon from '@mui/icons-material/LabelOutlined';
import SyncIcon from '@mui/icons-material/Sync';
import { useChatLabels, useCreateWhatsAppLabel, useLabels, useSetChatLabel } from '../../hooks';
import { swalToast } from '../../services/swal';

// Indeks warna disimpan persis seperti WhatsApp (0-19). Titik warna di sini
// hanya pratinjau; angka indeksnya yang menentukan warna di aplikasi WA.
export const WA_LABEL_COLORS = [
  '#FF9485', '#FFC46B', '#FFEE58', '#AED581', '#81C784',
  '#4FC3F7', '#64B5F6', '#7986CB', '#BA68C8', '#F06292',
  '#E57373', '#FFB74D', '#FFF176', '#DCE775', '#A5D6A7',
  '#4DB6AC', '#4DD0E1', '#90CAF9', '#B39DDB', '#BCAAA4',
];
export const waLabelColorHex = (value?: number) => WA_LABEL_COLORS[Math.abs(value || 0) % WA_LABEL_COLORS.length];

type Props = {
  open: boolean;
  onClose: () => void;
  agentId: number;
  sender: string;
  contactName: string;
};

export default function ChatLabelsDialog({ open, onClose, agentId, sender, contactName }: Props) {
  const labelsQuery = useChatLabels(agentId, sender, open);
  const setLabel = useSetChatLabel(agentId, sender);
  const createLabel = useCreateWhatsAppLabel(agentId, sender);
  const syncLabels = useLabels(agentId);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(0);
  const [pendingId, setPendingId] = useState('');

  const labels = labelsQuery.data?.data || [];
  const capability = labelsQuery.data?.capability;
  const canLabel = capability?.can_label ?? false;

  const toggle = async (labelId: string, labeled: boolean) => {
    setPendingId(labelId);
    try {
      await setLabel.mutateAsync({ label_id: labelId, labeled });
      swalToast(labeled ? 'Label ditambahkan ke chat ini.' : 'Label dicabut dari chat ini.', 'success');
    } catch (e: unknown) {
      swalToast((e as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Perubahan label belum bisa dikirim ke WhatsApp.', 'error');
    } finally {
      setPendingId('');
    }
  };

  const create = async () => {
    const name = newName.trim();
    if (!name) return;
    try {
      await createLabel.mutateAsync({ name, color: newColor });
      setNewName('');
      swalToast('Label baru dibuat di WhatsApp. Centang untuk memasangnya ke chat ini.', 'success');
    } catch (e: unknown) {
      swalToast((e as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Label baru belum bisa dibuat.', 'error');
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <LabelOutlinedIcon color="primary" /> Label untuk {contactName}
      </DialogTitle>
      <DialogContent>
        {labelsQuery.isPending ? (
          <Stack sx={{ alignItems: 'center', py: 4 }}><CircularProgress size={26} /></Stack>
        ) : labelsQuery.isError ? (
          <Stack spacing={1.5} sx={{ py: 1 }}>
            <Alert severity="error">Label belum dapat dimuat.</Alert>
            <Button variant="outlined" onClick={() => void labelsQuery.refetch()}>Coba lagi</Button>
          </Stack>
        ) : (
          <Stack spacing={2}>
            {capability && !capability.connected && (
              <Alert severity="warning">WhatsApp belum tersambung. Sambungkan nomor dulu untuk mengubah label.</Alert>
            )}
            {capability && capability.connected && !capability.can_label && (
              <Alert severity="warning">
                Nomor ini belum mendukung label, jadi label tidak bisa dipasang atau dicabut.
                Buat satu label dulu lewat tombol Buat label di bawah, atau buat di aplikasi WhatsApp lalu sinkronkan.
              </Alert>
            )}
            {capability?.can_label && (
              <Alert severity="success">Nomor ini mendukung label WhatsApp. Perubahan di sini dikirim ke WhatsApp dan muncul di aplikasi HP.</Alert>
            )}

            {labels.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                Belum ada label. Buat label pertama di bawah ini, atau buat di aplikasi WhatsApp lalu sinkronkan.
              </Typography>
            ) : (
              <Stack>
                {labels.map((label) => (
                  <FormControlLabel
                    key={label.label_id}
                    disabled={!canLabel || pendingId === label.label_id}
                    control={(
                      <Checkbox
                        checked={!!label.member}
                        onChange={(e) => void toggle(label.label_id, e.target.checked)}
                      />
                    )}
                    label={(
                      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                        <Box sx={{ width: 12, height: 12, borderRadius: '50%', bgcolor: waLabelColorHex(label.color), flexShrink: 0 }} />
                        <Typography variant="body2">{label.name}</Typography>
                        <Typography variant="caption" color="text.secondary">{label.count} chat</Typography>
                        {pendingId === label.label_id && <CircularProgress size={14} />}
                      </Stack>
                    )}
                  />
                ))}
              </Stack>
            )}

            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>Buat label baru</Typography>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
                <TextField
                  size="small" fullWidth label="Nama label" value={newName}
                  onChange={(e) => setNewName(e.target.value)} slotProps={{ htmlInput: { maxLength: 40 } }}
                  placeholder="Contoh: Prioritas"
                />
                <Button
                  variant="contained" startIcon={<AddIcon />} disabled={!newName.trim() || createLabel.isPending}
                  onClick={() => void create()} sx={{ borderRadius: '8px', flexShrink: 0 }}
                >
                  Buat
                </Button>
              </Stack>
              <Stack direction="row" spacing={0.75} sx={{ mt: 1.25, flexWrap: 'wrap', gap: 0.75 }}>
                {WA_LABEL_COLORS.map((hex, index) => (
                  <Box
                    key={hex}
                    role="button" aria-label={`Warna label ${index + 1}`} title={`Warna ${index + 1}`}
                    onClick={() => setNewColor(index)}
                    sx={{
                      width: 22, height: 22, borderRadius: '50%', bgcolor: hex, cursor: 'pointer',
                      border: newColor === index ? '3px solid' : '1px solid', borderColor: newColor === index ? 'text.primary' : 'divider',
                    }}
                  />
                ))}
              </Stack>
            </Box>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button
          startIcon={syncLabels.isPending ? <CircularProgress size={14} /> : <SyncIcon />}
          disabled={syncLabels.isPending}
          onClick={() => {
            void syncLabels.mutateAsync()
              .then(() => labelsQuery.refetch())
              .catch(() => swalToast('Label belum bisa disinkronkan dari WhatsApp.', 'warning'));
          }}
        >
          Sinkronkan dari WhatsApp
        </Button>
        <Button onClick={onClose} variant="contained" sx={{ borderRadius: '8px' }}>Selesai</Button>
      </DialogActions>
    </Dialog>
  );
}
