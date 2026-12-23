// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import StarIcon from '@mui/icons-material/Star';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import ShortcutIcon from '@mui/icons-material/Shortcut';
import ForwardOutlinedIcon from '@mui/icons-material/ForwardOutlined';
import { swalToast } from '../../services/swal';
import { useInboxPalette } from './palette';
import DownloadSelection from './DownloadSelection';
import type { ChatMsg } from '../../types';
import type { SelectedMessage } from './messageTools';

export default function MessageSelectionBar({ selected, stars, onMark, onClose, onForward, onRelay, saving,
  agentId, token, files, onDownload }: {
  agentId: number;
  token: string;
  files: ChatMsg[];
  onDownload: (failed: number[]) => void;
  saving: boolean;
  selected: ReadonlyMap<string, SelectedMessage>;
  stars: ReadonlySet<string>;
  onMark: (ids: string[], mark: boolean) => void;
  onClose: () => void;
  onForward: () => void;
  onRelay?: () => void;
}) {
  const WA = useInboxPalette();
  const keys = [...selected.keys()];
  const remove = keys.length > 0 && keys.every(key => stars.has(key));
  const label = remove ? 'Hapus bintang' : 'Beri bintang';
  const parts = [...selected.values()].map(item => item.text);
  const canCopy = parts.length > 0 && parts.every(text => !!text);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(parts.join('\n'));
      onClose();
      swalToast('Teks disalin');
    } catch {
      swalToast('Tidak dapat menyalin teks. Periksa izin browser.', 'error');
    }
  };
  return <Stack direction="row" role="group" aria-label="Tindakan pesan"
    sx={{ alignItems: 'center', flexShrink: 0, pl: { xs: '4px', sm: '10px' }, pr: { xs: .5, sm: 2 }, py: 1, gap: { xs: 0, sm: 1 },
      bgcolor: WA.panelHeader, color: WA.text, borderTop: '1px solid ' + WA.border,
      '& .MuiIconButton-root': { width: 44, height: 44 }, '& .MuiIconButton-root:not(:disabled)': { color: WA.text } }}>
    <IconButton aria-label="Batalkan pilihan" onClick={onClose}><CloseIcon /></IconButton>
    <Typography noWrap aria-live="polite" sx={{ flex: 1, minWidth: 0, pl: .5, fontSize: { xs: 13, sm: 14 } }}>
      {keys.length ? keys.length + ' dipilih' : 'Pilih pesan'}
    </Typography>
    <Tooltip title={label}>
      <Box component="span"><IconButton aria-label={label} disabled={!keys.length || saving} onClick={() => onMark(keys, !remove)}>
        {remove ? <StarIcon sx={{ color: WA.greenDark }} /> : <StarBorderIcon />}
      </IconButton></Box>
    </Tooltip>
    {canCopy && <Tooltip title="Salin teks">
      <Box component="span"><IconButton aria-label="Salin teks" onClick={copy}><ContentCopyIcon fontSize="small" /></IconButton></Box>
    </Tooltip>}
    {onRelay && <Tooltip title="Teruskan pesan"><IconButton aria-label="Teruskan pesan" onClick={onRelay}><ShortcutIcon /></IconButton></Tooltip>}
    {!files.length && <Tooltip title="Teruskan teks">
      <Box component="span"><IconButton aria-label="Teruskan teks" onClick={onForward} disabled={!canCopy}><ForwardOutlinedIcon /></IconButton></Box>
    </Tooltip>}
    <DownloadSelection files={files} agentId={agentId} token={token} onComplete={onDownload} />
  </Stack>;
}
