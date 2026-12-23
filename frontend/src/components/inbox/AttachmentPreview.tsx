// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState, type ReactNode, type RefObject } from 'react';
import { Box, Button, CircularProgress, Dialog, IconButton, Stack, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import SendIcon from '@mui/icons-material/Send';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import MusicNoteIcon from '@mui/icons-material/MusicNote';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import PdfPreview from './PdfPreview';
import { usePreviewEscape } from './usePreviewEscape';
import ZoomViewport from './ZoomViewport';
import { useInboxPalette } from './palette';

export type ComposerAttachment = {
  id: number;
  file: File;
  previewURL: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  voiceNote?: boolean;
  audioSeconds?: number;
  viewOnce?: boolean;
  usesDraft: boolean;
};

const extension = (file: File) => file.name.includes('.') ? file.name.split('.').pop()!.toUpperCase().slice(0, 6) : 'FILE';

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

export function ViewOnceIcon({ active = false }: { active?: boolean }) {
  return <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
    <path d="M12 2a10 10 0 1 1-10 10" />
    <path d="M2 12A10 10 0 0 1 12 2" strokeDasharray={active ? undefined : '1.1 2.8'} />
    <path d="m10 10 2.5-2v8" />
  </svg>;
}

export function ViewOnceNotice({ text, outgoing = false }: { text: string; outgoing?: boolean }) {
  const WA = useInboxPalette();
  const label = ['Foto sekali lihat', 'Video sekali lihat', 'Pesan suara sekali dengar'].includes(text) ? text : 'Media sekali lihat';
  return <Stack direction="row" sx={{ alignItems: 'center', gap: 1 }}>
    <ViewOnceIcon />
    <Box>
      <Typography sx={{ fontSize: 14 }}>{label}</Typography>
      {!outgoing && <Typography sx={{ color: WA.meta, fontSize: 12 }}>Buka di WhatsApp di ponsel</Typography>}
    </Box>
  </Stack>;
}

function AttachmentIcon({ item }: { item: ComposerAttachment }) {
  if (item.kind === 'image' && item.previewURL) return <Box component="img" alt="" src={item.previewURL} sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />;
  if (item.kind === 'video') return <PlayArrowRoundedIcon />;
  if (item.kind === 'audio') return <MusicNoteIcon />;
  const ext = extension(item.file);
  return <Box component="span" sx={{ bgcolor: ext === 'PDF' ? '#d64c58' : /^XLS/.test(ext) ? '#188455' : '#397ac8',
    color: 'white', borderRadius: '4px', fontSize: ext.length > 4 ? 9 : 11, fontWeight: 600, px: .6, lineHeight: '20px' }}>{ext}</Box>;
}

function MediaStage({ item }: { item: ComposerAttachment }) {
  const WA = useInboxPalette();
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const { kind, file, previewURL } = item;
  const pdf = file.type === 'application/pdf' || extension(file) === 'PDF';
  return (
    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', mx: 1.5, my: .75 }}>
      {pdf ? <PdfPreview file={file} zoom={zoom} />
        : kind === 'image' && previewURL && !failed ?
          <ZoomViewport zoom={zoom}>
            <Box component="img" src={previewURL} alt={`Preview ${file.name}`} onError={() => setFailed(true)}
              sx={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain' }} />
          </ZoomViewport>
        : kind === 'video' && previewURL && !failed ?
          <Box component="video" src={previewURL} controls playsInline preload="metadata" onError={() => setFailed(true)}
            sx={{ maxWidth: '100%', maxHeight: '100%' }} />
        : kind === 'audio' && previewURL && !failed ?
          <Stack sx={{ width: 'min(410px, 100%)', gap: 2, alignItems: 'center' }}>
            <Typography noWrap sx={{ maxWidth: '100%', color: WA.text }}>{item.voiceNote ? 'Pesan suara' : file.name}</Typography>
            <audio src={previewURL} controls preload="metadata" onError={() => setFailed(true)} style={{ width: '100%' }} />
          </Stack>
        : <Stack sx={{ gap: .8, alignItems: 'center', maxWidth: '90%' }}>
            <Box sx={{ width: 64, height: 76, borderRadius: '8px', bgcolor: WA.panel, display: 'grid', placeItems: 'center' }}>
              {failed ? <Typography sx={{ fontSize: 12 }}>{extension(file)}</Typography> : <AttachmentIcon item={item} />}
            </Box>
            <Typography noWrap sx={{ maxWidth: '100%', color: WA.text, fontWeight: 500 }}>{file.name}</Typography>
            <Typography sx={{ color: WA.meta, fontSize: 13 }}>Pratinjau tidak tersedia</Typography>
          </Stack>}
      {(pdf || (kind === 'image' && !failed)) &&
        <Stack sx={{ position: 'absolute', right: 0, bottom: 0, borderRadius: '24px', bgcolor: WA.panel, boxShadow: '0 1px 5px #0002' }}>
          <IconButton aria-label="Perbesar" disabled={zoom >= 3} onClick={() => setZoom(zoom + .5)}><ZoomInIcon fontSize="small" /></IconButton>
          <IconButton aria-label="Perkecil" disabled={zoom === 1} onClick={() => setZoom(zoom - .5)}><ZoomOutIcon fontSize="small" /></IconButton>
        </Stack>}
    </Box>
  );
}

type PreviewProps = {
  container: RefObject<HTMLDivElement | null>;
  item: ComposerAttachment;
  items: ComposerAttachment[];
  destination: string;
  caption: ReactNode;
  unavailable: string;
  busy: boolean;
  onRetry: () => void;
  onClose: () => void;
  onRemove: () => void;
  onSelect: (item: ComposerAttachment) => void;
  onAdd: () => void;
  onSend: () => void;
};

export default function AttachmentPreview({ container, item, items, destination, caption, unavailable, busy,
  onRetry, onClose, onRemove, onSelect, onAdd, onSend }: PreviewProps) {
  const WA = useInboxPalette();
  usePreviewEscape(onClose, busy);
  const multiple = items.length > 1;
  return (
    <Dialog open container={() => container.current!} hideBackdrop disableScrollLock transitionDuration={0}
      onClose={() => { if (!busy) onClose(); }}
      sx={{ position: 'absolute', inset: 0, '& .MuiIconButton-root': { borderRadius: '50%' } }}
      slotProps={{ paper: { 'aria-label': 'Pratinjau lampiran', sx: {
        m: 0, width: '100%', height: '100%', maxHeight: 'none', maxWidth: 'none', overflow: 'hidden',
        bgcolor: WA.panelAlt, backgroundImage: 'none', border: 0, borderRadius: 0, boxShadow: 'none', color: WA.text,
      } } }}>
      <Stack direction="row" sx={{ gap: 1, px: { xs: 1, sm: 2 }, py: 1, alignItems: 'center', flexShrink: 0 }}>
        <IconButton aria-label="Batalkan lampiran" title="Tutup" onClick={onClose} disabled={busy} sx={{ color: WA.text }}><CloseIcon /></IconButton>
        <Box sx={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
          <Typography title={item.file.name} noWrap sx={{ fontSize: 14.5, fontWeight: 500 }}>{item.file.name}</Typography>
          <Typography noWrap sx={{ fontSize: 12.5, color: WA.meta }}>{fileSize(item.file.size)} · {extension(item.file)}{multiple && ` · ${items.indexOf(item) + 1}/${items.length}`}</Typography>
        </Box>
        <Box sx={{ width: 40 }}>{multiple &&
          <IconButton aria-label="Hapus lampiran ini" disabled={busy} onClick={onRemove}><DeleteOutlineIcon /></IconButton>}
        </Box>
      </Stack>
      <MediaStage key={item.id} item={item} />
      <Box sx={{ mx: 'auto', width: 'min(660px, 94%)', my: { xs: .75, sm: 1.5 }, flexShrink: 0 }}>
        {unavailable && <Stack role="status" direction="row" sx={{ gap: .75, mb: 1, alignItems: 'center', justifyContent: 'center', color: WA.text }}>
          <Typography sx={{ fontSize: 13 }}>{unavailable}</Typography>
          <Button onClick={onRetry} sx={{ color: WA.greenDark, whiteSpace: 'nowrap', fontSize: 13 }}>Cek lagi</Button>
        </Stack>}
        {item.viewOnce && <Typography role="status" align="center" sx={{ mb: .75, color: WA.greenDark, fontSize: 13 }}>
          {item.kind === 'video' ? 'Video' : 'Foto'} ini hanya bisa dilihat sekali
        </Typography>}
        {item.kind === 'audio' ? <Typography sx={{ color: WA.meta, fontSize: 13, textAlign: 'center' }}>Audio dikirim tanpa keterangan</Typography> : caption}
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr auto', sm: 'minmax(0,1fr) minmax(0,2fr) minmax(0,1fr)' },
        columnGap: 1, rowGap: .5, alignItems: 'center', flexShrink: 0, borderTop: `1px solid ${WA.border}`,
        px: { xs: 1.5, sm: 2.5 }, pt: { xs: 1, sm: 1.5 }, pb: 'max(12px, env(safe-area-inset-bottom))' }}>
        <Typography title={destination} noWrap sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' }, fontSize: 13, color: WA.text,
          justifySelf: 'start', maxWidth: '100%', bgcolor: WA.panel, borderRadius: '20px', px: 1.5, py: .6 }}>{destination}</Typography>
        <Stack direction="row" sx={{ gap: .75, overflowX: 'auto', px: .5, py: .5, scrollbarWidth: 'thin', alignItems: 'center' }}>
          {items.map((entry, index) => (
            <Box component="button" type="button" key={entry.id} title={entry.file.name}
              aria-label={`Lampiran ${index+1}, ${entry.file.name}`} aria-pressed={entry === item}
              onClick={() => onSelect(entry)} disabled={busy} sx={{ display: 'grid', placeItems: 'center',
                ml: index === 0 ? 'auto' : 0, position: 'relative', flexShrink: 0, width: 52, height: 52, p: 0, overflow: 'hidden',
                borderRadius: '10px', cursor: 'pointer', color: WA.text, bgcolor: WA.panel,
                border: `2px solid ${entry === item ? WA.green : WA.border}` }}>
              <AttachmentIcon item={entry} />
              {entry.viewOnce && <Box aria-label="Sekali lihat aktif" sx={{ position: 'absolute', right: 1, bottom: 1,
                display: 'grid', placeItems: 'center', bgcolor: WA.panel, color: WA.greenDark, borderRadius: '50%', '& svg': { width: 18, height: 18 } }}>
                <ViewOnceIcon active />
              </Box>}
            </Box>
          ))}
          <IconButton aria-label="Tambah lampiran" title="Tambah lampiran" onClick={onAdd} disabled={busy}
            sx={{ width: 50, height: 50, mr: 'auto', color: WA.text, borderRadius: '10px !important', border: `1px solid ${WA.meta}` }}><AddRoundedIcon /></IconButton>
        </Stack>
        <Box sx={{ position: 'relative', justifySelf: 'end' }}>
          <IconButton aria-label="Kirim" title={multiple ? `Kirim ${items.length} lampiran` : 'Kirim'} disabled={busy || !!unavailable}
            onClick={onSend} sx={{ bgcolor: WA.green, color: WA.onGreen, width: 54, height: 54,
              '&:hover': { bgcolor: WA.greenDark }, '&.Mui-disabled': { bgcolor: WA.border, color: WA.meta } }}>
            {busy ? <CircularProgress size={22} color="inherit" /> : <SendIcon />}
          </IconButton>
          {multiple && <Box sx={{ position: 'absolute', right: -3, top: -4, bgcolor: WA.text, color: WA.panel, borderRadius: '18px',
            px: .7, py: .1, fontSize: 12, fontWeight: 700, pointerEvents: 'none' }}>{items.length}</Box>}
        </Box>
      </Box>
    </Dialog>
  );
}
