// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography, useMediaQuery } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import RefreshIcon from '@mui/icons-material/Refresh';
import { HAS_SPIN, spinPreview } from '../../services/spinText';
import type { Template } from '../../types';
import { useSaveTemplate } from '../../hooks';
import { loadTemplateAttachment } from '../../services/templateAttachment';
import { swalToast } from '../../services/swal';
import WhatsAppEditor from '../WhatsAppEditor';
import MessagePreview from '../common/MessagePreview';

export default function TemplateEditor({ agentId, template, duplicate = false, onClose }: { agentId: number; template: Partial<Template>; duplicate?: boolean; onClose: () => void }) {
  const mobile = useMediaQuery(useTheme().breakpoints.down('sm'));
  const save = useSaveTemplate(agentId);
  const saving = useRef(false);
  const [title, setTitle] = useState(duplicate ? `${template.title} (salinan)` : template.title || '');
  const [body, setBody] = useState(template.body || '');
  const [file, setFile] = useState<File | null>(null);
  const [existingFile, setExistingFile] = useState<File | null>(null);
  const [removeMedia, setRemoveMedia] = useState(false);
  const [error, setError] = useState('');
  const [attachmentError, setAttachmentError] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [preview, setPreview] = useState(false);
  const [spinNonce, setSpinNonce] = useState(0);
  const sample = useMemo(() => { void spinNonce; return spinPreview(body); }, [body, spinNonce]);
  const [sampleName, setSampleName] = useState('Pelanggan');
  useEffect(() => {
    if (!template.id || !template.file_name) return;
    const controller = new AbortController();
    void loadTemplateAttachment(agentId, template as Template, controller.signal).then(file => { if (!controller.signal.aborted && file) setExistingFile(file); })
      .catch(() => { if (!controller.signal.aborted) setAttachmentError('Pratinjau lampiran belum tersedia. File tersimpan tetap dipakai.'); });
    return () => controller.abort();
  }, [agentId, template]);
  const hasAttachment = !!file || (!!template.file_name && !removeMedia);
  const submit = async () => {
    if (saving.current) return;
    setShowErrors(true); setError('');
    if (!title.trim() || !body.trim()) return;
    if (duplicate && hasAttachment && !file && !existingFile) { setError('Lampiran belum termuat. Pilih ulang file atau hapus lampiran.'); return; }
    saving.current = true;
    try {
      await save.mutateAsync({ template: { ...template, id: duplicate ? undefined : template.id, title: title.trim(), body }, file: file || (duplicate && !removeMedia ? existingFile : null), removeMedia });
      swalToast('Template disimpan.'); onClose();
    } catch (cause) { setError((cause as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Template gagal disimpan. Coba lagi.'); }
    finally { saving.current = false; }
  };
  return <Dialog open onClose={save.isPending ? undefined : onClose} fullWidth maxWidth="md" fullScreen={mobile}>
    <DialogTitle>{duplicate ? 'Duplikat template' : template.id ? 'Edit template' : 'Template baru'}</DialogTitle>
    <DialogContent dividers>
      <Box component="fieldset" disabled={save.isPending} sx={{ border: 0, m: 0, p: 0, minWidth: 0, display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 300px' }, gap: 3 }}>
        <Stack spacing={2.5}>
          <TextField label="Nama template" value={title} size="small" autoFocus onChange={e => setTitle(e.target.value)} placeholder="Konfirmasi pesanan"
            error={showErrors && !title.trim()} helperText={showErrors && !title.trim() ? 'Isi nama template.' : undefined} />
          <WhatsAppEditor label="Isi pesan" value={body} onChange={setBody} rows={6} nameVariable spinText disabled={save.isPending} showPreviewToggle={false}
            placeholder="Halo {nama}, terima kasih sudah memesan." error={showErrors && !body.trim()} helperText={showErrors && !body.trim() ? 'Isi pesan template.' : undefined} />
          <Box>
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
              <Button component="label" variant="outlined" size="small" startIcon={<AttachFileIcon />}>
                {hasAttachment ? 'Ganti lampiran' : 'Tambah lampiran'}
                <input hidden type="file" aria-label="Lampiran template" accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"
                  onChange={e => {
                    const chosen = e.target.files?.[0]; e.target.value = '';
                    if (!chosen) return;
                    if (!chosen.size || chosen.size > 64 * 1024 * 1024) { setError('Ukuran lampiran harus 1 byte–64 MB.'); return; }
                    setFile(chosen); setRemoveMedia(false); setError(''); setAttachmentError('');
                  }} />
              </Button>
              {hasAttachment && <Chip size="small" label={file?.name || template.file_name} sx={{ maxWidth: '100%' }} onDelete={() => { setFile(null); setRemoveMedia(true); setAttachmentError(''); }} />}
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Foto, video, atau dokumen · maks. 64 MB</Typography>
          </Box>
          {body.includes('{nama}') && <Typography variant="caption" color="text.secondary">{'{nama}'} mengikuti nama penerima saat dikirim.</Typography>}
          <Button variant="outlined" onClick={() => setPreview(v => !v)} sx={{ display: { md: 'none' } }}>{preview ? 'Tutup pratinjau' : 'Pratinjau pesan'}</Button>
        </Stack>
        <Box sx={{ display: { xs: preview ? 'block' : 'none', md: 'block' }, minWidth: 0 }}>
          <MessagePreview message={sample} file={file || (!removeMedia ? existingFile : null)} fileName={hasAttachment ? template.file_name : undefined} recipientName={sampleName} />
          {HAS_SPIN.test(body) && <Button size="small" startIcon={<RefreshIcon />} onClick={() => setSpinNonce(n => n + 1)}>Variasi lain</Button>}
          {body.includes('{nama}') && <TextField size="small" fullWidth label="Nama untuk pratinjau" value={sampleName} onChange={e => setSampleName(e.target.value)} sx={{ mt: 1.5 }} />}
          {attachmentError && <Alert severity="warning" sx={{ mt: 1 }}>{attachmentError}</Alert>}
        </Box>
      </Box>
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
    </DialogContent>
    <DialogActions><Button disabled={save.isPending} onClick={onClose} color="inherit">Batal</Button><Button variant="contained" disabled={save.isPending} onClick={() => { void submit(); }} startIcon={save.isPending ? <CircularProgress size={16} /> : undefined}>Simpan template</Button></DialogActions>
  </Dialog>;
}
