// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, Stack, TextField, MenuItem } from '@mui/material';
import { chatFields } from '../services/aiSettings';
import AIKeyField from './AIKeyField';
import AIModelSelect from './AIModelSelect';
import type { AIConfig } from '../services/aiSettings';

interface Props {
  config: AIConfig;
  onChange: (values: Partial<AIConfig>) => void;
}

export default function AIProviderFields({ config, onChange }: Props) {
  const provider = config.ai_provider;
  const [keyField, modelField] = chatFields(provider);
  const apiKey = config[keyField];
  return <Stack spacing={2.5} sx={{ minWidth: 0 }}>
    <TextField select fullWidth label="Penyedia AI" value={provider}
      onChange={event => onChange({ai_provider: event.target.value as AIConfig['ai_provider']})}>
      <MenuItem value="openrouter">OpenRouter</MenuItem>
      <MenuItem value="deepseek">DeepSeek</MenuItem>
      <MenuItem value="codingportal">Premium Portal · AI Gateway</MenuItem>
      <MenuItem value="custom">Custom AI · OpenAI compatible</MenuItem>
    </TextField>
    <Box key={provider} className="workspace-enter">
      {provider === 'custom' ? <TextField fullWidth type="password" autoComplete="new-password"
        label="API key Custom AI" helperText="Server harus memiliki CUSTOM_AI_BASE_URL HTTPS."
        value={apiKey} onChange={event => onChange({custom_api_key: event.target.value})} /> :
        <AIKeyField provider={provider} value={apiKey} onChange={value => onChange({[keyField]: value})} />}
      <Box sx={{ mt: 1.75 }}>
        <AIModelSelect provider={provider} label="Model chat"
          apiKey={apiKey} enabled={!!apiKey.trim()} model={config[modelField]}
          onModel={value => onChange({[modelField]: value})} />
        {(provider === 'custom' || provider === 'codingportal') &&
          <TextField fullWidth size="small" label="ID model manual" value={config[modelField]} sx={{mt: 1.5}}
            helperText="Jika katalog tidak bisa dimuat, masukkan ID model dari penyedia."
            onChange={event => onChange({[modelField]: event.target.value})} />}
      </Box>
    </Box>
  </Stack>;
}
