// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useId, useMemo, useRef, useState } from 'react';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Chip, CircularProgress,
  Dialog, DialogActions, DialogContent, DialogTitle, Divider, IconButton, MenuItem,
  Stack, TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import CloseIcon from '@mui/icons-material/Close';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import RefreshIcon from '@mui/icons-material/Refresh';
import SendIcon from '@mui/icons-material/Send';
import EventIcon from '@mui/icons-material/EventOutlined';
import { useCreateBroadcast, useCreateSchedule, useBroadcastGroups, useProducts } from '../../hooks';
import { AUDIO_FILE_ACCEPT, attachmentError, isAudioAttachment } from '../../services/audioAttachment';
import { defaultBroadcastSafetyForm } from '../../services/broadcastSafety';
import { swalConfirm, swalToast } from '../../services/swal';
import MessagePreview from '../common/MessagePreview';
import RecipientField from '../RecipientField';
import TemplatePicker from '../TemplatePicker';
import VoiceNoteRecorder from '../VoiceNoteRecorder';
import WhatsAppEditor from '../WhatsAppEditor';
import BroadcastRotationSettings from './BroadcastRotationSettings';
import DelayFields from './DelayFields';
import { broadcastRecipients, HAS_SPIN, spinPreview } from './broadcastDraft';
import { useBroadcastRotation } from './useBroadcastRotation';
import GroupRecipients from './GroupRecipients';
import { localDateKey, scheduleTimestamp, suggestedSchedule } from './scheduleDraft';
import { messageVariableError, previewRecipientMessage, recipientVariableKeys } from '../../services/messageVariables';
import type { Recipient } from '../../services/recipients';

export default function CampaignComposer({ agentId, seed, open, onClose, onStarted, mode = 'send', initialDate }: {
  agentId: number; seed?: { value: string; n: number } | null; open: boolean;
  onClose: () => void; onStarted: (id: number | null, date?: string) => void;
  mode?: 'send' | 'schedule'; initialDate?: string;
}) {
  const scheduled = mode === 'schedule';
  const titleId = useId();
  const mobile = useMediaQuery(useTheme().breakpoints.down('sm'));
  const [message, setMessage] = useState('');
  const [recipientsText, setRecipientsText] = useState(seed?.value || '');
  const [target, setTarget] = useState<'number' | 'group'>('number');
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [when, setWhen] = useState(() => suggestedSchedule(initialDate));
  const [file, setFile] = useState<File | null>(null);
  const [voiceNote, setVoiceNote] = useState(false);
  const [audioSeconds, setAudioSeconds] = useState(0);
  const [productId, setProductId] = useState<number | ''>('');
  const [minDelay, setMinDelay] = useState(10), [maxDelay, setMaxDelay] = useState(30);
  const [restEvery, setRestEvery] = useState(25), [restDuration, setRestDuration] = useState(90);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loadingTemplate, setLoadingTemplate] = useState(false);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [spinNonce, setSpinNonce] = useState(0);
  const [previewIndex, setPreviewIndex] = useState(0);
  const submission = useRef(false);
  const formRef = useRef<HTMLFieldSetElement>(null);
  const { data: products = [] } = useProducts(agentId);
  const create = useCreateBroadcast(agentId);
  const createSchedule = useCreateSchedule(agentId);
  const groupsQuery = useBroadcastGroups(agentId, open && target === 'group');
  const groups = groupsQuery.data || [];
  const rotation = useBroadcastRotation(agentId);
  const parsed = useMemo(() => broadcastRecipients(recipientsText), [recipientsText]);
  const recipients: Recipient[] = target === 'group' ? selectedGroups.map(jid => ({ number: jid, name: groups.find(group => group.jid === jid)?.name || '' })) : parsed.recipients;
  const variableKeys = recipientVariableKeys(recipients);
  const currentPreviewIndex = Math.min(previewIndex, Math.max(0, recipients.length - 1));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- nonce requests another preview without changing the draft
  const spun = useMemo(() => HAS_SPIN.test(message) ? spinPreview(message) : message, [message, spinNonce]);
  const sample = previewRecipientMessage(spun, recipients[currentPreviewIndex]);
  const product = products.find(item => item.id === productId);
  const audio = isAudioAttachment(file);
  const saving = create.isPending || createSchedule.isPending;
  const busy = saving || confirming || loadingTemplate || loadingRecipients;
  const senderProblem = scheduled || target === 'group' ? '' : rotation.problem;
  const delayError = ![minDelay, maxDelay, restEvery, restDuration].every(Number.isInteger)
    ? 'Gunakan angka bulat untuk jeda pengiriman.'
    : minDelay < 1 || maxDelay < minDelay ? 'Jeda minimal 1 detik; maksimal tidak boleh lebih kecil.'
      : restEvery < 0 || (restEvery > 0 && restDuration < 1) ? 'Lama istirahat minimal 1 detik.' : '';
  const clearErrors = () => setErrors({});
  const attach = (next: File | null, voice = false, seconds = 0) => {
    const problem = next ? attachmentError(next) : '';
    if (problem) { setErrors({ file: problem }); return; }
    setFile(next); setVoiceNote(voice); setAudioSeconds(seconds); setProductId(''); clearErrors();
  };
  const messageErrors = () => {
    const next: Record<string, string> = {};
    if (!message.trim() && !audio) next.message = 'Isi pesan terlebih dahulu.';
    if (audio && message.trim()) next.message = 'Audio dikirim tanpa teks. Kosongkan pesan untuk melanjutkan.';
    if (file) { const problem = attachmentError(file); if (problem) next.file = problem; }
    if (productId && !product) next.message = 'Produk tidak tersedia. Pilih ulang atau lepas produk.';
    return next;
  };
  const recipientErrors = () => {
    if (recipients.length > 1000) return 'Maksimal 1.000 penerima per Blast.';
    const variableError = messageVariableError(message, recipients);
    if (variableError) return variableError;
    if (target === 'group') return groupsQuery.isPending ? 'Tunggu hingga daftar grup selesai dimuat.'
      : (groupsQuery.isError && !groupsQuery.data) ? 'Daftar grup belum tersedia. Muat ulang terlebih dahulu.'
        : selectedGroups.some(jid => !groups.some(group => group.jid === jid)) ? 'Ada grup yang tidak tersedia. Pilih ulang grup.'
          : !selectedGroups.length ? 'Pilih minimal satu grup.' : '';
    return parsed.error || (parsed.invalid ? `${parsed.invalid} baris tidak valid. Perbaiki atau gunakan Format otomatis.`
      : !recipients.length ? 'Masukkan minimal satu nomor penerima.' : '');
  };
  const send = async () => {
    if (submission.current || busy) return;
    const issues = messageErrors();
    const recipientError = recipientErrors();
    if (recipientError) issues.recipients = recipientError;
    if (delayError || senderProblem) issues.send = delayError || senderProblem;
    const timestamp = scheduled ? scheduleTimestamp(when.date, when.time) : null;
    if (timestamp?.error) issues.time = timestamp.error;
    if (Object.keys(issues).length) {
      setErrors(issues);
      requestAnimationFrame(() => {
        const field = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]');
        field?.focus(); field?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
      return;
    }
    // Lock before confirmation as well as the request, preventing double submission.
    submission.current = true; setConfirming(true); clearErrors();
    try {
      let id: number | null;
      if (scheduled) {
        const form = new FormData();
        const fields = { message, target_type: target, recipients: JSON.stringify(recipients), run_at: timestamp!.iso!, min_delay: minDelay, max_delay: maxDelay, rest_every: restEvery, rest_duration: restDuration };
        for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
        if (file) form.append('file', file);
        if (voiceNote) form.append('voice_note', 'true');
        if (audioSeconds) form.append('audio_seconds', String(audioSeconds));
        if (productId) form.append('product_id', String(productId));
        id = (await createSchedule.mutateAsync(form)).data?.id || null;
        swalToast(`Jadwal tersimpan untuk ${recipients.length} ${target === 'group' ? 'grup' : 'penerima'}.`);
      } else {
        if (!await swalConfirm(`Mulai Blast ke ${recipients.length} ${target === 'group' ? 'grup' : 'nomor'}?`, target === 'group' ? 'Pastikan pengiriman diizinkan oleh pengelola grup.' : 'Pesan akan dikirim sesuai pratinjau. Kontak yang membalas STOP otomatis dilewati.')) return;
        const result = await create.mutateAsync({
        target_type: target, message, recipients, min_delay: minDelay, max_delay: maxDelay,
        rest_every: restEvery, rest_duration: restDuration, file, voice_note: voiceNote, audio_seconds: audioSeconds,
        agent_ids: target === 'number' && rotation.ids.length ? [agentId, ...rotation.ids] : undefined,
        product_id: productId || undefined, safety: defaultBroadcastSafetyForm(),
      });
        id = result.data?.id || null;
        swalToast(`Blast dimulai untuk ${recipients.length} penerima.`);
      }
      setMessage(''); setRecipientsText(''); setFile(null); setVoiceNote(false); setAudioSeconds(0);
      setProductId(''); rotation.setIds([]); clearErrors();
      setSelectedGroups([]); setTarget('number');
      onStarted(id, scheduled ? when.date : undefined);
    } catch (cause) {
      setErrors({ send: (cause as { response?: { data?: { error?: string } } })?.response?.data?.error || (scheduled ? 'Jadwal belum bisa disimpan. Coba lagi.' : 'Blast belum bisa dimulai. Coba lagi.') });
    } finally { submission.current = false; setConfirming(false); }
  };

  return <Dialog open={open} onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="lg" fullScreen={mobile} aria-labelledby={titleId}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: { xs: 2, sm: 3 }, py: 2 }}>
      <DialogTitle id={titleId} sx={{ p: 0 }}>{scheduled ? 'Buat Jadwal Blast' : 'Buat Blast'}</DialogTitle>
      <IconButton aria-label="Tutup editor Blast" disabled={busy} onClick={onClose}><CloseIcon /></IconButton>
    </Box>
    <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
      <Box component="fieldset" ref={formRef} disabled={busy} sx={{ border: 0, p: 0, m: 0, minWidth: 0, display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1.1fr)' }, gap: { xs: 3, md: 4 }, alignItems: 'start' }}>
        <Stack component="section" role="region" aria-label="Data penerima Blast" spacing={2} sx={{ minWidth: 0 }}>
          <Box>
            <Typography variant="h6">Data penerima</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Isi data terlebih dahulu. Kolom tambahannya langsung tersedia sebagai variabel pesan.</Typography>
          </Box>
          {<ToggleButtonGroup value={target} exclusive size="small" aria-label="Tujuan pengiriman" onChange={(_, value) => { if (value) { setTarget(value); clearErrors(); } }}>
            <ToggleButton value="number">Nomor pribadi</ToggleButton><ToggleButton value="group">Grup WhatsApp</ToggleButton>
          </ToggleButtonGroup>}
          {target === 'number' ? <RecipientField agentId={agentId} value={recipientsText} onChange={value => { setRecipientsText(value); clearErrors(); }} error={errors.recipients} onLoadingChange={setLoadingRecipients} compact customVariables />
            : <GroupRecipients key={agentId} agentId={agentId} groups={groups} selected={selectedGroups} onChange={value => { setSelectedGroups(value); clearErrors(); }} loading={groupsQuery.isPending} failed={groupsQuery.isError && !groupsQuery.data} onReload={() => void groupsQuery.refetch()} error={errors.recipients} />}
          {target === 'number' && parsed.duplicate > 0 && <Typography variant="caption" color="text.secondary">{parsed.duplicate} nomor duplikat digabung; data pertama dipakai.</Typography>}
          <Divider />
          {scheduled && <>
            <Typography variant="subtitle2">Waktu pengiriman</Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField label="Tanggal" type="date" size="small" fullWidth value={when.date} error={!!errors.time}
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: localDateKey(new Date()) } }} onChange={event => { setWhen({ ...when, date: event.target.value }); clearErrors(); }} />
              <TextField label="Jam" type="time" size="small" fullWidth value={when.time} error={!!errors.time}
                slotProps={{ inputLabel: { shrink: true } }} onChange={event => { setWhen({ ...when, time: event.target.value }); clearErrors(); }} />
            </Stack>
            <Typography variant="caption" color={errors.time ? 'error' : 'text.secondary'}>{errors.time || `Zona waktu: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`}</Typography>
          </>}
          <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 2 }}>
            <Typography color="text.secondary" variant="body2">Pengirim</Typography>
            <Typography variant="body2" sx={{ textAlign: 'right' }}>{target === 'number' && rotation.ids.length ? `${rotation.pool.length} nomor` : rotation.agents.find(agent => agent.id === agentId)?.name || 'Nomor utama'}</Typography>
          </Stack>
          <Accordion disableGutters elevation={0}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}><Box><Typography variant="body2">Pengaturan pengiriman</Typography><Typography variant="caption" color="text.secondary">Jeda {minDelay}–{maxDelay} detik</Typography></Box></AccordionSummary>
            <AccordionDetails><Stack spacing={2}>
              <DelayFields {...{ minDelay, maxDelay, restEvery, restDuration, setMinDelay, setMaxDelay, setRestEvery, setRestDuration }} error={delayError} onEditDelay={clearErrors} />
              {!scheduled && target === 'number' && <><Divider /><BroadcastRotationSettings rotation={rotation} /></>}
            </Stack></AccordionDetails>
          </Accordion>
          {(senderProblem || delayError) && <Alert severity="warning" action={!scheduled && rotation.failed ? <Button color="inherit" onClick={rotation.refresh}>Coba lagi</Button> : undefined}>{senderProblem || delayError}</Alert>}
          {scheduled && <Typography variant="caption" color="text.secondary">Pastikan ChatLoop berjalan dan WhatsApp terhubung saat jadwal dimulai.</Typography>}
        </Stack>
        <Stack component="section" role="region" aria-label="Pesan dan pratinjau Blast" spacing={2} sx={{ minWidth: 0, pl: { md: 3 }, borderLeft: { md: '1px solid' }, borderColor: { md: 'divider' } }}>
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography variant="h6">Pesan</Typography>
            <TemplatePicker key={agentId} agentId={agentId} supportsAttachment disabled={busy} onLoadingChange={setLoadingTemplate}
              onPick={(body, attachment) => { setMessage(body); attach(attachment || null); }} />
          </Stack>
          {products.length > 0 && <TextField select size="small" label="Produk (opsional)" value={productId} onChange={event => {
            const id = event.target.value ? Number(event.target.value) : '';
            const next = products.find(item => item.id === id);
            attach(null); setProductId(id);
            if (next) setMessage([`*${next.name}*`, next.price, next.description].filter(Boolean).join('\n\n'));
          }}>
            <MenuItem value="">Tanpa produk</MenuItem>
            {products.map(item => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
          </TextField>}
          <WhatsAppEditor label="Pesan" value={message} onChange={value => { setMessage(value); clearErrors(); }} nameVariable spinText variables={variableKeys} rows={6}
            disabled={busy} showPreviewToggle={false} placeholder="Contoh: Halo {nama}, paket Anda {paket}." error={!!errors.message} helperText={errors.message} />
          <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
            <Button component="label" variant="outlined" size="small" disabled={busy || !!productId} startIcon={<AttachFileIcon />}>{file ? 'Ganti file' : 'Tambah file'}
              <input hidden type="file" accept={`image/*,video/*,${AUDIO_FILE_ACCEPT},.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip`}
                onChange={event => { const next = event.target.files?.[0]; event.target.value = ''; if (next) attach(next); }} />
            </Button>
            <VoiceNoteRecorder disabled={busy || !!productId} onRecorded={(recorded, seconds) => { attach(recorded, true, seconds); setMessage(''); }} />
            {file && <Chip label={voiceNote ? 'Voice note' : file.name} size="small" onDelete={busy ? undefined : () => attach(null)} sx={{ maxWidth: '100%' }} />}
            {productId && <Chip label={target === 'group' ? 'Gambar produk' : 'Gambar & tombol produk'} size="small" onDelete={busy ? undefined : () => setProductId('')} />}
          </Stack>
          {errors.file && <Alert severity="error">{errors.file}</Alert>}
          {audio && <Typography variant="caption" color="text.secondary">Audio dikirim tanpa teks. Maksimal 16 MB.</Typography>}
          <Divider />
          {!!recipients.length && <TextField select fullWidth size="small" label="Pratinjau penerima" value={currentPreviewIndex} onChange={event => setPreviewIndex(Number(event.target.value))}>
            {recipients.map((recipient, index) => <MenuItem key={recipient.number} value={index}>{recipient.name ? `${recipient.name} · ${recipient.number}` : recipient.number}</MenuItem>)}
          </TextField>}
          <MessagePreview message={sample} file={file} imageURL={product?.image_url} />
          {!recipients.length && <Typography variant="caption" color="text.secondary">Isi data penerima untuk melihat nama dan nilai variabel pada pratinjau.</Typography>}
          {productId && <Typography variant="caption" color="text.secondary">{target === 'group' ? 'Gambar dan teks produk dikirim tanpa tombol.' : 'Tombol produk ikut dikirim.'}</Typography>}
          {HAS_SPIN.test(message) && <Button size="small" startIcon={<RefreshIcon />} onClick={() => setSpinNonce(n => n + 1)} sx={{ alignSelf: 'flex-start' }}>Variasi lain</Button>}
        </Stack>
      </Box>
      {errors.send && <Alert severity="error" sx={{ mt: 2 }}>{errors.send}</Alert>}
    </DialogContent>
    <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, justifyContent: 'space-between' }}>
      <Button disabled={busy} onClick={onClose}>Tutup</Button>
      <Button variant="contained" disabled={busy || !!senderProblem || !!delayError} startIcon={saving ? <CircularProgress size={16} color="inherit" /> : scheduled ? <EventIcon /> : <SendIcon />} onClick={() => void send()}>
        {saving ? 'Menyimpan…' : loadingTemplate ? 'Memuat template…' : scheduled ? `Simpan jadwal (${recipients.length})` : `Mulai Blast (${recipients.length})`}
      </Button>
    </DialogActions>
  </Dialog>;
}
