// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { alpha, Box, Typography } from '@mui/material';
import type { ChatMsg } from '../../types';
import { useInboxPalette } from './palette';
import MediaDownloadButton from './MediaDownloadButton';
import MediaViewer from './MediaViewer';

const sizeFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

function documentSize(bytes?: number) {
  if (!bytes || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${sizeFormat.format(bytes / 1024)} kB`;
  return `${sizeFormat.format(bytes / 1024 ** 2)} MB`;
}

export default function DocumentCard({ message, url, date }: { message: ChatMsg; url?: string; date?: string }) {
  const WA = useInboxPalette();
  const [viewing, setViewing] = useState(false);
  const name = message.file_name || 'Dokumen';
  const pdf = message.mimetype?.split(';')[0] === 'application/pdf' || /\.pdf$/i.test(name);
  const ext = pdf ? 'PDF' : /\.([a-z0-9]{1,10})$/i.exec(name)?.[1].toUpperCase() || 'FILE';
  const preview = pdf && !message.media_recoverable;
  const detail = [ext, documentSize(message.media_size), !url ? 'File belum tersedia' : message.media_recoverable ? 'Ambil dari WhatsApp' : date].filter(Boolean).join(' · ');
  const content = (
    <>
      <Box aria-hidden="true" component="span" sx={{
        width: 25, height: 30, flexShrink: 0, bgcolor: pdf ? '#d34e55' : '#797d80',
        color: '#fff', position: 'relative', borderRadius: '3px', overflow: 'hidden',
        clipPath: 'polygon(0 0, 64% 0, 100% 30%, 100% 100%, 0 100%)',
        display: 'grid', alignItems: 'end', pb: '3px', textAlign: 'center',
        fontSize: 8, fontWeight: 700, lineHeight: 1.2,
        '&::before': { content: '""', position: 'absolute', top: 0, right: 0, width: 9, height: 9, bgcolor: '#fff7', borderBottomLeftRadius: '2px' },
      }}>
        {ext.slice(0, 3)}
      </Box>
      <Box component="span" sx={{ minWidth: 0, flex: 1 }}>
        <Typography component="span" title={name} sx={{ color: WA.text, fontSize: 14, lineHeight: 1.4, overflowWrap: 'anywhere',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{name}</Typography>
        <Typography component="span" sx={{ display: 'block', color: WA.meta, fontSize: 11.5, lineHeight: 1.4, mt: .25 }}>{detail}</Typography>
      </Box>
    </>
  );
  const sx = {
    display: 'flex', alignItems: 'center', gap: date ? 1 : 1.4, flex: 1, minWidth: 0, minHeight: 66, p: date ? 1 : 1.5, pl: date ? 1 : 2,
    textDecoration: 'none', border: 0, bgcolor: 'transparent', textAlign: 'left', font: 'inherit',
    cursor: url ? 'pointer' : 'default', '&:focus-visible': { outline: `2px solid ${WA.green}`, outlineOffset: -2 },
  };
  return (
    <Box data-document-card sx={{ width: '100%', minWidth: 0, borderRadius: '7px', display: 'flex', alignItems: 'center',
      bgcolor: theme => date ? 'transparent' : alpha('#000', theme.palette.mode === 'dark' ? .16 : .05),
      '& [data-document-download]': sx,
      '&:hover': url ? { bgcolor: alpha(WA.meta, .15) } : undefined, '& [data-media-download]': { mr: 1 } }}>
      {!url ? <Box sx={sx}>{content}</Box> : (
        <MediaDownloadButton message={message} url={url} onPreview={preview ? () => setViewing(true) : undefined}>
          {content}
        </MediaDownloadButton>
      )}
      {viewing && url && <MediaViewer key={url} message={message} url={url} onClose={() => setViewing(false)} />}
    </Box>
  );
}
