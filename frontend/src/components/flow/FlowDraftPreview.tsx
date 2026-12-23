// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, Button, Dialog, DialogActions, DialogTitle, Paper, Stack, Typography } from '@mui/material';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import PlayIcon from '@mui/icons-material/PlayArrowRounded';
import { flowUsesButtons, type FlowDraft } from './flowDraft';
import { draftMessages } from './flowPreview';
import FlowChat from './FlowChat';

interface Props {
  name: string;
  draft: FlowDraft;
  nodeId: string;
  selected: number | null;
  imageBaseURL: string;
  busy: boolean;
  onSelect: (index: number | null) => void;
  onTry: () => void;
  onClose?: () => void;
}

export default function FlowDraftPreview({ name, draft, nodeId, selected, imageBaseURL, busy, onSelect, onTry, onClose }: Props) {
  const node = draft.nodes[nodeId];
  const option = selected === null ? undefined : node.options[selected];
  const messages = draftMessages(draft, nodeId, selected, imageBaseURL);
  const note = option?.action === 'handoff' ? 'Setelah balasan ini, CS mengambil alih.'
    : !node.options.length ? 'Tampilan di ponsel pelanggan.'
      : flowUsesButtons(draft.displayMode, node) ? 'Ketuk pilihan untuk melihat balasannya.' : 'Pelanggan membalas dengan kode atau nama pilihan.';
  const chat = <FlowChat key={nodeId} name={name} messages={messages} scrollToAnswer={!!option}
    onPick={(_, id) => { if (!busy) onSelect(selected === Number(id) ? null : Number(id)); }} busy={busy} onTry={onTry} />;
  const heading = <Stack component="span" direction="row" sx={{ gap: 1, alignItems: 'center' }}>
    <WhatsAppIcon sx={{ color: 'success.main', fontSize: 22 }} />Pratinjau WhatsApp
  </Stack>;

  if (onClose) return <Dialog open fullScreen onClose={onClose} aria-labelledby="flow-preview-title"
    slotProps={{ paper: { sx: { borderRadius: 0, border: 0 } } }}>
    <DialogTitle id="flow-preview-title" sx={{ fontSize: 18, px: 2, py: 1.75 }}>{heading}</DialogTitle>
    <Box sx={{ flex: 1, minHeight: 0 }}>{chat}</Box>
    <DialogActions sx={{ px: 2, py: 1.25, justifyContent: 'space-between' }}>
      <Button color="inherit" onClick={onClose}>Tutup</Button>
      <Button variant="contained" startIcon={<PlayIcon />} onClick={onTry} disabled={busy}>Coba alur</Button>
    </DialogActions>
  </Dialog>;

  return <Paper component="aside" variant="outlined" aria-label="Pratinjau balasan"
    sx={{ p: 2, pt: 1.75, bgcolor: 'var(--color-surface-muted)', border: 0, position: 'sticky', top: 16, minWidth: 0 }}>
    <Typography component="h2" variant="subtitle1" sx={{ mb: 1.5 }}>{heading}</Typography>
    <Box sx={{ height: 'clamp(380px, calc(100dvh - 288px), 595px)', minWidth: 0, overflow: 'hidden',
      borderRadius: '22px', boxShadow: '0 1px 3px #20212422, 0 0 0 1px #80868b36' }}>
      {chat}
    </Box>
    <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', mt: 1.5, fontSize: 13 }}>{note}</Typography>
  </Paper>;
}
