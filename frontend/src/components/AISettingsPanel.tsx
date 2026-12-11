// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Divider, FormControl, InputLabel, Link, MenuItem, Paper, Select, Stack, TextField, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SmartToyOutlinedIcon from '@mui/icons-material/SmartToyOutlined';
import api from '../services/api';
import { swalToast } from '../services/swal';
import PageHeader from './PageHeader';
import AIModelSelect from './AIModelSelect';
import { aiModelName, usesDeepSeekVision } from './aiModelNames';
import DeepSeekConfigFields from './DeepSeekConfigFields';

type AIConfig = {
  ai_provider: 'openrouter' | 'deepseek' | 'codingportal' | 'custom'; api_key: string; api_model: string;
  custom_api_key: string; custom_model: string; codingportal_api_key: string; codingportal_model: string; deepseek_api_key: string; deepseek_model: string; vision_model: string; embedding_model: string;
};
const emptyConfig: AIConfig = { ai_provider: 'openrouter', api_key: '', api_model: '', custom_api_key: '', custom_model: '', codingportal_api_key: '', codingportal_model: '', deepseek_api_key: '', deepseek_model: '', vision_model: '', embedding_model: '' };
const providerName = (provider: string) => provider === 'custom' ? 'Custom AI' : provider === 'codingportal' ? 'Coding Portal' : provider === 'deepseek' ? 'DeepSeek' : 'OpenRouter';
const errorMessage = (error: unknown, fallback: string) => (error as { response?: { data?: { error?: string } } }).response?.data?.error || fallback;

// Kept mounted by Dashboard so navigating to another menu preserves unsaved edits.
export default function AISettingsPanel({ active }: { active: boolean }) {
  const [draft, setDraft] = useState<AIConfig>(emptyConfig);
  const [saved, setSaved] = useState<AIConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const request = useRef<AbortController | null>(null);
  const embedding = useQuery({
    queryKey: ['embedding-status'],
    queryFn: async () => (await api.get<{ state: string; message: string; model: string }>('/settings/embedding-status')).data,
    enabled: active,
    refetchInterval: active ? 5000 : false,
  });
  const media = useQuery({
    queryKey: ['media-status'],
    queryFn: async () => (await api.get<{ state: string; message: string; speech: boolean; video: boolean; documents: boolean }>('/settings/media-status')).data,
    enabled: active,
    refetchInterval: active ? 10000 : false,
  });
  const update = <K extends keyof AIConfig>(key: K, value: AIConfig[K]) => { setDraft(current => ({ ...current, [key]: value })); setSaveError(''); };
  const loadConfig = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setLoadError('');
    try {
      const { data } = await api.get<AIConfig>('/settings/api-config', { signal: controller.signal });
      if (controller.signal.aborted) return;
      const config = { ...emptyConfig, ...data, ai_provider: data.ai_provider === 'custom' ? 'custom' as const : data.ai_provider === 'codingportal' ? 'codingportal' as const : data.ai_provider === 'deepseek' ? 'deepseek' as const : 'openrouter' as const };
      setDraft(config); setSaved(config);
    } catch (error) {
      if (!controller.signal.aborted) setLoadError(errorMessage(error, 'Pengaturan AI belum dapat dimuat. Coba lagi.'));
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    if (!active || saved) return;
    const timer = setTimeout(() => { void loadConfig(); }, 0);
    return () => { clearTimeout(timer); request.current?.abort(); };
  }, [active, saved, loadConfig]);
  useEffect(() => () => request.current?.abort(), []);

  const changed = saved !== null && (Object.keys(emptyConfig) as (keyof AIConfig)[]).some(key => draft[key].trim() !== saved[key].trim());
  const deepSeek = draft.ai_provider === 'deepseek';
  const coding = draft.ai_provider === 'codingportal';
  const selectedKey = draft.ai_provider === 'custom' ? draft.custom_api_key : coding ? draft.codingportal_api_key : deepSeek ? draft.deepseek_api_key : draft.api_key;
  const selectedModel = draft.ai_provider === 'custom' ? draft.custom_model : coding ? draft.codingportal_model : deepSeek ? draft.deepseek_model : draft.api_model;
  const openRouterSaved = !!saved?.api_key;
  const openRouterKeyEdited = draft.api_key.trim() !== (saved?.api_key || '').trim();
  const visionReady = openRouterSaved && !openRouterKeyEdited;
  const primaryVision = usesDeepSeekVision(draft.ai_provider, draft.deepseek_model);
  const savedVisionReady = !!saved && ((usesDeepSeekVision(saved.ai_provider, saved.deepseek_model) && !!saved.deepseek_api_key) || (!!saved.vision_model && !!saved.api_key));
  const save = async () => {
    if (!saved || !changed || saving || !selectedKey.trim() || !selectedModel.trim()) return;
    const submitted = Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value.trim()])) as AIConfig;
    const body = Object.fromEntries(Object.entries(submitted).filter(([key, value]) => value && (!(key === 'api_key' || key === 'deepseek_api_key' || key === 'codingportal_api_key' || key === 'custom_api_key') || !value.includes('*'))));
    setSaving(true); setSaveError('');
    try {
      await api.put('/settings/api-config', body);
      const persisted = { ...submitted };
      // Empty fields mean "unchanged" in the existing API contract.
      for (const key of Object.keys(emptyConfig) as (keyof AIConfig)[]) {
        if (!persisted[key]) Object.assign(persisted, { [key]: saved[key] });
      }
      for (const key of ['api_key', 'deepseek_api_key', 'codingportal_api_key', 'custom_api_key'] as const) if (persisted[key]) persisted[key] = '****';
      setDraft(persisted); setSaved(persisted);
      swalToast('Konfigurasi AI disimpan. Model langsung aktif.', 'success');
    } catch (error) { setSaveError(errorMessage(error, 'Pengaturan belum tersimpan. Coba lagi.')); }
    finally { setSaving(false); }
  };

  if (!active) return null;
  const openRouterKeyField = <TextField label="API key OpenRouter" type="password" fullWidth autoComplete="new-password" value={draft.api_key} onChange={event => update('api_key', event.target.value)} placeholder="sk-or-…"
    helperText={draft.api_key.includes('*') ? 'Key sudah tersimpan dan disamarkan.' : <>Dapatkan key di <Link href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener noreferrer">akun OpenRouter</Link>.</>} />;
  return <Box>
    <PageHeader title="AI & Model" subtitle="Hubungkan penyedia, pilih model, lalu simpan untuk semua asisten." />
    {loadError && <Alert severity="error" action={<Button color="inherit" onClick={() => { void loadConfig(); }}>Coba lagi</Button>}>{loadError}</Alert>}
    {!saved ? !loadError && <Paper variant="outlined" sx={{ p: 4 }}><Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}><CircularProgress size={20} /><Typography>{loading ? 'Memuat pengaturan AI…' : 'Menyiapkan pengaturan…'}</Typography></Stack></Paper> : <>
      <Box inert={saving || undefined} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 280px' }, gap: 2.5, alignItems: 'start' }}>
        <Stack spacing={2.5} useFlexGap sx={{ minWidth: 0 }}>
          <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
            <Box sx={{ px: { xs: 2, sm: 3 }, py: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
              <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 0.75 }}><SmartToyOutlinedIcon color="primary" /><Typography variant="h5">Chatbot & pengetahuan</Typography></Stack>
              <Typography variant="body2" color="text.secondary">Pengaturan utama untuk percakapan dan bahan pengetahuan bisnis.</Typography>
            </Box>
            <Stack spacing={3} sx={{ p: { xs: 2, sm: 3 } }}>
              <FormControl fullWidth>
                <InputLabel id="chat-provider-label">Penyedia AI</InputLabel>
                <Select labelId="chat-provider-label" label="Penyedia AI" value={draft.ai_provider} onChange={event => update('ai_provider', event.target.value as AIConfig['ai_provider'])}>
                  <MenuItem value="custom">Custom AI (server)</MenuItem><MenuItem value="codingportal">Coding Portal</MenuItem><MenuItem value="openrouter">OpenRouter</MenuItem><MenuItem value="deepseek">DeepSeek</MenuItem>
                </Select>
              </FormControl>
              {draft.ai_provider === 'custom' ? <Stack spacing={2}><TextField label="API key Custom AI" type="password" value={draft.custom_api_key} onChange={e => update('custom_api_key', e.target.value)} /><AIModelSelect label="Model Custom AI" provider="custom" apiKey={draft.custom_api_key} model={draft.custom_model} onModel={v => update('custom_model', v)} enabled={!!draft.custom_api_key.trim()} /><TextField label="ID model manual" value={draft.custom_model} onChange={e => update('custom_model', e.target.value)} helperText="Base URL diatur melalui CUSTOM_AI_BASE_URL pada server." /></Stack> : coding ? <Stack spacing={2}><TextField label="API key Coding Portal" type="password" autoComplete="new-password" value={draft.codingportal_api_key} onChange={e => update('codingportal_api_key', e.target.value)} /><AIModelSelect label="Model Coding Portal" provider="codingportal" apiKey={draft.codingportal_api_key} model={draft.codingportal_model} onModel={v => update('codingportal_model', v)} enabled={!!draft.codingportal_api_key.trim()} /><TextField label="ID model manual" value={draft.codingportal_model} onChange={e => update('codingportal_model', e.target.value)} /></Stack> : deepSeek ? <DeepSeekConfigFields apiKey={draft.deepseek_api_key} model={draft.deepseek_model} onKey={value => update('deepseek_api_key', value)} onModel={value => update('deepseek_model', value)} /> : <Stack spacing={2.5}>
                {openRouterKeyField}
                <AIModelSelect label="Model chat OpenRouter" apiKey={draft.api_key} model={draft.api_model} onModel={value => update('api_model', value)} enabled={!!draft.api_key.trim()}
                  helperText="Satu model untuk membalas chat, memeriksa jawaban, dan menyusun pengetahuan." />
              </Stack>}
              {!primaryVision && <>
                <Divider />
                <Box><Typography sx={{ fontWeight: 600, mb: 0.5 }}>Pembaca gambar</Typography><Typography variant="body2" color="text.secondary">Pilih model yang dapat membaca gambar pelanggan. EmbeddingGemma 2 digunakan untuk pencarian pengetahuan.</Typography></Box>
                {(deepSeek || coding) && openRouterKeyField}
                {!visionReady && <Alert severity="info">Simpan API key OpenRouter untuk memilih pembaca gambar, atau gunakan DeepSeek Flash yang sudah mendukung gambar.</Alert>}
                <AIModelSelect label="Model gambar OpenRouter" kind="vision" apiKey={saved.api_key} enabled={visionReady} model={draft.vision_model} onModel={value => update('vision_model', value)} />
              </>}
              <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', color: 'text.secondary' }}><LockOutlinedIcon sx={{ fontSize: 17, mt: 0.2 }} /><Typography variant="caption">API key disimpan terenkripsi. Biaya penggunaan mengikuti akun penyedia Anda.</Typography></Stack>
            </Stack>
          </Paper>
          <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
            <Stack direction="row" spacing={1.5} sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
              <Typography sx={{ fontWeight: 600 }}>Pencarian pengetahuan</Typography>
              <Chip size="small" color={embedding.data?.state === 'ready' ? 'success' : embedding.isError || embedding.data?.state === 'error' ? 'warning' : 'default'}
                label={embedding.data?.state === 'ready' ? 'Aktif' : embedding.isError || embedding.data?.state === 'error' ? 'Belum siap' : 'Menyiapkan…'} />
            </Stack>
            <Typography sx={{ fontWeight: 600, mb: 0.75 }}>Google EmbeddingGemma 2</Typography>
            <Typography variant="body2" color="text.secondary">Berjalan otomatis di mesin/server ChatLoop tanpa API key embedding. Model diunduh sekali dan digunakan untuk mencari pengetahuan berdasarkan makna.</Typography>
            <Typography variant="body2" color="text.secondary" role="status" sx={{ mt: 1 }}>
              {embedding.isError ? 'Status pencarian lokal belum dapat dimuat. Sistem akan memeriksa kembali.' : embedding.data?.message || 'Memeriksa kesiapan pencarian lokal…'}
              {embedding.data?.state !== 'ready' && ' Selama belum siap, pencarian tetap memakai kata kunci.'}
            </Typography>
          </Paper>
          <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
            <Typography sx={{ fontWeight: 600, mb: 1.5 }}>Pesan dan lampiran pelanggan</Typography>
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
              <Chip size="small" label="Dokumen" color={media.data?.documents ? 'success' : 'default'} variant="outlined" />
              <Chip size="small" label={media.data?.speech ? 'Suara aktif' : 'Suara belum siap'} color={media.data?.speech ? 'success' : 'default'} variant="outlined" />
              <Chip size="small" label={media.data?.video && savedVisionReady ? 'Cuplikan video aktif' : 'Cuplikan video belum siap'} color={media.data?.video && savedVisionReady ? 'success' : 'default'} variant="outlined" />
            </Stack>
            <Typography variant="body2" color="text.secondary" role="status">{media.isError ? 'Status pembaca media belum dapat dimuat.' : media.data?.message || 'Memeriksa pembaca media…'}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>PDF dengan teks, Word, Excel, CSV, TXT · Dokumen 5 MB · Suara 3 menit · Video 2 menit, 16 MB.</Typography>
          </Paper>
        </Stack>
        <Paper variant="outlined" component="aside" sx={{ p: 2.5, position: { lg: 'sticky' }, top: 0 }}>
          <Typography variant="overline" color="text.secondary">Konfigurasi tersimpan</Typography>
          <Typography variant="h5" sx={{ mt: 1 }}>{providerName(saved.ai_provider)}</Typography>
          <Typography variant="body2" sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>{aiModelName(saved.ai_provider === 'custom' ? saved.custom_model : saved.ai_provider === 'codingportal' ? saved.codingportal_model : saved.ai_provider === 'deepseek' ? saved.deepseek_model : saved.api_model) || 'Model belum dipilih'}</Typography>
          <Chip size="small" variant="outlined" sx={{ mt: 1.5 }} label={(saved.ai_provider === 'custom' ? saved.custom_api_key : saved.ai_provider === 'codingportal' ? saved.codingportal_api_key : saved.ai_provider === 'deepseek' ? saved.deepseek_api_key : saved.api_key) ? 'Key tersimpan' : 'Key belum diisi'} />
          <Divider sx={{ my: 2 }} />
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.75 }}>Pembaca gambar</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{usesDeepSeekVision(saved.ai_provider, saved.deepseek_model) ? (saved.deepseek_api_key ? 'DeepSeek Vision, mengikuti model utama' : 'Key DeepSeek belum diisi') : saved.vision_model && saved.api_key ? `OpenRouter · ${saved.vision_model}` : 'Belum diatur'}</Typography>
          <Divider sx={{ my: 2 }} />
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.75 }}>Berlaku untuk semua asisten</Typography>
          <Typography variant="body2" color="text.secondary">Persona, panjang jawaban, dan pengetahuan setiap nomor tetap diatur di menu Asisten AI.</Typography>
        </Paper>
      </Box>
      {saveError && <Alert severity="error" sx={{ mt: 2.5 }}>{saveError}</Alert>}
      <Paper variant="outlined" sx={{ mt: 2.5, p: { xs: 2, sm: 2.5 }, position: 'sticky', bottom: 0, zIndex: 2, boxShadow: 1 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ justifyContent: 'space-between', alignItems: { sm: 'center' } }}>
          <Box><Typography variant="body2" sx={{ fontWeight: 600 }}>{changed ? 'Ada perubahan yang belum disimpan' : 'Pengaturan sesuai konfigurasi tersimpan'}</Typography><Typography variant="caption">Perubahan berlaku setelah disimpan, tanpa perlu restart.</Typography></Box>
          <Button variant="contained" startIcon={saving ? <CircularProgress size={18} color="inherit" /> : <SaveOutlinedIcon />} disabled={saving || !changed || !selectedKey.trim() || !selectedModel.trim()} onClick={() => { void save(); }} sx={{ minHeight: 48, flexShrink: 0 }}>
            {saving ? 'Menyimpan…' : 'Simpan pengaturan'}
          </Button>
        </Stack>
      </Paper>
    </>}
  </Box>;
}
