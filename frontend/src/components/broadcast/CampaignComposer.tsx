// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useId, useMemo, useRef, useState } from 'react';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Chip, CircularProgress,
  Dialog, DialogActions, DialogContent, Divider, MenuItem,
  Stack, TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import RecipientsIcon from '@mui/icons-material/PeopleOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import ScheduleIcon from '@mui/icons-material/ScheduleOutlined';
import SettingsIcon from '@mui/icons-material/TuneRounded';
import BlastDialogHeader from './BlastDialogHeader';
import { blastDialogPaper } from './presentation';
import { asDate, shortDate } from './calendar';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import RefreshIcon from '@mui/icons-material/Refresh';
import SendIcon from '@mui/icons-material/Send';
import EventIcon from '@mui/icons-material/EventOutlined';
import { useCreateBroadcast, useCreateSchedule, useManagedGroups, useProducts } from '../../hooks';
import { AUDIO_FILE_ACCEPT, attachmentError, isAudioAttachment } from '../../services/audioAttachment';
import { defaultBroadcastSafetyForm } from '../../services/broadcastSafety';
import { swalConfirm, swalToast } from '../../services/swal';
import MessagePreview from '../common/MessagePreview';
import ScheduleLimits from '../common/ScheduleLimits';
import RecipientField from '../RecipientField';
import TemplatePicker from '../TemplatePicker';
import VoiceNoteRecorder from '../VoiceNoteRecorder';
import WhatsAppEditor from '../WhatsAppEditor';
import BroadcastRotationSettings from './BroadcastRotationSettings';
import DelayFields from './DelayFields';
import { broadcastRecipients, HAS_SPIN, spinPreview } from './broadcastDraft';
import { useBroadcastRotation } from './useBroadcastRotation';
import GroupRecipients from './GroupRecipients';
import { defaultLateMinutes, localDateKey, minimumBlastMinutes, scheduleTimestamp, scheduleWindow, suggestedSchedule } from './scheduleDraft';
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
  const [lateMinutes, setLateMinutes] = useState(defaultLateMinutes);
  const [sendUntil, setSendUntil] = useState<string | null>(null);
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
  const jumpTo = (section: string) => {
    const target = section === 'recipients' ? formRef.current : formRef.current?.querySelector<HTMLElement>('[data-section="' + section + '"]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  };
  const { data: products = [] } = useProducts(agentId);
  const create = useCreateBroadcast(agentId);
  const createSchedule = useCreateSchedule(agentId);
  const groupsQuery = useManagedGroups(agentId, open && target === 'group');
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
  const senderProblem = scheduled ? '' : rotation.problem;
  const delayError = ![minDelay, maxDelay, restEvery, restDuration].every(Number.isInteger)
    ? 'Gunakan angka bulat untuk jeda pengiriman.'
    : minDelay < 1 || maxDelay < minDelay ? 'Jeda minimal 1 detik. Jeda maksimal tidak boleh lebih kecil.'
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
    if (target === 'group' && recipients.length > 200) return 'Pilih maksimal 200 grup.';
    if (recipients.length > 1000) return 'Maksimal 1.000 penerima per Blast.';
    const variableError = messageVariableError(message, recipients);
    if (variableError) return variableError;
    if (target === 'group') return groupsQuery.isPending ? 'Tunggu hingga daftar grup selesai dimuat.'
      : groupsQuery.isError ? 'Daftar grup belum tersedia. Muat ulang terlebih dahulu.'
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
    const limits = scheduleWindow(timestamp?.iso, lateMinutes, sendUntil);
    if (timestamp?.error) issues.time = timestamp.error;
    if (limits.error) issues.end = limits.error;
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
        form.append('late_minutes', String(lateMinutes));
        if (limits.sendUntil) form.append('send_until', limits.sendUntil);
        for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
        if (file) form.append('file', file);
        if (voiceNote) form.append('voice_note', 'true');
        if (audioSeconds) form.append('audio_seconds', String(audioSeconds));
        if (productId) form.append('product_id', String(productId));
        id = (await createSchedule.mutateAsync(form)).data?.id || null;
        swalToast(`Jadwal tersimpan untuk ${recipients.length} ${target === 'group' ? 'grup' : 'penerima'}.`);
      } else {
        if (target === 'group' ? !await swalConfirm('Mulai Blast ke ' + recipients.length + ' grup?', 'Pesan masuk ke percakapan grup yang dipilih. Pastikan grup mengizinkan pesan ini.') : !await swalConfirm(`Mulai Blast ke ${recipients.length} nomor?`, 'Pesan akan dikirim sesuai pratinjau. Kontak yang membalas STOP otomatis dilewati.')) return;
        const result = await create.mutateAsync({
        message, recipients, target_type: target, min_delay: minDelay, max_delay: maxDelay,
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
      setLateMinutes(defaultLateMinutes); setSendUntil(null);
      onStarted(id, scheduled ? when.date : undefined);
    } catch (cause) {
      setErrors({ send: (cause as { response?: { data?: { error?: string } } })?.response?.data?.error || (scheduled ? 'Jadwal belum bisa disimpan. Coba lagi.' : 'Blast belum bisa dimulai. Coba lagi.') });
    } finally { submission.current = false; setConfirming(false); }
  };

  const sender = rotation.ids.length
    ? rotation.pool.length + ' nomor'
    : rotation.agents.find(agent => agent.id === agentId)?.name || 'Nomor utama';
  const dateLabel = scheduled && Number.isFinite(asDate(when.date).getTime()) ? shortDate(when.date) : '';
  return <Dialog open={open} onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="lg" fullScreen={mobile}
    slotProps={{ paper: { sx: { ...blastDialogPaper(mobile), maxWidth: mobile ? '100%' : 1140 } } }} aria-labelledby={titleId}>
    <BlastDialogHeader titleId={titleId} title={scheduled ? 'Buat Jadwal Blast' : 'Buat Blast'}
      subtitle={'Pengirim · ' + sender} scheduled={scheduled} busy={busy} closeLabel="Tutup editor Blast" onClose={onClose} />
    <Stack component="nav" aria-label="Pintasan editor" direction="row" sx={{
      display: { xs: 'flex', md: 'none' }, gap: .5, px: 1.5, pb: 1, overflowX: 'auto', flexShrink: 0,
      '& button': { flex: 1, minHeight: 36, px: .5, fontSize: 13, bgcolor: 'var(--color-surface-muted)' },
    }}>
      <Button size="small" onClick={() => jumpTo('recipients')}>Penerima</Button>
      <Button size="small" onClick={() => jumpTo('message')}>Pesan</Button>
      <Button size="small" onClick={() => jumpTo('preview')}>Pratinjau</Button>
    </Stack>
    <DialogContent dividers sx={{ px: { xs: 2, sm: 3 }, py: { xs: 2, sm: 2.5 }, borderBottom: 0 }}>
      <Box component="fieldset" tabIndex={-1} ref={formRef} disabled={busy} sx={{ border: 0, p: 0, m: 0, minWidth: 0, scrollMarginTop: 16, '&:focus': { outline: 0 } }}>
        {scheduled && <Box component="section" aria-label="Waktu pengiriman" sx={{ mb: 2.5, bgcolor: 'var(--color-surface-muted)',
          borderRadius: '18px', p: { xs: 1.5, sm: 2 } }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ alignItems: { sm: 'center' }, gap: 1.75 }}>
            <Stack direction="row" sx={{ alignItems: 'center', gap: 1.5, flex: 1 }}>
              <ScheduleIcon color="primary" sx={{ display: { xs: 'none', sm: 'block' } }} />
              <Box>
                <Typography sx={{ fontWeight: 500, fontSize: 15 }}>{dateLabel || 'Waktu pengiriman'}</Typography>
                <Typography variant="caption" color="text.secondary">Zona waktu · {Intl.DateTimeFormat().resolvedOptions().timeZone}</Typography>
              </Box>
            </Stack>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 1fr)', gap: 1.25,
              width: { sm: 310, md: 355 }, '& .MuiInputBase-root': { bgcolor: 'background.paper' },
              '@media (max-width: 359px)': { gridTemplateColumns: '1fr', rowGap: 1.5 } }}>
              <TextField label="Tanggal" type="date" size="small" fullWidth value={when.date} error={!!errors.time}
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: localDateKey(new Date()) } }} onChange={event => { setWhen({ ...when, date: event.target.value }); clearErrors(); }} />
              <TextField label="Jam" type="time" size="small" fullWidth value={when.time} error={!!errors.time}
                slotProps={{ inputLabel: { shrink: true } }} onChange={event => { setWhen({ ...when, time: event.target.value }); clearErrors(); }} />
            </Box>
          </Stack>
          {errors.time && <Typography role="alert" variant="body2" color="error" sx={{ mt: 1 }}>{errors.time}</Typography>}
        </Box>}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1.1fr)' },
          gap: { xs: 3, md: 3.5 }, alignItems: 'start' }}>
          <Stack component="section" role="region" aria-label="Data penerima Blast" spacing={2} sx={{ minWidth: 0 }}>
            <Stack direction="row" sx={{ minHeight: 36, alignItems: 'center', gap: 1 }}>
              <RecipientsIcon color="primary" sx={{ fontSize: 21 }} />
              <Typography component="h3" sx={{ fontWeight: 500, fontSize: 17 }}>Data penerima</Typography>
            </Stack>
            <ToggleButtonGroup value={target} exclusive fullWidth size="small" aria-label="Tujuan pengiriman"
              sx={{ borderRadius: '24px', '& button': { px: .5, minHeight: 40, fontSize: 13 },
                '& button:first-of-type': { borderRadius: '24px 0 0 24px' }, '& button:last-of-type': { borderRadius: '0 24px 24px 0' },
                '& .Mui-selected': { bgcolor: 'var(--workspace-selected) !important', color: 'var(--workspace-on-selected) !important' } }}
              onChange={(_, value) => { if (value) { setTarget(value); if (value === 'group') { rotation.setIds([]); setLoadingRecipients(false); } setPreviewIndex(0); clearErrors(); } }}>
              <ToggleButton value="number">Nomor pribadi</ToggleButton><ToggleButton value="group">Grup WhatsApp</ToggleButton>
            </ToggleButtonGroup>
            {target === 'number' ? <RecipientField agentId={agentId} value={recipientsText} onChange={value => { setRecipientsText(value); clearErrors(); }} error={errors.recipients} onLoadingChange={setLoadingRecipients} compact customVariables />
              : <GroupRecipients agentId={agentId} groups={groups} selected={selectedGroups} onChange={value => { setSelectedGroups(value); clearErrors(); }} loading={groupsQuery.isPending} failed={groupsQuery.isError} onReload={() => void groupsQuery.refetch()} error={errors.recipients} />}
            <Accordion disableGutters elevation={0}>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <SettingsIcon sx={{ color: 'text.secondary', mr: 1.5, alignSelf: 'center', fontSize: 21 }} />
                <Box><Typography variant="body2">Pengaturan pengiriman</Typography><Typography variant="caption" color="text.secondary">Jeda {minDelay}–{maxDelay} detik</Typography></Box></AccordionSummary>
              <AccordionDetails><Stack spacing={2}>
                <DelayFields {...{ minDelay, maxDelay, restEvery, restDuration, setMinDelay, setMaxDelay, setRestEvery, setRestDuration }} error={delayError} onEditDelay={clearErrors} />
                {!scheduled && target === 'number' && <><Divider /><BroadcastRotationSettings rotation={rotation} /></>}
              </Stack></AccordionDetails>
            </Accordion>
            {scheduled && <Stack spacing={1.75}>
              <Typography variant="subtitle2">Batas pengiriman</Typography>
              <ScheduleLimits startISO={scheduleTimestamp(when.date, when.time).iso} lateMinutes={lateMinutes}
                disabled={busy} onChange={setLateMinutes}
                end={{ value: sendUntil, onChange: value => { setSendUntil(value); clearErrors(); },
                  minimumMinutes: minimumBlastMinutes(recipients.length, minDelay, restEvery, restDuration) }} />
            </Stack>}
            {(senderProblem || delayError) && <Alert severity="warning" action={!scheduled && rotation.failed ? <Button color="inherit" onClick={rotation.refresh}>Coba lagi</Button> : undefined}>{senderProblem || delayError}</Alert>}
          </Stack>
          <Stack component="section" role="region" aria-label="Pesan dan pratinjau Blast" data-section="message" tabIndex={-1} spacing={2} sx={{ minWidth: 0, outline: 0, pl: { md: 3.5 }, pt: { xs: 2.5, md: 0 }, borderTop: { xs: '1px solid', md: 0 }, borderLeft: { md: '1px solid' }, borderColor: { xs: 'divider', md: 'divider' } }}>
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
              <Stack direction="row" sx={{ alignItems: 'center', gap: 1, minHeight: 36 }}>
                <EditIcon color="primary" sx={{ fontSize: 20 }} />
                <Typography component="h3" sx={{ fontWeight: 500, fontSize: 17 }}>Pesan</Typography>
              </Stack>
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
            <Divider data-section="preview" tabIndex={-1} sx={{ outline: 0 }} />
            {!!recipients.length && <TextField select fullWidth size="small" label="Pratinjau penerima" value={currentPreviewIndex} onChange={event => setPreviewIndex(Number(event.target.value))}>
              {recipients.map((recipient, index) => <MenuItem key={recipient.number} value={index}>{recipient.name ? `${recipient.name} · ${recipient.number}` : recipient.number}</MenuItem>)}
            </TextField>}
            <MessagePreview message={sample} file={file} imageURL={product?.image_url} />
            {!recipients.length && <Typography variant="caption" color="text.secondary">Isi data penerima untuk melihat nama dan nilai variabel pada pratinjau.</Typography>}
            {productId && <Typography variant="caption" color="text.secondary">{target === 'group' ? 'Gambar dan teks produk dikirim tanpa tombol.' : 'Tombol produk ikut dikirim.'}</Typography>}
            {HAS_SPIN.test(message) && <Button size="small" startIcon={<RefreshIcon />} onClick={() => setSpinNonce(n => n + 1)} sx={{ alignSelf: 'flex-start' }}>Variasi lain</Button>}
          </Stack>
        </Box>
      </Box>
    </DialogContent>
    {errors.send && <Alert severity="error">{errors.send}</Alert>}
    <DialogActions sx={{ px: { xs: 1.5, sm: 3 }, py: { xs: 1.5, sm: 2 }, justifyContent: 'flex-end',
      '& button': { minHeight: 42 }, '@media (max-width: 359px)': { '& button': { px: 1.25, fontSize: 13 } } }}>
      <Button disabled={busy} onClick={onClose}>Tutup</Button>
      <Button variant="contained" disabled={busy || !!senderProblem || !!delayError} startIcon={saving ? <CircularProgress size={16} color="inherit" /> : scheduled ? <EventIcon /> : <SendIcon />} onClick={() => void send()}>
        {saving ? 'Menyimpan…' : loadingTemplate ? 'Memuat template…' : scheduled ? `Simpan jadwal (${recipients.length})` : `Mulai Blast (${recipients.length})`}
      </Button>
    </DialogActions>
  </Dialog>;
}
