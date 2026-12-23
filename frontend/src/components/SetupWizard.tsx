// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useEffectEvent, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, LinearProgress, Paper, Stack, Step, StepLabel, Stepper, TextField, Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import QrCodeIcon from '@mui/icons-material/QrCode';
import MissingIcon from '@mui/icons-material/RadioButtonUncheckedRounded';
import { useAIReadiness, useCreateAgent, useSaveAgent } from '../hooks';
import type { Agent, KnowledgeItem } from '../types';
import { swalToast } from '../services/swal';
import { chatFields } from '../services/aiSettings';
import { useAIConfig } from '../useAIConfig';
import KnowledgeIndexAction from './knowledge/KnowledgeIndexAction';
import type { SetupMaterial } from './knowledge/SetupKnowledge';
import SetupSources from './setup/SetupSources';
import SetupSimulation from './setup/SetupSimulation';
import { knowledgeAvailable } from '../services/knowledgeList';
import { aiChanges } from '../services/aiSettings';
import { instructionLimitError } from './responseStyles';
import AIProviderFields from './AIProviderFields';
import WorkspaceIllustration from './common/WorkspaceIllustration';

type Props = {
  agent?: Agent;
  agentId: number;
  agentsLoaded: boolean;
  connectionStatus: string;
  waNumber: string;
  knowledge: KnowledgeItem[];
  loadingKnowledge: boolean;
  knowledgeError: boolean;
  preparation?: string;
  onRetryKnowledge: () => void;
  onEditKnowledge: (item: KnowledgeItem) => void;
  onAgentCreated: (id: number) => void;
  onConnect: () => void;
  reopened?: boolean;
  unsavedProfile?: boolean;
  onProfile: () => void;
  onSaveProgress: (step: number) => Promise<void>;
  onActivate: () => Promise<boolean>;
  onDone: () => void;
  onSkip: () => void;
};

const STEP_LABELS = ['WhatsApp', 'Model AI', 'Sumber jawaban', 'Coba chat', 'Tinjau'];

export default function SetupWizard(props: Props) {
  const { agent, agentId, connectionStatus, knowledge } = props;
  const savedStep = Math.min(Math.max(agent?.onboarding_step || 1, 1), 5);
  const [step, setStep] = useState(props.reopened ? 3 : savedStep);
  const initialSlot = !!agent && !agent.number && !agent.inbox_owner_number && !agent.ai_enabled && !agent.onboarding_completed
    && !agent.onboarding_step && agent.name === 'CS Utama' && !props.unsavedProfile;
  const needsName = !agentId || initialSlot;
  const [csName, setCsName] = useState<string>();
  const displayName = csName ?? (initialSlot ? 'CS Utama' : '');
  const [materials, setMaterials] = useState<SetupMaterial>({ method: 'text', text: '', name: '', products: '', policies: '' });
  const [savingStep, setSavingStep] = useState(false);
  const [progressError, setProgressError] = useState(false);
  const [activating, setActivating] = useState(false);
  const [createError, setCreateError] = useState('');
  const ai = useAIConfig(step >= 2);
  const { saved: aiSaved, draft: aiConfig, saving: aiSaving } = ai;

  const createAgent = useCreateAgent();
  const updateFirst = useSaveAgent(agentId);
  const savingName = createAgent.isPending || updateFirst.isPending;
  const readiness = useAIReadiness(agentId, step >= 4);
  const checks = Array.isArray(readiness.data?.checks) ? readiness.data.checks : [];
  const profileReady = !!agent?.name?.trim() && !!agent.system_prompt?.trim() && !!agent.tone?.trim()
    && !instructionLimitError(agent.system_prompt) && !props.unsavedProfile;
  const connected = connectionStatus === 'connected';
  const published = knowledge.filter(item => knowledgeAvailable(item));
  const ready = !savingStep && connected && profileReady && checks.length > 0 && readiness.data?.ready && !readiness.isFetching && !readiness.isError;
  const aiProvider = aiConfig.ai_provider;
  const [keyField, modelField] = chatFields(aiProvider);
  const aiKey = aiConfig[keyField];
  const aiModel = aiConfig[modelField];
  const changes = aiSaved ? aiChanges(aiSaved, aiConfig) : {};
  const aiConfigured = !!aiSaved && !!aiKey.trim() && !!aiModel.trim() && !Object.keys(changes).length;

  const saveAIConfig = async () => {
    if (aiKey.trim() && aiModel.trim() && await ai.save(changes)) void goTo(3);
  };

  const goTo = async (next: number) => {
    if (savingStep) return;
    setProgressError(false);
    if (agentId && !agent?.onboarding_completed && !agent?.ai_enabled) {
      setSavingStep(true);
      try { await props.onSaveProgress(next); } catch { setProgressError(true); }
      finally { setSavingStep(false); }
    }
    setStep(next);
    if (next >= 4 && (step < 4 || agent?.onboarding_completed)) void readiness.refetch();
  };

  // The wizard is keyed by agent. Advance on a new connection only, so
  // manually returning to the first step remains possible.
  const continueAfterConnection = useEffectEvent(() => {
    if (step === 1 && agentId && !needsName) void goTo(2);
    if (step >= 4 && agentId) void readiness.refetch();
  });
  useEffect(() => {
    if (connected) continueAfterConnection();
  }, [connected]);

  const createNumber = async () => {
    if (savingName) return;
    const name = displayName.trim();
    if (!name) { setCreateError('Isi nama asisten atau toko.'); return; }
    setCreateError('');
    try {
      if (initialSlot) {
        await updateFirst.mutateAsync({ name, onboarding_step: 1, ...(!agent.system_prompt?.trim() && { use_default_instructions: true }) });
        return;
      }
      const r = await createAgent.mutateAsync({ name, tone: 'ramah' });
      props.onAgentCreated(r.data.id);
      swalToast('Nomor ditambahkan.', 'success');
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Nama belum tersimpan. Coba lagi.';
      setCreateError(msg);
    }
  };

  const activate = async () => {
    if (!ready || activating || agent?.ai_enabled) return;
    setActivating(true);
    try {
      const ok = await props.onActivate();
      if (ok) {
        swalToast('Asisten AI aktif. ChatLoop siap dipakai.', 'success');
        props.onDone();
      } else await readiness.refetch();
    } finally { setActivating(false); }
  };

  const progress = Math.round((((step - 1) + (step === 5 && agent?.ai_enabled ? 1 : 0)) / 5) * 100);

  return (
    <Paper component="section" aria-label="Panduan Asisten AI" aria-busy={savingStep} inert={savingStep || undefined} variant="outlined" sx={{ minWidth: 0, p: { xs: 2, sm: 3 }, mb: 2.5, borderRadius: '20px' }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: { xs: .75, sm: 2 } }}>
        <Box>
          <Typography component="h1" sx={{ fontWeight: 500, fontSize: { xs: 18, sm: 22 }, lineHeight: 1.55 }}>{props.reopened ? 'Panduan Asisten AI' : 'Siapkan Asisten AI'}</Typography>
        </Box>
        <Button color="primary" size="small" sx={{ flexShrink: 0 }} onClick={props.onSkip} disabled={aiSaving || activating || savingName}>{props.reopened ? 'Tutup' : 'Lewati dulu'}</Button>
      </Stack>
      <LinearProgress aria-label="Kemajuan konfigurasi" variant="determinate" value={progress} sx={{ mt: 2, borderRadius: '4px' }} />
      <Stepper activeStep={step - 1} alternativeLabel sx={{ mt: 2.5, display: { xs: 'none', sm: 'flex' } }}>
        {STEP_LABELS.map((label, index) => <Step key={label} completed={index < step - 1 && (index !== 0 || connected) && (index !== 1 || aiConfigured)}><StepLabel>{label}</StepLabel></Step>)}
      </Stepper>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, display: { sm: 'none' } }}>Langkah {step} dari 5 · {STEP_LABELS[step - 1]}</Typography>
      {progressError && <Alert sx={{ mt: 2 }} severity="warning" action={<Button onClick={() => void goTo(step)}>Coba lagi</Button>}>Posisi panduan belum tersimpan.</Alert>}

      {step === 1 && (
        <Box sx={{ mt: 3 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0,1fr) minmax(220px,.6fr)' }, alignItems: 'center', gap: 2, bgcolor: 'background.default', borderRadius: '16px', p: { xs: 2, sm: 3.5 } }}>
          <Box sx={{ minWidth: 0 }}>
          <Typography component="h3" sx={{ mb: 1, fontWeight: 500, fontSize: 18 }}>{needsName ? 'Siapa yang menyapa pelanggan?' : connected ? agent?.name : 'Tautkan nomor WhatsApp'}</Typography>
          {!props.agentsLoaded ? <CircularProgress size={24} /> : needsName ? (
            <Stack spacing={2} sx={{ maxWidth: 480 }}>
              <Typography variant="body2">Nama ini dipakai saat asisten memperkenalkan diri.</Typography>
              <TextField label="Nama asisten atau toko" placeholder="Mira" value={displayName} disabled={savingName}
                onChange={e => { setCsName(e.target.value); setCreateError(''); }}
                onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void createNumber(); }}
                error={!!createError} helperText={createError || (initialSlot && !agent.system_prompt?.trim() ? 'Profil awal bisa Anda ubah nanti.' : '')}
                slotProps={{ htmlInput: { maxLength: 100 } }} fullWidth />
              <Button variant="contained" onClick={() => void createNumber()} disabled={savingName} sx={{ alignSelf: 'flex-start' }}>
                {savingName ? 'Menyimpan…' : 'Lanjut ke WhatsApp'}
              </Button>
            </Stack>
          ) : connected ? (
            <Stack spacing={2}>
              <Alert severity="success" icon={<CheckCircleIcon />}>WhatsApp tersambung{props.waNumber ? ` di nomor +${props.waNumber.replace(/^\+/, '')}` : ''}.</Alert>
              <Button variant="contained" onClick={() => void goTo(2)} sx={{ alignSelf: 'flex-start' }}>Lanjut hubungkan AI</Button>
            </Stack>
          ) : (
            <Stack spacing={2}>
              <Typography variant="body2">Buka WhatsApp di ponsel, pilih Perangkat tertaut, lalu Tautkan perangkat. Pindai kode QR yang muncul di sini.</Typography>
              <Button variant="contained" startIcon={<QrCodeIcon />} onClick={props.onConnect} sx={{ alignSelf: 'flex-start' }}>Tampilkan kode QR</Button>
              <Typography variant="caption" color="text.secondary">WhatsApp bisa disambungkan sebelum aktivasi.</Typography>
              <Button sx={{ alignSelf: 'flex-start' }} onClick={() => void goTo(2)}>Siapkan AI dulu</Button>
            </Stack>
          )}
          </Box>
          <Box sx={{ textAlign: 'center', gridRow: { xs: 1, md: 'auto' }, '& .workspace-illustration': { maxWidth: { xs: 155, md: 250 } } }}>
            <WorkspaceIllustration kind={connected ? 'done' : 'phone'} size={250} />
          </Box>
          </Box>
        </Box>
      )}

      {step === 2 && (
        <Box sx={{ mt: 3 }}>
          <Stack spacing={2} sx={{ maxWidth: 640 }}>
            {aiConfigured && <Alert severity="success" icon={<CheckCircleIcon />}>Model AI tersimpan.</Alert>}
            {ai.loadError && <Alert severity="warning" action={<Button color="inherit" size="small"
              onClick={() => void ai.reload()}>Coba lagi</Button>}>{ai.loadError}</Alert>}
            {ai.saveError && <Alert severity="warning">{ai.saveError}</Alert>}
            {!aiSaved && !ai.loadError && <LinearProgress aria-label="Memuat pengaturan AI" />}
            {aiSaved && <Stack spacing={2} inert={aiSaving || undefined}>
              <AIProviderFields config={aiConfig} onChange={ai.update} />
              <Typography variant="caption" color="text.secondary">Berlaku untuk semua nomor.</Typography>
            </Stack>}
            <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', justifyContent: 'space-between' }}>
              <Button onClick={() => void goTo(1)} disabled={aiSaving}>Kembali</Button>
              {aiConfigured ? (
                <Button variant="contained" onClick={() => void goTo(3)}>Siapkan sumber jawaban</Button>
              ) : aiSaved && (
                <Button variant="contained" onClick={() => void saveAIConfig()} disabled={aiSaving || !aiKey.trim() || !aiModel.trim()}>{aiSaving ? 'Menyimpan…' : 'Simpan dan lanjut'}</Button>
              )}
            </Stack>
          </Stack>
        </Box>
      )}

      {step === 3 && <SetupSources agentId={agentId} agentName={agent?.name || displayName.trim()}
        materials={materials} setMaterials={setMaterials} aiReady={aiConfigured} checkingAI={!aiSaved && !ai.loadError}
        items={knowledge} loading={props.loadingKnowledge} error={props.knowledgeError} preparation={props.preparation}
        onRetry={props.onRetryKnowledge} onEdit={props.onEditKnowledge} onBack={() => void goTo(2)}
        aiEnabled={!!agent?.ai_enabled} profileReady={profileReady} onProfile={props.onProfile}
        onContinue={() => void goTo(4)} />}

      {step >= 4 && <Stack sx={{ minWidth: 0, mt: { xs: 2, sm: 3 }, gap: 2 }}>
        {((!readiness.isPending && !checks.length) || readiness.isError) &&
          <Alert severity="warning" action={<Button disabled={readiness.isFetching} onClick={() => void readiness.refetch()}>Coba lagi</Button>}>
            Status pengujian belum bisa dimuat.
          </Alert>}
        {readiness.isPending && <LinearProgress aria-label="Memeriksa persiapan" />}
        {!profileReady && <Alert severity="warning" action={<Button onClick={props.onProfile}>Atur profil</Button>}>Simpan profil asisten dan uji ulang.</Alert>}
        {step === 4 ? <>
          {checks.some(check => check.code === 'provider' && !check.ready) &&
            <Alert severity="warning" action={<Button onClick={() => void goTo(2)}>Atur model</Button>}>Hubungkan model AI sebelum mencoba chat.</Alert>}
          <SetupSimulation agentId={agentId} knowledge={published} checks={checks}
            disabled={!profileReady || checks.some(check => check.code === 'provider' && !check.ready)}
            checking={!profileReady || readiness.isFetching || readiness.isError}
            onBack={() => void goTo(3)} onContinue={() => void goTo(5)} />
        </> : <Stack sx={{ maxWidth: 720, gap: 2 }}>
          <Box>
            <Typography component="h2" sx={{ fontWeight: 500, fontSize: 20 }}>{agent?.ai_enabled ? 'AI sudah aktif' : 'Tinjau sebelum mengaktifkan'}</Typography>
            <Stack direction="row" sx={{ alignItems: 'center', mt: .5, flexWrap: 'wrap', columnGap: 1 }}><Typography color="text.secondary" variant="body2" sx={{ overflowWrap: 'anywhere' }}>
              {agent?.name}{props.waNumber && ' · +' + props.waNumber.replace(/^\+/, '')} · {agent?.tone === 'custom' ? 'Gaya sesuai instruksi' : 'Gaya ' + (agent?.tone || 'belum dipilih')}
            </Typography>
              {profileReady && <Button size="small" disabled={activating} onClick={props.onProfile}>Ubah profil</Button>}
            </Stack>
          </Box>
          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '18px' }}>
            {[{ code: 'connection', label: 'WhatsApp tersambung', detail: '', ready: connected }, ...checks.filter(check => check.required)].map((check, i) => {
              const open = () => {
                if (check.code === 'persona') { props.onProfile(); return; }
                if (check.code === 'connection') { props.onConnect(); return; }
                void goTo(check.code === 'provider' ? 2 : check.code === 'knowledge' ? 3 : 4);
              };
              return <Stack key={check.code} direction="row" sx={{ alignItems: 'center', px: 2, py: 1.25, gap: 1.5, minHeight: 52, borderTop: i ? '1px solid' : 0, borderColor: 'divider' }}>
                {check.ready ? <CheckCircleIcon fontSize="small" color="success" /> : <MissingIcon fontSize="small" color="action" />}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2">{check.label}</Typography>
                  {check.detail && (check.code === 'knowledge' || !check.ready) && <Typography variant="caption" color="text.secondary">{check.detail}</Typography>}
                </Box>
                {!check.ready && (check.code === 'index' ? <KnowledgeIndexAction agentId={agentId} /> :
                  <Button size="small" onClick={open} disabled={activating}>{check.code === 'connection' ? 'Hubungkan' : check.code.endsWith('_test') ? 'Uji' : 'Buka'}</Button>)}
              </Stack>;
            })}
          </Box>
          {!agent?.ai_enabled && <Typography variant="body2" color="text.secondary">Setelah aktif, AI akan membalas pelanggan di nomor ini.</Typography>}
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
            <Button onClick={() => void goTo(4)} disabled={activating}>Kembali</Button>
            {agent?.ai_enabled ? <Button onClick={props.onDone} variant="contained">Selesai</Button> :
              <Button variant="contained" onClick={() => void activate()} disabled={activating || !ready}>
                {activating ? 'Mengaktifkan…' : 'Aktifkan Asisten AI'}
              </Button>}
          </Stack>
        </Stack>}
      </Stack>}
    </Paper>
  );
}
