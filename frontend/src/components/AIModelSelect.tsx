// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, FormControl, FormHelperText, IconButton, InputLabel, MenuItem, Select, Stack, Tooltip, Typography } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import api from '../services/api';
import { aiModelName } from './aiModelNames';

type ModelOption = { id: string; name: string };

// Keys stay in the request body, never in a URL, query cache, or browser storage.
// Loading a catalog never changes the selected model or saved configuration.
export default function AIModelSelect({ label, model, onModel, provider = 'openrouter', apiKey = '', kind = 'chat', enabled = true }: {
  label: string; model: string; onModel: (value: string) => void;
  provider?: 'openrouter' | 'deepseek' | 'codingportal' | 'custom'; apiKey?: string; kind?: 'chat' | 'vision';
  enabled?: boolean;
}) {
  const scope = useMemo(() => ({ provider, apiKey, kind, enabled }), [provider, apiKey, kind, enabled]);
  const [catalog, setCatalog] = useState<{ scope: typeof scope; models: ModelOption[]; loading: boolean; error: string } | null>(null);
  const current = catalog?.scope === scope ? catalog : null;
  const models = current?.models || [];
  const loading = current?.loading || false;
  const error = current?.error || '';
  const request = useRef<AbortController | null>(null);
  const labelId = useId();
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
  const needsLoad = kind === 'chat' && !models.length && !apiKey.includes('*');
  return <Stack spacing={1.25}>
    <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
      <FormControl fullWidth sx={{ minWidth: 0 }}>
        <InputLabel id={labelId} shrink>{label}</InputLabel>
        <Select labelId={labelId} label={label} value={model} displayEmpty disabled={!enabled || loading || !models.length}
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
        {!error && !!models.length && <FormHelperText role="status" sx={{ mx: .5 }}>{models.length} model tersedia</FormHelperText>}
      </FormControl>
      {needsLoad ?
        <Button variant="outlined" disabled={!enabled || loading} onClick={() => { void load(); }} sx={{ flexShrink: 0, minHeight: 44, px: 1.75 }}>
          {loading ? 'Memuat…' : 'Muat model'}
        </Button> :
        <Tooltip title={kind === 'vision' ? 'Muat ulang model gambar' : 'Muat ulang model'}>
          <span><IconButton aria-label={kind === 'vision' ? 'Muat model gambar' : 'Muat model'} color="primary" disabled={!enabled || loading}
            onClick={() => { void load(); }} sx={{ width: 44, height: 44 }}>
            {loading ? <CircularProgress size={18} /> : <RefreshIcon />}
          </IconButton></span>
        </Tooltip>}
    </Stack>
    {error && <Alert severity="warning">{error}</Alert>}
  </Stack>;
}
