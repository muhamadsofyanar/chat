// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, ButtonBase, CircularProgress, Stack, Tooltip, Typography } from '@mui/material';
import AddPhotoAlternateOutlined from '@mui/icons-material/AddPhotoAlternateOutlined';
import SendRounded from '@mui/icons-material/SendRounded';
import { createSticker, presetSticker, stickerPack } from './sticker';
import { useInboxPalette } from './palette';

function Thumbnail({ file, size }: { file: File; size: number }) {
  const element = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const src = URL.createObjectURL(file);
    if (element.current) element.current.src = src;
    return () => URL.revokeObjectURL(src);
  }, [file]);
  return <img ref={element} alt="Pratinjau stiker" width={size} height={size} style={{ objectFit: 'contain', maxWidth: '100%' }} />;
}

export default function StickerPicker({ onSend, unavailable, recent }: {
  onSend: (file: File, custom: boolean) => Promise<void>;
  unavailable: string;
  recent: File[];
}) {
  const WA = useInboxPalette();
  const [preview, setPreview] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const current = useRef<symbol | null>(null);
  useEffect(() => () => { current.current = null; }, []);

  async function run(action: 'upload' | 'preset' | 'custom', source: File | string) {
    if (current.current || unavailable) return;
    const id = current.current = Symbol();
    setBusy(true);
    setError('');
    try {
      const file = typeof source === 'string' ? await presetSticker(source)
        : action === 'upload' ? await createSticker(source) : source;
      // Closing the picker or switching chats while encoding must cancel the send.
      if (current.current !== id) return;
      if (action === 'upload') setPreview(file);
      else await onSend(file, action === 'custom');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stiker belum bisa dikirim.');
    } finally {
      current.current = null;
      setBusy(false);
    }
  }

  const disabled = busy || !!unavailable;
  const grid = { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: .5 };
  const tile = { borderRadius: '14px', p: .5, color: WA.text, aspectRatio: '1 / 1', minWidth: 0,
    '&:hover, &:focus-visible': { bgcolor: WA.listActive }, '&:hover img': { transform: 'scale(1.06)' },
    '@media (prefers-reduced-motion: no-preference)': { '& img': { transition: 'transform .15s' } } };
  return <Box sx={{ p: .75, position: 'relative' }} aria-busy={busy}>
    {(unavailable || error) && <Alert severity="warning" sx={{ fontSize: 12.5, mb: 1, py: 0 }}>{unavailable || error}</Alert>}
    {preview ? <Stack sx={{ alignItems: 'center', gap: 1.5, py: 1 }}>
      <Thumbnail file={preview} size={174} />
      <Stack direction="row" spacing={1}>
        <Button disabled={busy} onClick={() => { setPreview(undefined); setError(''); }} sx={{ color: WA.meta }}>Batal</Button>
        <Button variant="contained" disabled={disabled} onClick={() => void run('custom', preview)}
          endIcon={<SendRounded />} sx={{ bgcolor: WA.green, color: WA.onGreen, borderRadius: 6 }}>Kirim stiker</Button>
      </Stack>
    </Stack> : <>
      <input hidden ref={input} aria-label="Pilih gambar stiker" type="file" accept="image/png,image/jpeg,image/webp"
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void run('upload', file);
        }} />
      <Button startIcon={<AddPhotoAlternateOutlined />} onClick={() => input.current?.click()} fullWidth disabled={disabled}
        sx={{ py: 1, mb: 1.25, borderRadius: 6, bgcolor: WA.chipActive, color: WA.greenDark, textTransform: 'none' }}>Buat stiker</Button>
      {!!recent.length && <>
        <Typography sx={{ fontWeight: 500, fontSize: 13, px: .75, color: WA.meta }}>Stiker saya</Typography>
        <Box sx={{ ...grid, mb: 1 }}>
          {recent.map((file, i) => <ButtonBase key={i} disabled={disabled} aria-label={'Kirim stiker terbaru ' + (i + 1)}
            onClick={() => void run('custom', file)} sx={tile}><Thumbnail file={file} size={68} /></ButtonBase>)}
        </Box>
      </>}
      <Typography sx={{ fontWeight: 500, fontSize: 13, px: .75, color: WA.meta }}>Balasan cepat</Typography>
      <Box sx={grid}>
        {stickerPack.map(({ label, src }) => <Tooltip title={'Kirim ' + label} key={label}>
          <ButtonBase disabled={disabled} onClick={() => void run('preset', src)} aria-label={'Kirim stiker ' + label} sx={tile}>
            <img width="100%" alt={label} src={src} />
          </ButtonBase>
        </Tooltip>)}
      </Box>
    </>}
    {busy && <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', bgcolor: WA.panel + '99', borderRadius: 4 }}>
      <CircularProgress size={24} aria-label="Menyiapkan stiker" sx={{ color: WA.greenDark }} />
    </Box>}
  </Box>;
}
