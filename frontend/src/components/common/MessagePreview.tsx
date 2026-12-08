// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useState } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import InsertDriveFileIcon from '@mui/icons-material/InsertDriveFileOutlined';
import WhatsAppText from '../inbox/WhatsAppText';

/** Shared message preview for composing templates and checking a Blast. */
export default function MessagePreview({ message, file, imageURL, fileName, recipientName, title = 'Pratinjau pesan' }: {
  message: string; file?: File | null; imageURL?: string; fileName?: string; recipientName?: string; title?: string;
}) {
  const [local, setLocal] = useState<{ file: File; url: string } | null>(null);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file); let active = true;
    queueMicrotask(() => { if (active) setLocal({ file, url }); });
    return () => { active = false; URL.revokeObjectURL(url); };
  }, [file]);
  const url = (file && local?.file === file ? local.url : '') || imageURL || '';
  const type = file?.type || (imageURL ? 'image/' : '');
  const name = file?.name || fileName;
  const body = recipientName ? message.replaceAll('{nama}', recipientName) : message;
  return <Box sx={{ minWidth: 0 }}>
    {title && <Typography variant="subtitle2" sx={{ mb: 1.5 }}>{title}</Typography>}
    <Box sx={{ p: 2, bgcolor: 'action.hover', borderRadius: 1 }}>
      <Box sx={{ bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
        {url && type.startsWith('image/') && <Box component="img" src={url} alt={name || 'Gambar pesan'} sx={{ width: '100%', maxHeight: 260, objectFit: 'contain', display: 'block' }} />}
        {url && type.startsWith('video/') && <Box component="video" src={url} controls preload="metadata" sx={{ width: '100%', maxHeight: 260, display: 'block' }} />}
        {url && type.startsWith('audio/') && <Box component="audio" src={url} controls preload="metadata" sx={{ width: '100%', display: 'block' }} />}
        {name && !type.startsWith('image/') && !type.startsWith('video/') && !type.startsWith('audio/') && <Stack direction="row" spacing={1} sx={{ p: 1.5, alignItems: 'center' }}>
          <InsertDriveFileIcon color="action" /><Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{name}</Typography>
        </Stack>}
        {(body || !name) && <Box sx={{ p: 1.5, fontSize: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 360, overflowY: 'auto', color: body ? 'text.primary' : 'text.secondary' }}>
          <WhatsAppText text={body || 'Pesan akan tampil di sini.'} />
        </Box>}
      </Box>
    </Box>
  </Box>;
}
