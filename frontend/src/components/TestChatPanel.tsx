// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import WorkspaceIllustration from "./common/WorkspaceIllustration";
import { useState } from 'react';
import {
  Alert, Avatar, Box, Button, Card, CardContent, Chip, CircularProgress, IconButton,
  Stack, TextField, Tooltip, Typography,
} from '@mui/material';
import SendIcon from '@mui/icons-material/Send';
import SmartToyIcon from '@mui/icons-material/SmartToyOutlined';
import PersonIcon from '@mui/icons-material/Person';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import ScienceIcon from '@mui/icons-material/ScienceOutlined';
import { useProducts, type TestChatResponse } from '../hooks';
import type { Agent, KnowledgeItem } from '../types';
import { responseModeLabel } from './responseStyles';
import PageHeader from './PageHeader';
import SimulationDiagnostics from './SimulationDiagnostics';
import { useSimulationChat, type Msg } from './useSimulationChat';
import { productHasInformation, productQuestion } from './products/productConfig';
import WhatsAppText from './inbox/WhatsAppText';
import SimulationCorrectionDialog from './SimulationCorrectionDialog';
import EditNoteIcon from '@mui/icons-material/EditNoteOutlined';

const STARTER_PROMPTS = [
  'Produk atau layanan apa saja yang tersedia?',
  'Berapa harga dan cara pemesanannya?',
  'Apakah ada promo hari ini?',
];

// Balasan sosial (sapaan/obrolan ringan) tidak dibangun dari Pengetahuan, jadi
// koreksi pengetahuan tidak berlaku. Label resmi dari model (answer_kind) jadi
// acuan utama; deteksi sapaan lama dipakai untuk balasan yang belum punya label.
const isSocialReply = (d?: TestChatResponse) =>
  d?.answer_kind === 'social' || d?.response_preference_source === 'greeting';

export default function TestChatPanel({ agentId, agent, knowledge = [], showProducts, hasUnsavedSettings, onSettings, onKnowledge }: {
  agentId: number; agent?: Agent; knowledge?: KnowledgeItem[]; showProducts?: boolean; hasUnsavedSettings?: boolean; onSettings?: () => void; onKnowledge?: () => void;
}) {
  const [correction, setCorrection] = useState<Msg>();
  const { msgs, input, setInput, handoffPaused, setHandoffPaused, pendingTurnId,
    learningNotice, setLearningNotice, retestQuestion, setRetestQuestion,
    testChat, messagesBoxRef, inputRef, send, reset } = useSimulationChat(agentId);
  const catalog = useProducts(agentId, !!showProducts);
  const products = showProducts && Array.isArray(catalog.data) ? catalog.data.filter(productHasInformation) : [];
  const prompts = [
    ...products.slice(0, knowledge.length ? 1 : 2).map(productQuestion),
    ...knowledge.slice(0, products.length ? 1 : 2).map(k => k.question),
    ...(knowledge.length || products.length ? ['Pesanan saya bermasalah, bisa bantu?', 'Saya ingin bicara dengan CS manusia.'] : STARTER_PROMPTS),
  ];

  return (
    <Box
      sx={{
        width: '100%',
        minWidth: 0,
        height: { xs: 'calc(100dvh - 160px)', md: 'calc(100vh - 142px)' },
        minHeight: { xs: 460, md: 520 },
        maxHeight: 960,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <PageHeader
        title="Simulasi AI"
        subtitle="Coba percakapan pelanggan, periksa prosesnya, lalu perbaiki jawaban yang belum tepat."
        action={<Chip size="small" icon={<ScienceIcon />} label="Tidak mengirim ke WhatsApp" variant="outlined" />}
      />

      <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1, mb: 1.5, alignItems: { sm: 'center' }, flexShrink: 0 }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>Agentic AI otomatis · {responseModeLabel(agent?.response_length)} · {products.length > 0 && products.length + ' produk · '}{knowledge.length} pengetahuan terbit</Typography>
        <Stack direction="row" spacing={1}><Button size="small" variant="outlined" onClick={onSettings}>Atur gaya</Button><Button size="small" variant="outlined" onClick={onKnowledge}>Buka pengetahuan</Button></Stack>
      </Stack>
      {learningNotice && <Alert severity="success" onClose={() => { setLearningNotice(''); setRetestQuestion(''); }} action={retestQuestion ? <Button color="inherit" disabled={testChat.isPending} onClick={() => { void send(retestQuestion, true); }}>Uji ulang koreksi</Button> : undefined} sx={{ mb: 1.5, flexShrink: 0 }}>{learningNotice}</Alert>}
      {hasUnsavedSettings && <Alert severity="warning" sx={{ mb: 1.5 }}>Ada pengaturan yang belum disimpan. Simpan melalui Atur gaya untuk menguji perubahan.</Alert>}
      <Card data-testid="simulation-chat-card" sx={{ flex: 1, minHeight: 0, width: '100%', borderRadius: '8px', overflow: 'hidden', border: '1px solid', borderColor: 'divider', boxShadow: '0 1px 3px rgba(25, 45, 30, .05)' }}>
        <CardContent sx={{ p: '0 !important', height: '100%', display: 'flex', flexDirection: 'column' }}>
          <Stack
            direction="row"
            spacing={1.25}
            sx={{
              alignItems: 'center',
              justifyContent: 'space-between',
              px: { xs: 1.25, sm: 1.75 },
              py: 1.25,
              borderBottom: '1px solid',
              borderColor: 'divider',
              bgcolor: 'background.paper',
              flexShrink: 0,
            }}
          >
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
              <Avatar sx={{ width: 36, height: 36, bgcolor: 'action.selected', color: 'primary.main' }}>
                <SmartToyIcon fontSize="small" />
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography noWrap variant="body2" sx={{ fontWeight: 700 }}>Percakapan dengan Asisten AI</Typography>
                <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                  <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'success.main' }} />
                  <Typography variant="caption" color="text.secondary">{testChat.isPending ? 'Sedang memproses pesan' : handoffPaused ? 'Menunggu CS dalam simulasi' : 'Siap diuji · pengaturan tersimpan'}</Typography>
                </Stack>
              </Box>
            </Stack>

            <Tooltip title={msgs.length > 0 ? 'Mulai percakapan baru' : 'Percakapan masih kosong'}>
              <span>
                <Button
                  size="small"
                  variant="text"
                  startIcon={<RestartAltIcon />}
                  onClick={reset}
                  disabled={msgs.length === 0 || testChat.isPending}
                >
                  Mulai ulang
                </Button>
              </span>
            </Tooltip>
          </Stack>

          <Box
            ref={messagesBoxRef}
            role="log"
            aria-live="polite"
            sx={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              scrollbarGutter: 'stable',
              px: { xs: 1.25, sm: 2 },
              py: 1.75,
              display: 'flex',
              flexDirection: 'column',
              gap: 1.25,
              bgcolor: 'background.default',
            }}
          >
            {msgs.length === 0 && (
              <Box
                sx={{
                  flex: 1,
                  minHeight: 220,
                  display: 'grid',
                  placeItems: 'center',
                  textAlign: 'center',
                  py: 3,
                }}
              >
                <Box sx={{ maxWidth: 600, width: '100%' }}>
                  <WorkspaceIllustration kind="automation" size={154} />
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Coba layaknya pelanggan sedang chat</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
                    Tanyakan produk, lanjutkan pertanyaan, atau coba sampaikan keluhan. Jawaban memakai pengetahuan asisten ini.
                  </Typography>
                  <Stack sx={{ gap: .75, textAlign: 'left', mt: 2 }}>
                    {prompts.map((prompt, index) => (
                      <Button
                        key={`${index}-${prompt}`}
                        variant="outlined"
                        onClick={() => { void send(prompt); }}
                        disabled={testChat.isPending || handoffPaused}
                        sx={{ justifyContent: 'flex-start', textAlign: 'left', color: 'text.primary', borderColor: 'divider', bgcolor: 'background.paper', px: 1.5, py: 1, borderRadius: '6px', overflowWrap: 'anywhere' }}
                      ><Typography component="span" variant="caption" color="text.secondary" sx={{ mr: 1.5, flexShrink: 0 }}>{String(index + 1).padStart(2, '0')}</Typography>{prompt}</Button>
                    ))}
                  </Stack>
                </Box>
              </Box>
            )}

            {msgs.map((message, index) => (
              <Stack
                key={`${message.role}-${index}`}
                direction={message.role === 'user' ? 'row-reverse' : 'row'}
                spacing={0.75}
                sx={{
                  alignItems: 'flex-end',
                  alignSelf: message.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: { xs: '96%', sm: '86%', md: 760 },
                  minWidth: 0,
                }}
              >
                <Avatar
                  sx={{
                    width: 28,
                    height: 28,
                    bgcolor: message.role === 'user' ? 'primary.main' : 'background.paper',
                    color: message.role === 'user' ? 'primary.contrastText' : 'primary.main',
                    border: '1px solid',
                    borderColor: message.role === 'user' ? 'primary.main' : 'divider',
                    flexShrink: 0,
                  }}
                >
                  {message.role === 'user' ? <PersonIcon sx={{ fontSize: 17 }} /> : <SmartToyIcon sx={{ fontSize: 17 }} />}
                </Avatar>
                <Box sx={{ minWidth: 0 }}>
                  <Box
                    sx={{
                      px: 1.35,
                      py: 0.9,
                      borderRadius: '8px',
                      bgcolor: message.error ? 'error.main' : message.role === 'user' ? 'primary.main' : 'background.paper',
                      color: message.role === 'user' || message.error ? 'primary.contrastText' : 'text.primary',
                      border: message.role === 'bot' && !message.error ? '1px solid' : 0,
                      borderColor: 'divider',
                      whiteSpace: 'pre-wrap',
                      overflowWrap: 'anywhere',
                      fontSize: 13.5,
                      lineHeight: 1.55,
                    }}
                  >
                    {message.image_url && (
                      <Box sx={{ mb: 1, maxWidth: 260, borderRadius: 1.5, overflow: 'hidden' }}>
                        <img src={message.image_url} alt="Lampiran AI" style={{ width: '100%', maxHeight: 220, objectFit: 'cover', display: 'block', borderRadius: 6 }} />
                      </Box>
                    )}
                    <WhatsAppText text={message.text} />
                  </Box>
                  {message.role === 'bot' && <SimulationDiagnostics agentId={agentId} turnId={message.turnId} logSaved={message.logSaved} result={message.diagnostics} correctionAction={!message.error && message.logSaved !== false ? <Tooltip title={isSocialReply(message.diagnostics) ? 'Atur sapaan dan gaya bahasa melalui Profil asisten.' : ''}><span><Button size="small" startIcon={<EditNoteIcon />} onClick={() => setCorrection(message)} disabled={testChat.isPending || isSocialReply(message.diagnostics)}>Koreksi & ajarkan</Button></span></Tooltip> : undefined} />}
                  {message.escalate && (
                    <Chip label="Simulasi handoff: menunggu CS · AI dijeda" size="small" color="warning" variant="outlined" sx={{ mt: 0.5 }} />
                  )}
                </Box>
              </Stack>
            ))}

            {testChat.isPending && pendingTurnId && <Box sx={{ alignSelf: 'flex-start', width: { xs: '100%', sm: '80%' }, maxWidth: 720, p: 1.25, bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: '8px' }}><SimulationDiagnostics key={pendingTurnId} agentId={agentId} turnId={pendingTurnId} live /></Box>}
          </Box>

          <Box
            sx={{
              p: { xs: 1, sm: 1.25 },
              borderTop: '1px solid',
              borderColor: 'divider',
              bgcolor: 'background.paper',
              flexShrink: 0,
            }}
          >
            {handoffPaused && <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 1, alignItems: { sm: 'center' } }}>
              <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>AI dijeda. Dalam percakapan WhatsApp, CS melanjutkan dari Inbox beserta riwayatnya.</Typography>
              <Button size="small" onClick={() => setHandoffPaused(false)}>Simulasikan kembali ke AI</Button>
            </Stack>}
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <TextField
                fullWidth
                multiline
                minRows={1}
                maxRows={4}
                inputRef={inputRef}
                placeholder="Tulis pesan sebagai calon pelanggan…"
                value={input}
                disabled={testChat.isPending || handoffPaused}
                onChange={event => setInput(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void send();
                  }
                }}
                slotProps={{
                  htmlInput: {
                    'aria-label': 'Pesan simulasi',
                  },
                }}
              />
              <Tooltip title={input.trim() ? 'Kirim pesan' : 'Tulis pesan terlebih dahulu'}>
                <span>
                  <IconButton
                    color="primary"
                    onClick={() => { void send(); }}
                    disabled={!input.trim() || testChat.isPending || handoffPaused}
                    aria-label="Kirim pesan simulasi"
                    sx={{
                      width: 44,
                      height: 44,
                      p: 0,
                      display: 'grid',
                      placeItems: 'center',
                      bgcolor: 'primary.main',
                      color: 'primary.contrastText',
                      '&:hover': { bgcolor: 'primary.dark' },
                      '&.Mui-disabled': { bgcolor: 'action.disabledBackground' },
                      '& .MuiSvgIcon-root': {
                        display: 'block',
                        transform: 'translateX(1px)',
                      },
                    }}
                  >
                    {testChat.isPending ? <CircularProgress size={18} /> : <SendIcon fontSize="small" />}
                  </IconButton>
                </span>
              </Tooltip>
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' }, mt: 0.75, px: 0.25 }}>
              Enter untuk mengirim · Shift + Enter untuk membuat baris baru
            </Typography>
          </Box>
        </CardContent>
      </Card>
      {correction?.turnId && <SimulationCorrectionDialog key={correction.turnId} agentId={agentId} turnId={correction.turnId} question={correction.question || ''} reply={correction.text} sources={correction.diagnostics?.answer_sources} onClose={() => setCorrection(undefined)} onSaved={(published, question) => {
        setCorrection(undefined);
        setRetestQuestion(published ? question : '');
        setLearningNotice(published ? 'Koreksi terbit. Uji ulang untuk memeriksa jawaban dan sumbernya dalam percakapan baru.' : 'Draf koreksi tersimpan. Terbitkan melalui Pengetahuan agar dapat dipakai AI.');
      }} />}
    </Box>
  );
}
