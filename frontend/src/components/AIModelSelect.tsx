// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, FormControl, FormHelperText, InputLabel, MenuItem, Select, Stack, Typography } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import api from '../services/api';

type ModelOption = { id: string; name: string };
import { aiModelName } from './aiModelNames';

// Keys stay in the request body, never in a URL, query cache, or browser storage.
// Loading a catalog never changes the selected model or saved configuration.
export default function AIModelSelect({ label, model, onModel, provider = 'openrouter', apiKey = '', kind = 'chat', enabled = true, helperText }: {
  label: string; model: string; onModel: (value: string) => void;
  provider?: 'openrouter' | 'deepseek' | 'codingportal' | 'custom'; apiKey?: string; kind?: 'chat' | 'vision' | 'embedding';
  enabled?: boolean; helperText?: string;
}) {
  const scope = useMemo(() => ({ provider, apiKey, kind, enabled }), [provider, apiKey, kind, enabled]);
  const [catalog, setCatalog] = useState<{ scope: typeof scope; models: ModelOption[]; loading: boolean; error: string } | null>(null);
  const current = catalog?.scope === scope ? catalog : null;
  const models = current?.models || [];
  const loading = current?.loading || false;
  const error = current?.error || '';
  const request = useRef<AbortController | null>(null);
  const labelId = `ai-model-${provider}-${kind}`;
  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setCatalog(previous => ({ scope, models: previous?.scope === scope ? previous.models : [], loading: true, error: '' }));
    try {
      const { data } = kind === 'chat'
        ? await api.post<{ data: ModelOption[] }>('/settings/chat-models', { provider, api_key: apiKey.includes('*') ? '' : apiKey.trim() }, { signal: controller.signal })
        : await api.get<{ data: ModelOption[] }>(`/settings/${kind}-models`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!Array.isArray(data.data) || !data.data.length) throw new Error('Katalog kosong');
      setCatalog({ scope, models: data.data, loading: false, error: '' });
    } catch (err) {
      if (!controller.signal.aborted) setCatalog(previous => ({ scope, models: previous?.scope === scope ? previous.models : [], loading: false, error: (err as { response?: { data?: { error?: string } } }).response?.data?.error || 'Daftar model belum tersedia. Coba muat ulang.' }));
    }
  }, [provider, apiKey, kind, scope]);

  useEffect(() => {
    // New keys are checked explicitly, never on every keystroke.
    const timer = enabled && (kind !== 'chat' || apiKey.includes('*')) ? setTimeout(() => { void load(); }, 0) : undefined;
    return () => { clearTimeout(timer); request.current?.abort(); };
  }, [load, enabled, apiKey, kind]);

  const optionName = (item: ModelOption) => provider === 'deepseek' ? aiModelName(item.id) : item.name || item.id;
  return <Stack spacing={1.25}>
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ alignItems: { sm: 'flex-start' } }}>
      <FormControl fullWidth sx={{ minWidth: 0 }}>
        <InputLabel id={labelId} shrink>{label}</InputLabel>
        <Select labelId={labelId} label={label} value={model} displayEmpty disabled={!enabled || loading}
          onChange={event => onModel(event.target.value)}
          renderValue={value => <Box component="span" sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{value ? optionName(models.find(item => item.id === value) || { id: value, name: value }) : loading ? 'Memuat model…' : 'Pilih model'}</Box>}
          MenuProps={{ slotProps: { paper: { sx: { maxHeight: 360, maxWidth: 'calc(100vw - 32px)' } } } }}>
          <MenuItem value="" disabled>Pilih model</MenuItem>
          {model && !models.some(item => item.id === model) && <MenuItem value={model} sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{aiModelName(model)} (pilihan saat ini)</MenuItem>}
          {models.map(item => <MenuItem key={item.id} value={item.id} sx={{ py: 1.25, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
            <Box sx={{ minWidth: 0 }}><Typography variant="body2" sx={{ fontWeight: 600 }}>{optionName(item)}</Typography>
              {optionName(item) !== item.id && <Typography variant="caption">{item.id}</Typography>}
            </Box>
          </MenuItem>)}
        </Select>
        <FormHelperText>{loading ? 'Mengambil katalog resmi…' : models.length ? `${models.length} model tersedia dari ${provider === 'custom' ? 'Custom AI' : provider === 'codingportal' ? 'Coding Portal' : provider === 'deepseek' ? 'DeepSeek' : 'OpenRouter'}.` : 'Muat katalog untuk melihat pilihan model.'}</FormHelperText>
      </FormControl>
      <Button variant="outlined" startIcon={<RefreshIcon />} disabled={!enabled || loading || (kind === 'chat' && !apiKey.trim())} onClick={() => { void load(); }} sx={{ flexShrink: 0, minHeight: 48 }}>
        {loading ? 'Memuat…' : 'Muat model'}
      </Button>
    </Stack>
    {error && <Alert severity="warning">{error} Pilihan model Anda tetap dipertahankan.</Alert>}
    {helperText && <Typography variant="body2" color="text.secondary">{helperText}</Typography>}
  </Stack>;
}
