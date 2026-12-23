// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useEffectEvent, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogTitle, InputBase, Typography, useMediaQuery } from '@mui/material';
import RefreshIcon from '@mui/icons-material/RefreshRounded';
import SendIcon from '@mui/icons-material/SendRounded';
import api from '../../services/api';
import { flowPayload, type FlowDraft } from './flowDraft';
import type { FlowBubble } from './flowPreview';
import FlowChat from './FlowChat';
import styles from './FlowChat.module.css';

interface PreviewResponse {
  handled: boolean; reply: string; node_id: string; handoff: boolean;
  buttons: FlowBubble['buttons']; messages?: FlowBubble[];
}

export default function FlowSimulator({ agentId, name, draft, onClose }: {
  agentId: number; name: string; draft: FlowDraft; onClose: () => void;
}) {
  const mobile = useMediaQuery('(max-width: 599px)');
  const [entries, setEntries] = useState<FlowBubble[]>([]);
  const [node, setNode] = useState('');
  const [text, setText] = useState('');
  const [info, setInfo] = useState('');
  const [handoff, setHandoff] = useState(false);
  const mutation = useMutation({
    retry: false, networkMode: 'always', gcTime: 0,
    mutationFn: async (body: { text: string; action_id: string; node_id: string }) =>
      (await api.post(`/agents/${agentId}/flow/preview`, { ...body, config: flowPayload(draft) })).data.data as PreviewResponse,
  });
  const run = (value: string, action = '', restart = false) => {
    if (mutation.isPending || (handoff && !restart) || !value.trim()) return;
    setInfo('');
    mutation.mutate({ text: value.trim(), action_id: action, node_id: restart ? '' : node }, {
      onSuccess: result => {
        const messages = result.handled ? result.messages ?? [{ text: result.reply, buttons: result.buttons }] : [];
        setEntries(previous => [...(restart ? [] : previous), { customer: true, text: value.trim() }, ...messages]);
        setNode(result.node_id);
        setHandoff(result.handoff);
        if (!result.handled) setInfo('Pesan di luar alur. Balasan AI tidak disimulasikan.');
        setText('');
      },
    });
  };
  const begin = useEffectEvent(() => run(draft.trigger, '', true));
  useEffect(() => {
    const timer = window.setTimeout(() => begin(), 0);
    return () => window.clearTimeout(timer);
  }, []);
  const waiting = mutation.isPending || mutation.isIdle;
  const blocked = waiting || handoff;
  const error = (mutation.error as { response?: { data?: { error?: string } } } | null)?.response?.data?.error;
  const send = () => { if (!blocked) run(text); };
  const composer = <form className={styles.composer} onSubmit={event => { event.preventDefault(); send(); }}>
    <span>
      <InputBase fullWidth multiline maxRows={4} placeholder={handoff ? 'Diteruskan ke CS' : 'Ketik pesan'}
        slotProps={{ input: { 'aria-label': 'Pesan simulasi alur' } }}
        disabled={blocked} value={text} onChange={event => setText(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            send();
          }
        }} sx={{ p: 0, px: .5, fontSize: 16, fontFamily: 'inherit', color: 'var(--chat-ink)' }} />
    </span>
    <button type="submit" className={styles.send} aria-label="Kirim pesan simulasi alur" disabled={blocked || !text.trim()}>
      {waiting ? <CircularProgress color="inherit" size={18} /> : <SendIcon fontSize="small" />}
    </button>
  </form>;

  return <Dialog open onClose={onClose} fullWidth maxWidth="xs" fullScreen={mobile} aria-labelledby="flow-simulator-title"
    slotProps={{ paper: { sx: { border: 0, borderRadius: mobile ? 0 : '24px', height: mobile ? '100%' : 'min(780px, calc(100dvh - 48px))', maxHeight: mobile ? '100%' : 'calc(100dvh - 48px)' } } }}>
    <DialogTitle id="flow-simulator-title" sx={{ px: 2.5, py: 1.5, fontSize: 20 }}>
      Coba alur
      <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
        Simulasi sebagai pelanggan. Pesan tidak dikirim.
      </Typography>
    </DialogTitle>
    <Box sx={{ flex: 1, minHeight: 0 }}>
      <FlowChat name={name} messages={entries} onPick={run} busy={blocked} composer={composer} />
    </Box>
    {(info || handoff) && <Alert severity="info" sx={{ borderRadius: 0 }}>
      {handoff ? 'Diteruskan ke CS. Balasan otomatis dijeda.' : info}
    </Alert>}
    {mutation.isError && <Alert severity="error" sx={{ borderRadius: 0 }}>{error || 'Simulasi belum bisa dijalankan. Coba lagi.'}</Alert>}
    <DialogActions sx={{ justifyContent: 'space-between', px: 2, py: 1.25 }}>
      <Button startIcon={<RefreshIcon />} disabled={waiting} onClick={() => run(draft.trigger, '', true)}>Mulai ulang</Button>
      <Button variant="outlined" onClick={onClose}>Tutup</Button>
    </DialogActions>
  </Dialog>;
}
