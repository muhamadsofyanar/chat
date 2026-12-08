// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import { loadTemplateAttachment } from '../services/templateAttachment';
import type { Template } from '../types';
import WhatsAppText from './inbox/WhatsAppText';
import { swalToast } from '../services/swal';

export default function TemplatePreviewDialog({ agentId, template, onClose, onEdit }: { agentId: number; template: Template; onClose: () => void; onEdit?: () => void }) {
  const [attachment, setAttachment] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!template.file_name) return;
    const controller = new AbortController();
    let url = '';
    void loadTemplateAttachment(agentId, template, controller.signal).then(file => {
      if (!file || controller.signal.aborted) return;
      url = URL.createObjectURL(file);
      setAttachment({ file, url });
    }).catch(() => { if (!controller.signal.aborted) setError('Lampiran belum dapat dimuat. Coba lagi.'); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [agentId, template, retry]);
  const type = attachment?.file.type || template.mimetype || '';
  return <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="template-preview-title">
    <DialogTitle id="template-preview-title">Detail template</DialogTitle>
    <DialogContent dividers>
      <Typography component="h2" variant="subtitle1" sx={{ mb: 1 }}>{template.title}</Typography>
      <Box sx={{ p: 2, bgcolor: 'background.default', border: '1px solid', borderColor: 'divider', borderRadius: 1, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><WhatsAppText text={template.body} /></Box>
      {template.file_name && <Stack spacing={1.5} sx={{ mt: 2.5 }}>
        <Typography variant="subtitle2">Lampiran</Typography>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
          <InsertDriveFileOutlinedIcon color="action" />
          <Box sx={{ minWidth: 0 }}><Typography variant="body2" sx={{ overflowWrap: 'anywhere', fontWeight: 500 }}>{template.file_name}</Typography>
            <Typography variant="caption">{type || template.media_type || 'File'}{attachment ? ` · ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(attachment.file.size / 1024)} KB` : ''}</Typography></Box>
        </Stack>
        {error ? <Alert severity="error" action={<Button color="inherit" onClick={() => { setError(''); setRetry(value => value + 1); }}>Coba lagi</Button>}>{error}</Alert> : !attachment ? <Box role="status" aria-label="Memuat lampiran" sx={{ py: 2, textAlign: 'center' }}><CircularProgress size={24} /></Box> : <>
          {type.startsWith('image/') ? <Box component="img" src={attachment.url} alt={template.file_name} sx={{ display: 'block', maxWidth: '100%', maxHeight: 360, objectFit: 'contain', borderRadius: 1 }} />
            : type.startsWith('video/') ? <Box component="video" src={attachment.url} controls preload="metadata" sx={{ width: '100%', maxHeight: 360, borderRadius: 1 }} />
            : type.startsWith('audio/') ? <Box component="audio" src={attachment.url} controls preload="metadata" sx={{ width: '100%' }} />
            : <Typography variant="body2" sx={{ color: 'text.secondary' }}>Unduh lampiran untuk membuka isi dokumen.</Typography>}
          <Button component="a" href={attachment.url} download={attachment.file.name} variant="outlined" startIcon={<DownloadOutlinedIcon />} sx={{ alignSelf: 'flex-start' }}>Unduh lampiran</Button>
        </>}
      </Stack>}
    </DialogContent>
    <DialogActions sx={{ flexWrap: 'wrap' }}><Button color="inherit" onClick={async () => { try { await navigator.clipboard.writeText(template.body); swalToast('Teks disalin.'); } catch { swalToast('Teks belum bisa disalin.', 'error'); } }}>Salin teks</Button>{onEdit && <Button onClick={onEdit}>Edit</Button>}<Button variant="outlined" onClick={onClose}>Tutup</Button></DialogActions>
  </Dialog>;
}
