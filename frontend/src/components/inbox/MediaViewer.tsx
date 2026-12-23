// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useContext, useEffect, useState } from 'react';
import { Box, Button, CircularProgress, Dialog, IconButton, Stack, Typography } from '@mui/material';
import { MessageTools } from './messageTools';
import AddRounded from '@mui/icons-material/AddRounded';
import CloseIcon from '@mui/icons-material/Close';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import type { ChatMsg } from '../../types';
import MediaDownloadButton from './MediaDownloadButton';
import PdfPreview from './PdfPreview';
import { usePreviewEscape } from './usePreviewEscape';
import ZoomViewport from './ZoomViewport';
import { useInboxPalette } from './palette';

// Images reuse the visible bubble's object URL. PDF bytes are only requested
// after the recipient opens the document, and released on close/chat change.
export default function MediaViewer({ message, url, image, sticker, onClose }: {
  message: ChatMsg; url: string; image?: string; sticker?: Blob; onClose: () => void;
}) {
  const WA = useInboxPalette();
  const tools = useContext(MessageTools);
  usePreviewEscape(onClose);
  const [zoom, setZoom] = useState(1);
  const [pdf, setPdf] = useState<{ blob: Blob; href: string }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (image) return;
    const controller = new AbortController();
    let href = '';
    void (async () => {
      const response = await fetch(url, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]),
      });
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      href = URL.createObjectURL(blob);
      setPdf({ blob, href });
    })().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      if (href) URL.revokeObjectURL(href);
    };
  }, [url, image]);
  if (sticker && image) {
    return <Dialog open onClose={onClose} aria-labelledby="sticker-title" slotProps={{ paper: { sx: {
      width: 340, maxWidth: 'calc(100% - 32px)', m: 2, p: 2, borderRadius: '24px', bgcolor: WA.panel, color: WA.text,
    } } }}>
      <Stack direction="row" sx={{ alignItems: 'center', gap: .5 }}>
        <Typography id="sticker-title" component="h2" sx={{ flex: 1, pl: 1, fontSize: 19 }}>Stiker</Typography>
        <MediaDownloadButton url={url} message={message} cachedURL={image} />
        <IconButton aria-label="Tutup pratinjau stiker" onClick={onClose}><CloseIcon /></IconButton>
      </Stack>
      <Box component="img" alt="Stiker WhatsApp" src={image}
        sx={{ width: 'min(210px, 42dvh, 100%)', alignSelf: 'center', my: 2, objectFit: 'contain' }} />
      {tools && sticker.size <= 500 * 1024 && <>
        <Button variant="contained" startIcon={<AddRounded />} onClick={() => {
          tools.rememberSticker(new File([sticker], 'stiker-' + message.id + '.webp', { type: 'image/webp' }));
          onClose();
        }} sx={{ bgcolor: WA.green, color: WA.onGreen, borderRadius: 6 }}>Tambahkan ke stiker</Button>
        <Typography sx={{ textAlign: 'center', color: WA.meta, fontSize: 12.5, mt: 1.25 }}>Tersedia selama Inbox ini terbuka.</Typography>
      </>}
    </Dialog>;
  }
  return <Dialog fullScreen open onClose={onClose} slotProps={{ paper: {
    'aria-label': 'Lihat media', sx: { bgcolor: WA.panel, color: WA.text, borderRadius: 0, border: 0 },
  } }}>
    <Stack direction="row" sx={{ alignItems: 'center', gap: .75, py: 1, px: { xs: .75, sm: 2 } }}>
      <IconButton aria-label="Tutup media" onClick={onClose}><CloseIcon /></IconButton>
      <Typography noWrap sx={{ flex: 1, minWidth: 0 }}>{message.file_name || (image ? 'Gambar' : 'Dokumen')}</Typography>
      <IconButton aria-label="Perkecil" disabled={zoom <= 1} onClick={() => setZoom(zoom - .5)}><ZoomOutIcon /></IconButton>
      <IconButton aria-label="Perbesar" disabled={zoom >= 3} onClick={() => setZoom(zoom + .5)}><ZoomInIcon /></IconButton>
      <MediaDownloadButton url={url} message={message} cachedURL={image || pdf?.href} />
    </Stack>
    <Box sx={{ flex: 1, minHeight: 0, p: 1, bgcolor: WA.panelAlt, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {image ? <ZoomViewport zoom={zoom}>
        <Box component="img" alt="Gambar WhatsApp" src={image} onDoubleClick={() => setZoom(zoom === 1 ? 2 : 1)}
          sx={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain', cursor: zoom === 1 ? 'zoom-in' : undefined }} />
      </ZoomViewport> : failed ? <Typography role="status">Dokumen belum dapat dibuka</Typography>
        : pdf ? <PdfPreview file={pdf.blob} zoom={zoom} /> : <CircularProgress size={28} />}
    </Box>
  </Dialog>;
}
