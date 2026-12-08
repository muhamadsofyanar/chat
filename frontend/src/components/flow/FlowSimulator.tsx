// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography, useMediaQuery } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import RefreshIcon from '@mui/icons-material/Refresh';
import SendIcon from '@mui/icons-material/SendOutlined';
import api from '../../services/api';
import { flowPayload, type FlowDraft } from './flowDraft';
import WhatsAppText from '../inbox/WhatsAppText';

interface PreviewResponse { handled: boolean; reply: string; node_id: string; handoff: boolean; buttons: { id: string; label: string }[]; messages?: { text: string; image_url?: string; buttons: PreviewResponse['buttons'] }[] }
interface Entry { kind: 'customer' | 'menu' | 'info'; text: string; image_url?: string; buttons?: PreviewResponse['buttons'] }

export default function FlowSimulator({ agentId, draft, onClose }: { agentId: number; draft: FlowDraft; onClose: () => void }) {
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [entries, setEntries] = useState<Entry[]>([]);
  const [node, setNode] = useState('');
  const [text, setText] = useState('');
  const [handoff, setHandoff] = useState(false);
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const mutation = useMutation({ mutationFn: async (body: { text: string; action_id: string; node_id: string }) =>
    (await api.post(`/agents/${agentId}/flow/preview`, { ...body, config: flowPayload(draft) })).data.data as PreviewResponse });
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [entries]);
  const run = async (value: string, action = '', restart = false) => {
    if (mutation.isPending || !value.trim()) return;
    setError('');
    try {
      const result = await mutation.mutateAsync({ text: value, action_id: action, node_id: restart ? '' : node });
      const response: Entry[] = result.handled ? (result.messages || [{ text: result.reply, buttons: result.buttons }]).map(message => ({ ...message, kind: 'menu' }))
        : [{ kind: 'info', text: 'Pesan diteruskan ke percakapan AI jika aktif.' }];
      setEntries(previous => [...(restart ? [] : previous), { kind: 'customer', text: value }, ...response]);
      setNode(result.node_id); setHandoff(result.handoff); setText('');
    } catch (cause) {
      setError((cause as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Simulasi belum bisa dijalankan. Coba kembali.');
    }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" fullScreen={mobile}>
      <DialogTitle>Coba alur</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Simulasi draf. Tidak mengirim pesan WhatsApp.</Typography>
        <Box role="log" aria-label="Percakapan simulasi alur" aria-live="polite" sx={{ minHeight: 220, maxHeight: '50vh', overflowY: 'auto', p: 2, bgcolor: 'background.default', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
          {entries.length === 0 && <Box sx={{ textAlign: 'center', py: 5 }}>
            <Button variant="outlined" disabled={mutation.isPending} onClick={() => { void run(draft.trigger, '', true); }}>Buka menu</Button>
          </Box>}
          <Stack spacing={1.5}>
            {entries.map((entry, i) => <Box key={i} sx={{ alignSelf: entry.kind === 'customer' ? 'flex-end' : 'flex-start', maxWidth: '95%' }}>
              <Box sx={{ p: 1.5, bgcolor: entry.kind === 'customer' ? 'action.selected' : 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
                {entry.image_url && <Box component="img" src={entry.image_url} alt="Gambar balasan" sx={{ display: 'block', width: '100%', maxHeight: 280, objectFit: 'contain', borderRadius: 0.5, mb: entry.text ? 1 : 0 }} />}
                {entry.text && <WhatsAppText text={entry.text} />}
              </Box>
              {!!entry.buttons?.length && <Stack spacing={0.75} sx={{ mt: 0.75 }}>{entry.buttons.map(button => <Button key={button.id} variant="outlined" disabled={mutation.isPending || handoff} sx={{ bgcolor: 'background.paper' }} onClick={() => { void run(button.label, button.id); }}>{button.label}</Button>)}</Stack>}
            </Box>)}
          </Stack>
          <Box ref={end} />
        </Box>
        {handoff && <Alert severity="info" sx={{ mt: 2 }}>Diteruskan ke CS. Balasan otomatis dijeda.</Alert>}
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        <Box component="form" onSubmit={event => { event.preventDefault(); void run(text); }} sx={{ display: 'flex', gap: 1, mt: 2 }}>
          <TextField fullWidth label="Pesan simulasi alur" value={text} onChange={event => setText(event.target.value)} disabled={mutation.isPending || handoff} placeholder={`Ketik ${draft.trigger}, kode, atau pertanyaan bebas`} />
          <Button type="submit" variant="contained" aria-label="Kirim pesan simulasi alur" disabled={mutation.isPending || handoff || !text.trim()}>{mutation.isPending ? <CircularProgress size={20} color="inherit" /> : <SendIcon />}</Button>
        </Box>
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between' }}>
        <Button startIcon={<RefreshIcon />} disabled={mutation.isPending} onClick={() => { void run(draft.trigger, '', true); }}>Mulai ulang</Button>
        <Button variant="outlined" onClick={onClose}>Tutup</Button>
      </DialogActions>
    </Dialog>
  );
}
