// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, Stack, ToggleButton, ToggleButtonGroup } from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckRounded';
import AIKeyField from './AIKeyField';
import AIModelSelect from './AIModelSelect';
import type { AIConfig } from '../services/aiSettings';

interface Props {
  config: AIConfig;
  onChange: (values: Partial<AIConfig>) => void;
}

export default function AIProviderFields({ config, onChange }: Props) {
  const provider = config.ai_provider;
  const deepSeek = provider === 'deepseek';
  const apiKey = deepSeek ? config.deepseek_api_key : config.api_key;
  return <Stack spacing={2.5} sx={{ minWidth: 0 }}>
    <ToggleButtonGroup aria-label="Penyedia AI" fullWidth exclusive value={provider}
      onChange={(_, next) => { if (next) onChange({ ai_provider: next }); }}
      sx={{
        '& .MuiToggleButton-root': {
          minHeight: 44, flex: 1, px: .75, gap: .5, fontSize: { xs: 13, sm: 14 },
          borderColor: theme => theme.palette.mode === 'dark' ? '#8e918f' : '#747775',
          '&.Mui-selected, &.Mui-selected:hover': { bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)' },
        },
        '& .MuiToggleButton-root:first-of-type': { borderRadius: '24px 0 0 24px' },
        '& .MuiToggleButton-root:last-of-type': { borderRadius: '0 24px 24px 0' },
      }}>
      <ToggleButton value="openrouter">{!deepSeek && <CheckIcon sx={{ fontSize: 18 }} />}OpenRouter</ToggleButton>
      <ToggleButton value="deepseek">{deepSeek && <CheckIcon sx={{ fontSize: 18 }} />}DeepSeek</ToggleButton>
    </ToggleButtonGroup>
    <Box key={provider} className="workspace-enter">
      <AIKeyField provider={provider} value={apiKey}
        onChange={value => onChange(deepSeek ? { deepseek_api_key: value } : { api_key: value })} />
      <Box sx={{ mt: 1.75 }}>
        <AIModelSelect provider={provider} label="Model chat"
          apiKey={apiKey} enabled={!!apiKey.trim()} model={deepSeek ? config.deepseek_model : config.api_model}
          onModel={value => onChange(deepSeek ? { deepseek_model: value } : { api_model: value })} />
      </Box>
    </Box>
  </Stack>;
}
