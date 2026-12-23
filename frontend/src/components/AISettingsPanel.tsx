// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Alert, Box, Button, CircularProgress, Divider, Paper, Stack, Typography } from '@mui/material';
import ChatIcon from '@mui/icons-material/ForumOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import { useAIConfig } from '../useAIConfig';
import { aiChanges, type AIConfig } from '../services/aiSettings';
import PageHeader from './PageHeader';
import AIProviderFields from './AIProviderFields';
import AIVisionSettings from './AIVisionSettings';
import AIKnowledgeSearch from './AIKnowledgeSearch';
import { aiModelName, usesDeepSeekVision } from './aiModelNames';

// The parent keeps this mounted so switching menus preserves unsaved edits.
export default function AISettingsPanel({ active }: { active: boolean }) {
  const { saved, draft, update, reset, save, saving, loadError, reload, saveError, clearSaveError } = useAIConfig(active);
  // A chat key typed before switching to DeepSeek is not consent to save it
  // for the optional image reader. Keep those drafts separate until save.
  const [imageKey, setImageKey] = useState<string>();

  if (!active) return null;
  const header = <PageHeader title="AI & Model" subtitle="Berlaku untuk semua asisten." dense />;
  if (!saved) return <Box>
    {header}
    {loadError ? <Alert severity="error" action={<Button color="inherit" onClick={() => void reload()}>Coba lagi</Button>}>{loadError}</Alert> :
      <Stack direction="row" spacing={1.5} role="status" sx={{ alignItems: 'center', p: 2 }}>
        <CircularProgress size={20} /><Typography>Memuat pengaturan…</Typography>
      </Stack>}
  </Box>;

  const deepSeek = draft.ai_provider === 'deepseek';
  const key = deepSeek ? draft.deepseek_api_key : draft.api_key;
  const model = deepSeek ? draft.deepseek_model : draft.api_model;
  const current = deepSeek ? { ...draft, api_key: imageKey ?? saved.api_key } : draft;
  const changes = aiChanges(saved, current, !usesDeepSeekVision(draft.ai_provider, draft.deepseek_model));
  const changed = (Object.keys(saved) as (keyof AIConfig)[]).some(name => current[name] !== saved[name]);
  const canSave = !!Object.keys(changes).length && !saving && (!changes.ai_provider || (!!key.trim() && !!model.trim()));
  const savedModel = saved.ai_provider === 'deepseek' ? saved.deepseek_model : saved.api_model;
  const submit = async () => {
    if (canSave && await save(changes)) setImageKey(undefined);
  };

  return <Box className="workspace-enter">
    {header}
    <Paper variant="outlined" sx={{ borderRadius: '20px', '& .MuiOutlinedInput-root': { borderRadius: '8px' } }}>
      <Box inert={saving || undefined} sx={{
        display: 'grid', alignItems: 'start',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1.15fr) minmax(0, 1fr)' },
        p: { xs: 2, sm: 3 }, gap: { xs: 2.25, sm: 3, lg: 4 },
      }}>
        <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          <Stack direction="row" sx={{ alignItems: 'center', gap: 1.25 }}>
            <ChatIcon color="primary" sx={{ fontSize: 23 }} />
            <Typography component="h2" sx={{ fontSize: 18, fontWeight: 500 }}>Penyedia AI</Typography>
          </Stack>
          <AIProviderFields config={draft} onChange={update} />
        </Stack>
        <Stack divider={<Divider />} spacing={2} sx={{
          minWidth: 0, borderRadius: '18px', bgcolor: 'var(--color-surface-muted)', p: { xs: 1.75, sm: 2.5 },
        }}>
          <AIVisionSettings draft={current} saved={saved} onModel={vision_model => update({ vision_model })}
            onKey={value => { setImageKey(value); clearSaveError(); }} />
          <AIKnowledgeSearch enabled={draft.embedding_enabled === 'true'} saved={saved.embedding_enabled === 'true'}
            onChange={enabled => update({ embedding_enabled: enabled ? 'true' : 'false' })} />
        </Stack>
      </Box>
      <Box sx={{ position: 'sticky', bottom: 0, zIndex: 2, bgcolor: 'background.paper', borderRadius: '0 0 20px 20px' }}>
        {saveError && <Alert severity="error" sx={{ mx: 2, mb: 1 }}>{saveError}</Alert>}
        <Stack direction="row" sx={{
          alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 1,
          px: { xs: 2, sm: 3 }, py: 1.75, borderTop: '1px solid', borderColor: 'divider',
          '& .MuiButton-root': { minHeight: 44 },
        }}>
          <Stack direction="row" spacing={1} sx={{ color: 'text.secondary', alignItems: 'center', mr: 'auto', minWidth: 0, flex: '1 1 136px',
            display: { xs: changed ? 'none' : 'flex', sm: 'flex' } }}>
            <LockIcon sx={{ fontSize: 17 }} />
            <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
              {changed && savedModel ? 'Model tersimpan · ' + aiModelName(savedModel) : 'API key terenkripsi'}
            </Typography>
          </Stack>
          {changed && <Button disabled={saving} onClick={() => { setImageKey(undefined); reset(); }}>Batal</Button>}
          <Button variant="contained" aria-label="Simpan pengaturan" disabled={!canSave} onClick={() => void submit()}
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : undefined}>
            {saving ? 'Menyimpan…' : 'Simpan'}
          </Button>
        </Stack>
      </Box>
    </Paper>
  </Box>;
}
