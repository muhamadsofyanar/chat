// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Box, ButtonBase, Collapse, Stack, Typography, useMediaQuery } from '@mui/material';
import ExpandIcon from '@mui/icons-material/ExpandMoreRounded';
import ImageIcon from '@mui/icons-material/ImageOutlined';
import { usesDeepSeekVision } from './aiModelNames';
import AIKeyField from './AIKeyField';
import AIModelSelect from './AIModelSelect';
import type { AIConfig } from '../services/aiSettings';

interface Props {
  draft: AIConfig;
  saved: AIConfig;
  onModel: (model: string) => void;
  onKey: (key: string) => void;
}

export default function AIVisionSettings({ draft, saved, onModel, onKey }: Props) {
  const [expanded, setExpanded] = useState(false);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const automatic = usesDeepSeekVision(draft.ai_provider, draft.deepseek_model);
  const visionReady = !!saved.api_key && draft.api_key.trim() === saved.api_key;
  const show = !automatic && expanded;
  const summary = automatic ? 'Mengikuti DeepSeek Flash' : draft.vision_model && draft.api_key.trim()
    ? draft.vision_model : 'Opsional';
  const label = <>
    <ImageIcon sx={{ color: 'text.secondary' }} />
    <Box component="span" sx={{ minWidth: 0, flex: 1 }}>
      <Typography component="span" sx={{ display: 'block', fontSize: 16, fontWeight: 500 }}>Pembaca gambar</Typography>
      <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere', mt: .75 }}>
        {summary}
      </Typography>
    </Box>
  </>;
  const row = { display: 'flex', gap: 1.25, alignItems: 'flex-start', py: 1, width: '100%' };
  if (automatic) return <Box className="workspace-enter" sx={row}>{label}</Box>;

  return <Box>
    <ButtonBase onClick={() => setExpanded(value => !value)} aria-expanded={show} aria-controls="vision-fields"
      aria-label="Pembaca gambar" sx={{ ...row, textAlign: 'left', borderRadius: '12px', '&:hover': { bgcolor: 'action.hover' } }}>
      {label}
      <ExpandIcon sx={{ mx: 1, transform: show ? 'rotate(180deg)' : 'none', transition: reduced ? 'none' : 'transform 180ms' }} />
    </ButtonBase>
    <Collapse in={show} timeout={reduced ? 0 : 200} unmountOnExit>
      <Stack id="vision-fields" spacing={1.75} sx={{ pt: 2, pb: .5, px: .5 }}>
        {draft.ai_provider !== 'openrouter' && <AIKeyField provider="openrouter" value={draft.api_key} onChange={onKey} />}
        {visionReady ?
          <AIModelSelect label="Model gambar" kind="vision" apiKey={saved.api_key}
            model={draft.vision_model} onModel={onModel} /> :
          <Typography variant="body2" color="text.secondary">Simpan API key OpenRouter untuk memilih model gambar.</Typography>}
      </Stack>
    </Collapse>
  </Box>;
}
