// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useRef, useState } from 'react';
import { Box, IconButton, CircularProgress, ListItemIcon, ListItemText, MenuItem } from '@mui/material';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import type { ChatMsg } from '../../types';
import { useInboxPalette } from './palette';
import { swalToast } from '../../services/swal';
import { fetchMedia, fileName, mediaLabel, saveMedia } from './mediaDownload';

export default function MediaDownloadButton({ url, message, cachedURL, closeMenu, onPreview, children }: {
  url: string;
  message: ChatMsg;
  cachedURL?: string;
  closeMenu?: () => void;
  onPreview?: () => void;
  children?: React.ReactNode;
}) {
  const WA = useInboxPalette();
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const previewTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => {
    window.clearTimeout(previewTimer.current);
    active.current?.abort();
  }, []);
  const label = mediaLabel(message);

  const download = async () => {
    window.clearTimeout(previewTimer.current);
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    try {
      const source = cachedURL?.startsWith('blob:') ? cachedURL : await fetchMedia(url, controller.signal);
      controller.signal.throwIfAborted();
      saveMedia(source, fileName(message, typeof source === 'string' ? message.mimetype : source.type));
      closeMenu?.();
    } catch (error) {
      if (!controller.signal.aborted) void swalToast(error instanceof Error && error.name === 'TimeoutError'
        ? 'Pengunduhan terlalu lama. Silakan coba lagi.'
        : error instanceof Error ? error.message : 'Media belum bisa diunduh.', 'error');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      active.current = null;
    }
  };

  if (closeMenu) return <MenuItem data-media-download aria-busy={busy} disabled={busy} onClick={() => void download()}>
    <ListItemIcon>{busy ? <CircularProgress size={16} /> : <FileDownloadOutlinedIcon fontSize="small" />}</ListItemIcon>
    <ListItemText>{busy ? 'Mengunduh…' : 'Unduh audio'}</ListItemText>
  </MenuItem>;

  const icon = <IconButton data-media-download size="small" aria-busy={busy} disabled={busy} onClick={event => {
    event.stopPropagation();
    if (event.detail <= 1) void download();
  }}
    aria-label={`Unduh ${label}`} title={busy ? 'Mengunduh…' : `Unduh ${label}`}
    sx={{ flexShrink: 0, minWidth: '34px !important', minHeight: '34px !important', width: 34, height: 34,
      color: WA.text, bgcolor: WA.panel, opacity: .9, borderRadius: '50% !important',
      boxShadow: '0 1px 4px #0002', '&:hover': { opacity: 1, bgcolor: WA.listHover } }}>
    {busy ? <CircularProgress size={16} /> : <FileDownloadOutlinedIcon fontSize="small" />}
  </IconButton>;
  if (!children) return icon;

  const title = onPreview ? 'Klik untuk melihat, klik dua kali untuk mengunduh' : 'Unduh dokumen';
  return <>
    <Box component="button" data-document-download type="button" disabled={busy} aria-busy={busy} title={title}
      aria-label={`${onPreview ? 'Buka' : 'Unduh'} ${message.file_name || 'Dokumen'}`}
      onClick={event => {
        event.stopPropagation();
        if (!onPreview) {
          if (event.detail <= 1) void download();
        } else if (!event.detail) {
          onPreview();
        } else if (event.detail === 1) {
          // Let a PDF double-click download before the viewer covers the card.
          window.clearTimeout(previewTimer.current);
          previewTimer.current = window.setTimeout(onPreview, 300);
        } else if (event.detail === 2) {
          void download();
        }
      }}>
      {children}
      {!onPreview && (busy
        ? <CircularProgress size={18} aria-label="Mengunduh dokumen" sx={{ color: WA.meta }} />
        : <FileDownloadOutlinedIcon fontSize="small" sx={{ color: WA.meta }} />)}
    </Box>
    {onPreview && icon}
  </>;
}
