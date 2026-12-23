// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useLayoutEffect, useRef, useState } from 'react';
import { Box, CircularProgress, IconButton, Tooltip } from '@mui/material';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import CloseIcon from '@mui/icons-material/Close';
import type { ChatMsg } from '../../types';
import { swalToast } from '../../services/swal';
import { prepareDownload, saveMedia } from './mediaDownload';
import { useInboxPalette } from './palette';

type Props = {
  files: ChatMsg[];
  agentId: number;
  token: string;
  onComplete: (failed: number[]) => void;
};

export default function DownloadSelection(props: Props) {
  const { files, agentId, token } = props;
  if (!files.length || !token) return null;
  // Discard an in-flight archive when a file is deselected or revoked. A
  // normal history refresh with the same IDs must not interrupt the user.
  return <DownloadAction key={[agentId, files[0].sender, ...files.map(m => m.id)].join(':')} {...props} />;
}

function DownloadAction({ files, agentId, token, onComplete }: Props) {
  const WA = useInboxPalette();
  const [completed, setCompleted] = useState<number | null>(null);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), []);

  const download = async () => {
    if (active.current) {
      active.current.abort();
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setCompleted(0);
    try {
      const { blob, name, failed } = await prepareDownload(files, agentId, token, controller.signal, setCompleted);
      controller.signal.throwIfAborted();
      saveMedia(blob, name);
      if (failed.length) {
        swalToast(`ZIP berisi ${files.length - failed.length} dari ${files.length} berkas. Sisanya masih dipilih untuk dicoba lagi.`, 'warning');
      }
      onComplete(failed);
    } catch (error) {
      if (!controller.signal.aborted) {
        swalToast(error instanceof Error && error.name === 'TimeoutError' ? 'Unduhan terlalu lama. Coba lagi.'
          : error instanceof Error ? error.message : 'Tidak dapat mengunduh media.', 'error');
      }
    } finally {
      active.current = null;
      setCompleted(null);
    }
  };
  const busy = completed !== null;
  const title = busy ? 'Batalkan unduhan' : files.length > 1 ? `Unduh ${files.length} berkas (ZIP)` : 'Unduh berkas';
  return <Box sx={{ display: 'flex', alignItems: 'center', gap: .5, color: WA.meta }}>
    {busy && <Box role="status" sx={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{completed}/{files.length}</Box>}
    <Tooltip title={title}>
      <IconButton onClick={download} aria-label={title} sx={{ color: WA.text }}>
        {busy ? <><CircularProgress size={26} sx={{ position: 'absolute', color: WA.green }}
          variant={completed ? 'determinate' : 'indeterminate'} value={100 * completed / files.length} />
          <CloseIcon fontSize="small" /></> : <FileDownloadOutlinedIcon />}
      </IconButton>
    </Tooltip>
  </Box>;
}
