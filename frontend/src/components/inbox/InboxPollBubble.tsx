// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useContext, useId, useState } from 'react';
import { isAxiosError } from 'axios';
import { useQueryClient } from '@tanstack/react-query';
import { Avatar, Box, Button, ButtonBase, Dialog, DialogContent, DialogTitle, IconButton, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import CheckIcon from '@mui/icons-material/CheckRounded';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloseIcon from '@mui/icons-material/Close';
import { inboxOwner, inboxSendHeaders, type ConversationPage } from '../../hooks';
import type { ChatMsg, InboxPoll, InboxPollVoter } from '../../types';
import api from '../../services/api';
import { swalToast } from '../../services/swal';
import { profilePictureURL } from './mediaDownload';
import { isOutgoingHistoryMessage, messageActions } from './messagePresentation';
import { MessageTools } from './messageTools';
import { useInboxPalette } from './palette';

function readPoll(value?: string): InboxPoll | null {
  try {
    const poll: InboxPoll = JSON.parse(value || 'null');
    if (typeof poll?.question !== 'string' || !Array.isArray(poll.options) || poll.options.length < 2 ||
        poll.options.length > 12 || !poll.options.every(o => typeof o === 'string')) return null;
    return poll;
  } catch { return null; }
}

function voterName(voter: InboxPollVoter) {
  return voter.mine ? 'Anda' : voter.name || (voter.number ? '+' + voter.number : 'Pemilih WhatsApp');
}

const voteTime = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function InboxPollBubble({ agentId, message, token }: { agentId: number; message: ChatMsg; token: string }) {
  const WA = useInboxPalette();
  const dark = useTheme().palette.mode === 'dark';
  const green = dark ? '#21c063' : '#008069';
  const tools = useContext(MessageTools);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const poll = readPoll(message.poll_json);
  if (!poll) return <Box sx={{ p: 1.5, whiteSpace: 'pre-wrap' }}>{message.message || message.reply}</Box>;

  const voters = Array.isArray(poll.voters) ? poll.voters.filter(v => Array.isArray(v?.options) && v.options.length) : [];
  const previous = voters.find(v => v.mine)?.options || [];
  const byOption = poll.options.map((_, i) => voters.filter(v => v.options.includes(i)));
  const counts = poll.options.map((_, i) => Math.max(byOption[i].length, Number(poll.counts?.[i]) || 0));
  const max = Math.max(1, ...counts);
  const total = counts.reduce((a, b) => a + b, 0);
  const complete = counts.every((count, i) => count === byOption[i].length);
  const side = isOutgoingHistoryMessage(message) ? 'right' : 'left';
  const canVote = tools?.canVote && !tools.selection && messageActions(message, side).canReply;
  const account = inboxOwner(qc, agentId);

  async function choose(index: number) {
    if (!poll || !canVote || busy || !message.wa_msg_id || account !== inboxOwner(qc, agentId)) return;
    const options = previous.includes(index) ? previous.filter(i => i !== index)
      : poll.multiple ? [...previous, index].sort((a, b) => a - b) : [index];
    const body = { sender: message.sender, options, previous };
    const key = ['conversation', agentId, message.sender];
    setBusy(true);
    try {
      const { data } = await api.post<{ poll_json?: string; warning?: string }>(
        `/agents/${agentId}/messages/${encodeURIComponent(message.wa_msg_id)}/poll-vote`, body,
        { headers: inboxSendHeaders(body, account), timeout: 25000 });
      if (account !== inboxOwner(qc, agentId)) return;
      if (data.warning) swalToast(data.warning, 'warning');
      const updated = data.poll_json;
      if (updated) {
        qc.setQueryData<ConversationPage>(key, page => page && ({
          ...page, data: page.data.map(row => row.id === message.id && !row.revoked ? { ...row, poll_json: updated } : row),
        }));
        tools?.updateOlderPoll(message, updated);
      }
    } catch (err) {
      const detail = isAxiosError(err) && err.response?.data?.error;
      swalToast(detail || 'Suara belum terkonfirmasi. Periksa polling di WhatsApp.', 'error');
    } finally {
      setBusy(false);
      if (account === inboxOwner(qc, agentId)) void qc.invalidateQueries({ queryKey: key });
    }
  }

  function avatar(voter: InboxPollVoter, small = false) {
    const size = small ? 18 : 36;
    const label = voterName(voter);
    return <Avatar component="span" data-inbox-private="photos" alt="" aria-hidden slotProps={{ img: { loading: 'lazy' } }} src={profilePictureURL(agentId, voter.number || '', token)}
      sx={{ width: size, height: size, fontSize: small ? 10 : 14, fontWeight: 600, bgcolor: WA.chipActive, color: WA.greenDark,
        ...(small && { ml: '-5px', boxShadow: `0 0 0 1px ${dark ? '#242626' : WA.panel}` }) }}>
      {voter.mine || voter.name ? label.charAt(0).toUpperCase() : undefined}
    </Avatar>;
  }

  return <>
    <Box sx={{ pt: 1.25, px: 1.5, overflowWrap: 'anywhere' }} aria-busy={busy}>
      <Typography sx={{ fontSize: 16, lineHeight: 1.35, fontWeight: 600, pr: 1.5 }}>{poll.question}</Typography>
      <Stack direction="row" sx={{ alignItems: 'center', mt: .75, ml: -.5, mb: .75, color: WA.meta }}>
        <CheckCircleIcon sx={{ fontSize: 13 }} />
        {poll.multiple && <CheckCircleIcon sx={{ fontSize: 13, ml: '-5px' }} />}
        <Typography sx={{ ml: .75, fontSize: 12.5 }}>{poll.multiple ? 'Pilih satu atau lebih' : 'Pilih satu'}</Typography>
      </Stack>
      {poll.options.map((option, i) => {
        const mine = previous.includes(i);
        return <ButtonBase key={i} aria-label={option} aria-pressed={mine} disabled={busy || !canVote} onClick={() => void choose(i)}
          sx={{ width: '100%', display: 'grid', gridTemplateColumns: '24px minmax(0, 1fr) auto', rowGap: '5px',
            columnGap: 1, alignItems: 'center', minHeight: 56, textAlign: 'left', py: 1.5, borderRadius: '8px', color: WA.text,
            '&:hover': { bgcolor: alpha(green, .06) }, '&.Mui-focusVisible': { outline: `2px solid ${green}` } }}>
          <Box component="span" sx={{ display: 'grid', placeItems: 'center', width: 18, height: 18, justifySelf: 'center',
            borderRadius: '50%', bgcolor: mine ? green : 'transparent', border: '2px solid', borderColor: mine ? green : WA.meta }}>
            {mine && <CheckIcon sx={{ fontSize: 15, color: dark ? '#152328' : '#fff' }} />}
          </Box>
          <Typography component="span" sx={{ fontSize: 15, lineHeight: '20px', overflowWrap: 'anywhere' }}>{option}</Typography>
          <Stack component="span" direction="row" sx={{ alignItems: 'center', fontSize: 12.5, pl: .5 }}>
            {byOption[i].slice(0, 3).map((v, j) => <span key={j}>{avatar(v, true)}</span>)}
            <Box component="span" sx={{ ml: .5 }}>{counts[i]}</Box>
          </Stack>
          <Box component="span" data-poll-track sx={{ display: 'block', gridColumn: '2 / -1', bgcolor: alpha(WA.text, .12), height: 8, borderRadius: 8 }}>
            <Box component="span" sx={{ display: 'block', height: '100%', borderRadius: 'inherit', bgcolor: green, width: `${counts[i] / max * 100}%`,
              '@media (prefers-reduced-motion: no-preference)': { transition: 'width 180ms ease-out' } }} />
          </Box>
        </ButtonBase>;
      })}
    </Box>
    <Button data-poll-footer onClick={() => setOpen(true)} aria-haspopup="dialog"
      sx={{ width: '100%', height: 42, color: dark ? '#21cf72' : '#00694f', fontWeight: 600, fontSize: 14,
        borderTop: `1px solid ${alpha(WA.text, .12)}`, borderRadius: '0 0 9px 9px', '&:hover': { bgcolor: alpha(green, .08) } }}>
      Lihat jumlah suara
    </Button>
    <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby={titleId} maxWidth="xs" fullWidth
      onClick={event => event.stopPropagation()} onTouchStart={event => event.stopPropagation()}
      slotProps={{ paper: { sx: { bgcolor: WA.panel, color: WA.text, borderRadius: '20px', m: 2, width: 'calc(100% - 32px)' } } }}>
      <Stack direction="row" sx={{ alignItems: 'center', pr: 1.5 }}>
        <DialogTitle id={titleId} sx={{ flex: 1 }}>Hasil polling</DialogTitle>
        <IconButton aria-label="Tutup hasil polling" onClick={() => setOpen(false)}><CloseIcon /></IconButton>
      </Stack>
      <DialogContent dividers sx={{ overflowWrap: 'anywhere', borderColor: WA.border, pb: 1 }}>
        <Typography sx={{ fontWeight: 600, fontSize: 17 }}>{poll.question}</Typography>
        <Typography sx={{ fontSize: 13, mb: 2, color: WA.meta }}>
          {total ? (complete ? voters.length + ' pemilih · ' : '') + total + ' suara' : 'Belum ada suara'}
        </Typography>
        {poll.options.map((option, i) =>
          <Box key={i} sx={{ mb: 2 }}>
            <Stack direction="row" sx={{ gap: 1, alignItems: 'baseline', justifyContent: 'space-between', mb: 1 }}>
              <Typography sx={{ minWidth: 0, fontSize: 14, fontWeight: 600 }}>{option}</Typography>
              <Typography sx={{ fontSize: 13, whiteSpace: 'nowrap', color: WA.meta }}>{counts[i]} suara</Typography>
            </Stack>
            {byOption[i].map((v, j) => <Stack key={j} direction="row" sx={{ gap: 1.5, alignItems: 'center', py: .65 }}>
              {avatar(v)}
              <Typography data-inbox-private="contact" sx={{ flex: 1, minWidth: 0, fontSize: 14 }}>{voterName(v)}</Typography>
              {v.at > 0 && Number.isFinite(new Date(v.at).getTime()) &&
                <Typography sx={{ fontSize: 12, color: WA.meta }}>{voteTime.format(v.at)}</Typography>}
            </Stack>)}
            {counts[i] > byOption[i].length && <Typography sx={{ fontSize: 13, color: WA.meta }}>Rincian pemilih belum tersedia.</Typography>}
          </Box>)}
      </DialogContent>
    </Dialog>
  </>;
}
