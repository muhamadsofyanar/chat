// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useMemo, useState } from 'react';
import { Alert, Autocomplete, Box, Button, createFilterOptions, ButtonBase, CircularProgress, IconButton, Stack, TextField, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckCircleRounded';
import PlayIcon from '@mui/icons-material/PlayCircleOutlineRounded';
import SendIcon from '@mui/icons-material/SendRounded';
import { useProducts, type AIReadiness } from '../../hooks';
import type { KnowledgeItem } from '../../types';
import { useSimulationChat } from '../useSimulationChat';
import WhatsAppText from '../inbox/WhatsAppText';
import AnswerEvidence from '../AnswerEvidence';
import { setupExamples, type SetupExample } from '../products/productConfig';
import WorkspaceIllustration from '../common/WorkspaceIllustration';

const filterExamples = createFilterOptions<SetupExample>({ limit: 40, stringify: option => option.title });

type Props = {
  agentId: number; knowledge: KnowledgeItem[]; checks: AIReadiness['checks']; checking: boolean;
  onBack: () => void; onContinue: () => void; disabled: boolean;
};

export default function SetupSimulation({ agentId, knowledge, checks, checking, disabled, onBack, onContinue }: Props) {
  const { msgs, input, setInput, handoffPaused, testChat, messagesBoxRef, inputRef, send, reset } = useSimulationChat(agentId, true);
  const catalog = useProducts(agentId);
  const [selection, setSelection] = useState('');
  const examples = useMemo(() => setupExamples(Array.isArray(catalog.data) ? catalog.data : [], knowledge), [catalog.data, knowledge]);
  const example = examples.find(item => item.key === selection) ?? examples[0];
  const question = catalog.isLoading ? undefined : example?.question;
  const tests = [
    { code: 'answer_test', label: 'Uji jawaban', question },
    { code: 'handoff_test', label: 'Uji pengalihan', question: 'Saya ingin bicara dengan CS manusia.' },
  ].map(test => ({ ...test, passed: checks.some(check => check.code === test.code && check.ready) }));
  const pending = testChat.isPending;
  const ready = tests.every(test => test.passed);
  const last = msgs.at(-1);
  // Readiness belongs to this configuration. A different selected example
  // must not be marked as answered solely because another one passed.
  const checkedExample = !!example && msgs.some(msg => {
    const result = msg.diagnostics;
    return result?.response_validated && result.answer_kind === 'answer' && msg.question === question
      && (result.answer_products?.some(product => 'product-' + product.id === example.key)
        || result.answer_sources?.some(source => 'knowledge-' + source.id === example.key));
  });
  return <Stack sx={{ minWidth: 0, gap: 2.5 }}>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(250px, .85fr) minmax(0,1.35fr)' }, gap: { xs: 2, md: 3 } }}>
      <Stack sx={{ gap: 1.5, minWidth: 0 }}>
        <Box>
          <Typography component="h2" sx={{ fontSize: 20, fontWeight: 500 }}>Coba dua percakapan</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Simulasi memakai saldo AI. Tidak ada pesan ke WhatsApp.</Typography>
        </Box>
        {examples.length > 1 && <Autocomplete disableClearable size="small" autoHighlight fullWidth
          value={example} disabled={pending} options={examples} getOptionLabel={item => item.title}
          getOptionKey={item => item.key} isOptionEqualToValue={(a, b) => a.key === b.key} filterOptions={filterExamples}
          noOptionsText="Tidak ditemukan" openText="Pilih sumber" closeText="Tutup"
          onChange={(_, item) => setSelection(item.key)}
          renderInput={params => <TextField {...params} label="Contoh dari" />}
          sx={{ minWidth: 0, mt: 1, '& .MuiAutocomplete-input': { textOverflow: 'ellipsis' } }} />}
        {tests.map(({ code, label, question, passed }, i) => {
          const showPassed = passed && (code === 'handoff_test' || checkedExample);
          return <ButtonBase key={code} disabled={!question || pending || disabled || !!input.trim()} onClick={() => void send(question, true)}
            sx={{ p: 1.75, textAlign: 'left', gap: 1.5, border: '1px solid', borderRadius: '16px', minWidth: 0, borderColor: 'divider',
              '&:hover, &.Mui-focusVisible': { bgcolor: 'action.hover', borderColor: 'primary.main' },
              '&.Mui-disabled': { opacity: .65 } }}>
            {showPassed ? <CheckIcon color="success" /> : <PlayIcon color="primary" />}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle2">{i + 1}. {label}{showPassed && <Typography component="span" variant="caption" color="success.main"> · Berhasil</Typography>}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: .25, overflowWrap: 'anywhere', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 3 }}>
                {question || (catalog.isLoading ? 'Memuat…' : 'Tambahkan produk atau terbitkan pengetahuan.')}
              </Typography>
            </Box>
          </ButtonBase>;
        })}
        {example?.order && !handoffPaused && <Button size="small" disabled={disabled || pending || !!input.trim()}
          onClick={() => { setInput(example.order || ''); inputRef.current?.focus(); }}
          sx={{ alignSelf: 'flex-start' }}>Isi contoh pesanan</Button>}
        {!ready && tests[0].passed && !checkedExample && <Typography color="success.main" variant="body2">Uji jawaban tersimpan.</Typography>}
        {ready && <Typography color="success.main" variant="body2" role="status">Kedua uji berhasil. Periksa jawaban sebelum lanjut.</Typography>}
        {!ready && !checking && !pending && last?.diagnostics && !tests[0].passed &&
          <Typography variant="body2" color="text.secondary">Uji jawaban perlu fakta dari produk atau pengetahuan aktif. Coba tanyakan satu detail yang sudah disimpan.</Typography>}
        {catalog.isError && <Alert severity="warning" action={<Button onClick={() => void catalog.refetch()}>Coba lagi</Button>}>Katalog belum bisa dimuat.</Alert>}
      </Stack>
      <Stack sx={{ minWidth: 0, border: '1px solid', borderColor: 'divider', borderRadius: '18px', overflow: 'hidden' }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 2, py: .75 }}>
          <Typography variant="subtitle2">Simulasi</Typography>
          <Button size="small" onClick={reset} disabled={pending || !msgs.length}>Mulai ulang</Button>
        </Stack>
        <Stack ref={messagesBoxRef} role="log" aria-live="polite" sx={{ height: { xs: 245, md: 315 }, minWidth: 0, gap: 1, overflowY: 'auto', bgcolor: 'var(--color-surface-muted)', p: 1.75 }}>
          {!msgs.length && <Box sx={{ my: 'auto', textAlign: 'center' }}>
            <WorkspaceIllustration size={132} kind="message" />
            <Typography color="text.secondary" variant="body2">Pilih contoh atau tulis pesan sendiri.</Typography>
          </Box>}
          {msgs.map((msg, i) => <Box key={i} sx={{ alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '92%',
            bgcolor: msg.role === 'user' ? 'primary.main' : 'background.paper', color: msg.error ? 'error.main' : msg.role === 'user' ? 'primary.contrastText' : 'text.primary',
            px: 1.75, py: 1.25, borderRadius: '16px', overflowWrap: 'anywhere' }}>
            {msg.image_url && <Box component="img" src={msg.image_url} alt="Lampiran AI" sx={{ maxWidth: '100%', maxHeight: 160, borderRadius: '8px' }} />}
            <Box sx={{ whiteSpace: 'pre-wrap', fontSize: 14 }}><WhatsAppText text={msg.text} /></Box>
            {msg.diagnostics && <AnswerEvidence result={msg.diagnostics} />}
          </Box>)}
          {pending && <Typography variant="caption" color="text.secondary">Menyiapkan jawaban…</Typography>}
        </Stack>
        {handoffPaused ?
          <Stack direction="row" sx={{ p: 1.25, gap: 1, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography variant="body2" color="text.secondary">AI dijeda untuk CS.</Typography>
            <Button onClick={reset}>Chat baru</Button>
          </Stack> :
          <Stack direction="row" sx={{ p: 1.25, alignItems: 'center', gap: 1 }}>
            <TextField size="small" fullWidth multiline maxRows={4} placeholder="Tulis pesan…" disabled={disabled} inputRef={inputRef} value={input}
              slotProps={{ htmlInput: { 'aria-label': 'Pesan simulasi' } }} onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
            <IconButton aria-label="Kirim pesan simulasi" color="primary" disabled={disabled || pending || !input.trim()} onClick={() => void send()}>
              {pending ? <CircularProgress size={20} /> : <SendIcon />}
            </IconButton>
          </Stack>}
      </Stack>
    </Box>
    <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
      <Button disabled={pending} onClick={onBack}>Kembali</Button>
      <Button variant="contained" disabled={!ready || pending || checking} onClick={onContinue}>Tinjau hasil</Button>
    </Stack>
  </Stack>;
}
