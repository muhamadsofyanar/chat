// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useRef, useState } from 'react';
import { Button, CircularProgress } from '@mui/material';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import type { ChatMsg } from '../../types';
import { swalToast } from '../../services/swal';

const extensions: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a', 'audio/wav': 'wav', 'audio/webm': 'webm',
};

export default function MediaDownloadButton({ url, message, cachedURL }: { url: string; message: ChatMsg; cachedURL?: string }) {
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const label = message.media_type === 'image' ? 'gambar' : message.media_type === 'sticker' ? 'stiker' : message.media_type;

  const download = async () => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    let createdURL = '';
    try {
      let href = cachedURL;
      let mime = message.mimetype;
      if (!href) {
        const response = await fetch(`${url}&download=1`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]) });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({})) as { error?: string };
          throw new Error(payload.error || 'Media belum bisa diunduh. Silakan coba lagi.');
        }
        const blob = await response.blob();
        mime = blob.type || mime;
        createdURL = URL.createObjectURL(blob);
        href = createdURL;
      }
      if (controller.signal.aborted) return;
      const originalName = message.file_name?.replace(/\\/g, '/').split('/').pop();
      const extension = extensions[(mime || '').split(';')[0]] || (message.media_type === 'video' ? 'mp4' : message.media_type === 'audio' ? 'ogg' : 'jpg');
      const link = document.createElement('a');
      link.href = href;
      link.download = originalName || `WhatsApp-${label}-${message.id}.${extension}`;
      document.body.append(link);
      link.click();
      link.remove();
    } catch (error) {
      if (!controller.signal.aborted) void swalToast(error instanceof Error && error.name === 'TimeoutError'
        ? 'Pengunduhan terlalu lama. Silakan coba lagi.'
        : error instanceof Error ? error.message : 'Media belum bisa diunduh.', 'error');
    } finally {
      if (createdURL) window.setTimeout(() => URL.revokeObjectURL(createdURL), 30_000);
      if (!controller.signal.aborted) setBusy(false);
      active.current = null;
    }
  };

  return <Button size="small" disabled={busy} onClick={event => { event.stopPropagation(); void download(); }}
    aria-label={`Unduh ${label}`} startIcon={busy ? <CircularProgress size={14} /> : <FileDownloadOutlinedIcon sx={{ fontSize: 17 }} />}
    sx={{ alignSelf: 'flex-start', minHeight: 32, fontSize: 12, px: 1 }}>
    {busy ? 'Mengunduh…' : `Unduh ${label}`}
  </Button>;
}
