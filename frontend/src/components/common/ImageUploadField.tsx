// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useRef, useState } from 'react';
import { Box, Button, Dialog, DialogContent, DialogTitle, IconButton, Stack, Typography } from '@mui/material';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import CloseIcon from '@mui/icons-material/Close';

/** Shared controlled image input. Existing URLs are kept until a new file is chosen. */
export default function ImageUploadField({ title = 'Gambar', hint, preview: sourcePreview = '', file, onChange, onRemove, disabled = false, compact = false }: {
  title?: string; hint?: string; preview?: string; file?: File | null;
  onChange: (file: File) => void; onRemove?: () => void; disabled?: boolean;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(false);
  const [local, setLocal] = useState<{ file: File; url: string } | null>(null);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    let active = true;
    queueMicrotask(() => { if (active) setLocal({ file, url }); });
    return () => { active = false; URL.revokeObjectURL(url); };
  }, [file]);
  const preview = (file && local?.file === file ? local.url : '') || sourcePreview;
  return <Stack spacing={1}>
    {(!compact || preview) && <Typography variant="subtitle2">{title}</Typography>}
    <Box sx={{ border: compact && !preview ? 0 : '1px dashed', borderColor: error ? 'error.main' : 'divider', borderRadius: 1, p: compact && !preview ? 0 : 2, bgcolor: compact && !preview ? 'transparent' : 'action.hover' }}>
      {preview ? <Box component="button" type="button" aria-label={`Perbesar ${title.toLowerCase()}`} onClick={() => setZoom(true)}
        sx={{ display: 'block', width: '100%', p: 0, border: 0, bgcolor: 'transparent', cursor: 'zoom-in', mb: 1.5 }}>
        <Box component="img" src={preview} alt={title} sx={{ display: 'block', width: '100%', height: 148, objectFit: 'contain', borderRadius: 1 }} />
      </Box> : !compact && <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', py: 2, gap: 1 }}>
        <AddPhotoAlternateOutlinedIcon sx={{ fontSize: 32, color: 'text.secondary' }} />
        <Typography variant="caption" color="text.secondary">JPG, PNG, WebP · maks. 10 MB</Typography>
      </Box>}
      {file?.name && <Typography variant="caption" noWrap title={file.name} sx={{ display: 'block', mb: 1 }}>{file.name}</Typography>}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Upload ${title.toLowerCase()}`} hidden disabled={disabled}
        onChange={event => {
          const file = event.target.files?.[0]; event.target.value = '';
          if (!file) return;
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Gunakan gambar JPG, PNG, atau WebP.'); return; }
          if (file.size > 10 * 1024 * 1024 || !file.size) { setError('Ukuran gambar harus 1 byte–10 MB.'); return; }
          setError(''); onChange(file);
        }} />
      <Stack direction="row" spacing={1} sx={{ justifyContent: compact && !preview ? 'flex-start' : 'center', alignItems: 'center', flexWrap: 'wrap' }}>
        <Button variant="outlined" size="small" startIcon={compact && !preview ? <AddPhotoAlternateOutlinedIcon /> : undefined} disabled={disabled} onClick={() => input.current?.click()}>{preview ? 'Ganti gambar' : compact ? 'Tambah gambar' : 'Upload gambar'}</Button>
        {compact && !preview && <Typography variant="caption" color="text.secondary">JPG, PNG, WebP · 10 MB</Typography>}
        {preview && onRemove && <Button size="small" color="inherit" disabled={disabled} onClick={() => { setError(''); onRemove(); }}>Hapus</Button>}
      </Stack>
    </Box>
    {(error || hint) && <Typography variant="caption" color={error ? 'error.main' : 'text.secondary'} role={error ? 'alert' : undefined}>{error || hint}</Typography>}
    <Dialog open={zoom} onClose={() => setZoom(false)} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>{title}<IconButton aria-label="Tutup gambar" onClick={() => setZoom(false)}><CloseIcon /></IconButton></DialogTitle>
      <DialogContent><Box component="img" src={preview} alt={title} sx={{ width: '100%', maxHeight: '70vh', objectFit: 'contain' }} /></DialogContent>
    </Dialog>
  </Stack>;
}
