// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useRef } from 'react';
import { Box } from '@mui/material';

export default function AudioAttachmentPreview({ file }: { file: File }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const audio = audioRef.current;
    if (audio) audio.src = url;
    return () => {
      if (audio) audio.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return <Box component="audio" ref={audioRef} controls preload="metadata" sx={{ display: 'block', width: '100%', maxWidth: 420, mt: 1 }} />;
}
