// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, FormControl, InputLabel, LinearProgress, Link, MenuItem, Paper, Select, Stack, Step, StepLabel, Stepper, TextField, Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import QrCodeIcon from '@mui/icons-material/QrCode';
import SendIcon from '@mui/icons-material/Send';
import { useBulkReviewKnowledge, useCreateAgent, useSetupWizard, useTestChat } from '../hooks';
import type { Agent, KnowledgeItem } from '../types';
import { swalToast } from '../services/swal';
import api from '../services/api';
import DeepSeekConfigFields from './DeepSeekConfigFields';
import AIModelSelect from './AIModelSelect';

type AIConfig = {
  ai_provider: 'openrouter' | 'deepseek' | 'codingportal' | 'custom'; api_key: string; api_model: string;
  custom_api_key: string; custom_model: string; codingportal_api_key: string; codingportal_model: string; deepseek_api_key: string; deepseek_model: string; vision_model: string; embedding_model: string;
};
const emptyAIConfig: AIConfig = { ai_provider: 'openrouter', api_key: '', api_model: '', custom_api_key: '', custom_model: '', codingportal_api_key: '', codingportal_model: '', deepseek_api_key: '', deepseek_model: '', vision_model: '', embedding_model: '' };

type Props = {
  agent?: Agent;
  agentId: number;
  agentsLoaded: boolean;
  connectionStatus: string;
  waNumber: string;
  knowledge: KnowledgeItem[];
  onAgentCreated: (id: number) => void;
  onConnect: () => void;
  onSaveProgress: (step: number, completed?: boolean) => Promise<void>;
  onActivate: () => Promise<boolean>;
  onDone: () => void;
  onSkip: () => void;
};

const STEP_LABELS = ['Sambungkan WhatsApp', 'Hubungkan AI', 'Ceritakan bisnis', 'Coba chat', 'Aktifkan'];

export default function SetupWizard(props: Props) {
  const { agent, agentId, connectionStatus, knowledge } = props;
  const savedStep = Math.min(Math.max(agent?.onboarding_step || 1, 1), 5);
  const [step, setStep] = useState(savedStep);
  const [csName, setCsName] = useState('');
  const [bizName, setBizName] = useState('');
  const [products, setProducts] = useState('');
  const [extra, setExtra] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [msgs, setMsgs] = useState<{ role: 'user' | 'bot'; text: string }[]>([]);
  const [answered, setAnswered] = useState(false);
  const [handedOff, setHandedOff] = useState(false);
  const [activating, setActivating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [aiConfig, setAiConfig] = useState<AIConfig>(emptyAIConfig);
  const [aiSaved, setAiSaved] = useState<AIConfig | null>(null);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiError, setAiError] = useState('');

  const createAgent = useCreateAgent();
  const setupWizard = useSetupWizard(agentId);
  const bulkReview = useBulkReviewKnowledge(agentId);
  const testChat = useTestChat(agentId);

  const connected = connectionStatus === 'connected';
  const drafts = useMemo(() => knowledge.filter(k => k.review_status === 'draft'), [knowledge]);
  const published = useMemo(() => knowledge.filter(k => k.active !== false && (!k.review_status || k.review_status === 'published')), [knowledge]);

  useEffect(() => { setStep(savedStep); }, [agentId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (connected && step === 1 && agentId) void goTo(2); }, [connected]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadAIConfig = async () => {
    try {
      const { data } = await api.get<AIConfig>('/settings/api-config');
      const config = { ...emptyAIConfig, ...data, ai_provider: data.ai_provider === 'custom' ? 'custom' as const : data.ai_provider === 'codingportal' ? 'codingportal' as const : data.ai_provider === 'deepseek' ? 'deepseek' as const : 'openrouter' as const };
      setAiConfig(config); setAiSaved(config); setAiError('');
    } catch {
      setAiError('Pengaturan AI belum dapat dimuat. Coba lagi, atau atur lewat menu AI & Model.');
    }
  };
  useEffect(() => { if (step >= 2 && !aiSaved) void loadAIConfig(); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const aiProvider = aiConfig.ai_provider;
  const aiKey = aiProvider === 'custom' ? aiConfig.custom_api_key : aiProvider === 'codingportal' ? aiConfig.codingportal_api_key : aiProvider === 'deepseek' ? aiConfig.deepseek_api_key : aiConfig.api_key;
  const aiModel = aiProvider === 'custom' ? aiConfig.custom_model : aiProvider === 'codingportal' ? aiConfig.codingportal_model : aiProvider === 'deepseek' ? aiConfig.deepseek_model : aiConfig.api_model;
  const aiConfigured = !!aiSaved && aiSaved.ai_provider === aiProvider && !!(aiProvider === 'custom' ? aiSaved.custom_api_key : aiProvider === 'codingportal' ? aiSaved.codingportal_api_key : aiProvider === 'deepseek' ? aiSaved.deepseek_api_key : aiSaved.api_key)
    && !!(aiProvider === 'custom' ? aiSaved.custom_model : aiProvider === 'codingportal' ? aiSaved.codingportal_model : aiProvider === 'deepseek' ? aiSaved.deepseek_model : aiSaved.api_model);

  const saveAIConfig = async () => {
    if (!aiKey.trim() || !aiModel.trim()) { setAiError('Isi API key dan pilih model dulu ya.'); return; }
    setAiSaving(true); setAiError('');
    try {
      const body = Object.fromEntries(Object.entries(aiConfig).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v && !v.includes('*')));
      await api.put('/settings/api-config', body);
      await loadAIConfig();
      swalToast('Model AI tersambung. Lanjut ceritakan bisnismu.', 'success');
      void goTo(3);
    } catch (e: unknown) {
      setAiError((e as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Konfigurasi AI belum tersimpan.');
    } finally { setAiSaving(false); }
  };

  const goTo = async (next: number) => {
    setStep(next);
    if (agentId) {
      try { await props.onSaveProgress(next); } catch { /* posisi lokal tetap lanjut */ }
    }
  };

  const createNumber = async () => {
    const name = csName.trim();
    if (!name) { setCreateError('Nama CS wajib diisi. Contoh: CS Toko Berkah'); return; }
    setCreateError('');
    try {
      const r = await createAgent.mutateAsync({ name, tone: 'ramah' });
      props.onAgentCreated(r.data.id);
      swalToast('Nomor dibuat. Sekarang scan QR WhatsApp-nya.', 'success');
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Gagal membuat nomor.';
      setCreateError(msg);
    }
  };

  const generateBusiness = async () => {
    if (!bizName.trim() || !products.trim()) {
      swalToast('Isi nama bisnis dan produk atau layanan dulu ya.', 'warning');
      return;
    }
    try {
      const res = await setupWizard.mutateAsync({
        biz_name: bizName.trim(),
        biz_type: '',
        products: products.trim(),
        price_range: '', order_flow: '', payment: '', shipping: '', location: '', hours: '',
        policies: extra.trim(),
        cs_name: agent?.name || csName.trim(),
      });
      swalToast(`${res.knowledge} bahan jawaban dibuat. Terbitkan untuk lanjut coba chat.`, 'success');
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Belum bisa membuat bahan jawaban.';
      swalToast(msg, 'error');
    }
  };

  const publishAndContinue = async () => {
    if (drafts.length === 0) { void goTo(4); return; }
    try {
      await bulkReview.mutateAsync({ action: 'publish', ids: drafts.map(d => d.id) });
      swalToast('Bahan jawaban diterbitkan. Sekarang coba chat dulu.', 'success');
      void goTo(4);
    } catch {
      swalToast('Belum bisa menerbitkan bahan. Coba lagi.', 'error');
    }
  };

  const sendTest = async (preset?: string) => {
    const text = (preset ?? chatInput).trim();
    if (!text || testChat.isPending || !agentId) return;
    const history = msgs.map(m => ({ role: m.role, text: m.text }));
    setMsgs(cur => [...cur, { role: 'user', text }]);
    setChatInput('');
    try {
      const res = await testChat.mutateAsync({ message: text, history });
      setMsgs(cur => [...cur, { role: 'bot', text: res.reply || '(tidak ada jawaban)' }]);
      if (res.escalate) setHandedOff(true); else setAnswered(true);
    } catch {
      setMsgs(cur => [...cur, { role: 'bot', text: 'Uji chat belum berhasil. Periksa kunci AI di menu AI & Model, lalu coba lagi.' }]);
    }
  };

  const activate = async () => {
    setActivating(true);
    try {
      const ok = await props.onActivate();
      if (ok) {
        await props.onSaveProgress(5, true);
        swalToast('Asisten AI aktif. ChatLoop siap dipakai.', 'success');
        props.onDone();
      }
    } finally { setActivating(false); }
  };

  const progress = Math.round((((step - 1) + (step === 5 && agent?.ai_enabled ? 1 : 0)) / 5) * 100);

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, mb: 2.5, borderRadius: '8px' }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 2 }}>
        <Box>
          <Typography component="h2" sx={{ fontWeight: 700, fontSize: 20 }}>Mulai pakai ChatLoop</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>Lima langkah. Sekitar lima menit. Kamu bisa berhenti dan lanjut lagi kapan saja.</Typography>
        </Box>
        <Button color="inherit" size="small" onClick={props.onSkip}>Lewati dulu</Button>
      </Stack>
      <LinearProgress variant="determinate" value={progress} sx={{ mt: 2, borderRadius: '4px' }} />
      <Stepper activeStep={step - 1} alternativeLabel sx={{ mt: 2.5, display: { xs: 'none', sm: 'flex' } }}>
        {STEP_LABELS.map(label => <Step key={label}><StepLabel>{label}</StepLabel></Step>)}
      </Stepper>
      <Typography sx={{ mt: 1.5, fontWeight: 700, display: { sm: 'none' } }}>Langkah {step} dari 5: {STEP_LABELS[step - 1]}</Typography>

      {step === 1 && (
        <Box sx={{ mt: 3 }}>
          {!props.agentsLoaded ? <CircularProgress size={24} /> : !agentId ? (
            <Stack spacing={2} sx={{ maxWidth: 480 }}>
              <Typography variant="body2">Pertama, buat nama untuk nomor ini. Contoh: nama toko kamu atau nama CS.</Typography>
              <TextField label="Nama CS / toko" value={csName} onChange={e => setCsName(e.target.value)} error={!!createError} helperText={createError} fullWidth />
              <Button variant="contained" onClick={() => void createNumber()} disabled={createAgent.isPending} sx={{ borderRadius: '8px', alignSelf: 'flex-start' }}>
                {createAgent.isPending ? 'Membuat...' : 'Buat nomor dan lanjut'}
              </Button>
            </Stack>
          ) : connected ? (
            <Stack spacing={2}>
              <Alert severity="success" icon={<CheckCircleIcon />}>WhatsApp tersambung{props.waNumber ? ` di nomor +${props.waNumber.replace(/^\+/, '')}` : ''}.</Alert>
              <Button variant="contained" onClick={() => void goTo(2)} sx={{ borderRadius: '8px', alignSelf: 'flex-start' }}>Lanjut hubungkan AI</Button>
            </Stack>
          ) : (
            <Stack spacing={2}>
              <Typography variant="body2">Scan kode QR dengan WhatsApp di HP kamu. Di HP buka WhatsApp, ketuk Perangkat tertaut, lalu Tautkan perangkat.</Typography>
              <Button variant="contained" startIcon={<QrCodeIcon />} onClick={props.onConnect} sx={{ borderRadius: '8px', alignSelf: 'flex-start' }}>Tampilkan kode QR</Button>
              <Typography variant="caption" color="text.secondary">Sudah scan? Halaman ini lanjut sendiri begitu tersambung.</Typography>
            </Stack>
          )}
        </Box>
      )}

      {step === 2 && (
        <Box sx={{ mt: 3 }}>
          <Stack spacing={2} sx={{ maxWidth: 640 }}>
            <Typography variant="body2">AI butuh otak dulu sebelum bisa diajarin bisnismu. Pilih penyedia, tempel API key kamu, lalu pilih modelnya. Biaya pemakaian dibayar langsung ke penyedia ini.</Typography>
            {aiConfigured && <Alert severity="success" icon={<CheckCircleIcon />}>Model AI sudah tersambung ({aiProvider === 'custom' ? 'Custom AI' : aiProvider === 'codingportal' ? 'Coding Portal' : aiProvider === 'deepseek' ? 'DeepSeek' : 'OpenRouter'}). Kamu bisa langsung lanjut.</Alert>}
            {aiError && <Alert severity="warning" action={<Button color="inherit" size="small" onClick={() => void loadAIConfig()}>Coba lagi</Button>}>{aiError}</Alert>}
            <FormControl fullWidth>
              <InputLabel id="wizard-provider-label">Penyedia AI</InputLabel>
              <Select labelId="wizard-provider-label" label="Penyedia AI" value={aiProvider} onChange={e => setAiConfig(c => ({ ...c, ai_provider: e.target.value as AIConfig['ai_provider'] }))}>
                <MenuItem value="custom">Custom AI (server)</MenuItem><MenuItem value="codingportal">Coding Portal</MenuItem><MenuItem value="deepseek">DeepSeek — lebih murah, disarankan</MenuItem>
                <MenuItem value="openrouter">OpenRouter — banyak pilihan model</MenuItem>
              </Select>
            </FormControl>
            {aiProvider === 'custom' ? <Stack spacing={2}><TextField label="API key Custom AI" type="password" value={aiConfig.custom_api_key} onChange={e => setAiConfig(c => ({...c, custom_api_key:e.target.value}))} /><AIModelSelect label="Model Custom AI" provider="custom" apiKey={aiConfig.custom_api_key} model={aiConfig.custom_model} onModel={v => setAiConfig(c => ({...c,custom_model:v}))} enabled={!!aiConfig.custom_api_key.trim()} /><TextField label="ID model manual" value={aiConfig.custom_model} onChange={e => setAiConfig(c => ({...c,custom_model:e.target.value}))} /></Stack> : aiProvider === 'codingportal' ? <Stack spacing={2}><TextField label="API key Coding Portal" type="password" value={aiConfig.codingportal_api_key} onChange={e => setAiConfig(c => ({...c, codingportal_api_key:e.target.value}))} /><AIModelSelect label="Model Coding Portal" provider="codingportal" apiKey={aiConfig.codingportal_api_key} model={aiConfig.codingportal_model} onModel={v => setAiConfig(c => ({...c,codingportal_model:v}))} enabled={!!aiConfig.codingportal_api_key.trim()} /><TextField label="ID model manual" value={aiConfig.codingportal_model} onChange={e => setAiConfig(c => ({...c,codingportal_model:e.target.value}))} /></Stack> : aiProvider === 'deepseek' ? (
              <Stack spacing={2.5}>
                <Alert severity="info">
                  Belum punya token DeepSeek? Buka <Link href="https://platform.deepseek.com/top_up" target="_blank" rel="noopener noreferrer">platform DeepSeek</Link>, pilih menu <strong>Top Up</strong> dan isi saldo dulu. Setelah itu buka menu <strong>API Keys</strong>, buat token baru, salin, lalu tempel di bawah ini.
                </Alert>
                <DeepSeekConfigFields apiKey={aiConfig.deepseek_api_key} model={aiConfig.deepseek_model} onKey={v => setAiConfig(c => ({ ...c, deepseek_api_key: v }))} onModel={v => setAiConfig(c => ({ ...c, deepseek_model: v }))} />
              </Stack>
            ) : (
              <Stack spacing={2.5}>
                <TextField label="API key OpenRouter" type="password" fullWidth autoComplete="new-password" value={aiConfig.api_key} onChange={e => setAiConfig(c => ({ ...c, api_key: e.target.value }))} placeholder="sk-or-…" helperText={aiConfig.api_key.includes('*') ? 'Key sudah tersimpan dan disamarkan.' : 'Dapatkan key di akun OpenRouter kamu.'} />
                <AIModelSelect label="Model chat OpenRouter" apiKey={aiConfig.api_key} model={aiConfig.api_model} onModel={v => setAiConfig(c => ({ ...c, api_model: v }))} enabled={!!aiConfig.api_key.trim()} helperText="Satu model untuk membalas chat dan menyusun bahan bisnis." />
              </Stack>
            )}
            <Typography variant="caption" color="text.secondary">API key disimpan terenkripsi di server kamu. Langkah ini sama dengan menu AI &amp; Model, cukup diisi sekali untuk semua nomor.</Typography>
            <Stack direction="row" spacing={1}>
              <Button onClick={() => void goTo(1)}>Kembali</Button>
              {aiConfigured ? (
                <Button variant="contained" onClick={() => void goTo(3)} sx={{ borderRadius: '8px' }}>Lanjut ceritakan bisnis</Button>
              ) : (
                <Button variant="contained" onClick={() => void saveAIConfig()} disabled={aiSaving || !aiKey.trim() || !aiModel.trim()} sx={{ borderRadius: '8px' }}>{aiSaving ? 'Menyimpan...' : 'Simpan dan lanjut'}</Button>
              )}
            </Stack>
          </Stack>
        </Box>
      )}

      {step === 3 && (
        <Box sx={{ mt: 3 }}>
          <Stack spacing={2} sx={{ maxWidth: 640 }}>
            <Typography variant="body2">Tulis dengan bahasa biasa. ChatLoop akan mengubahnya jadi bahan jawaban AI untukmu.</Typography>
            {!aiConfigured && <Alert severity="warning">Model AI belum tersambung. Bahan tetap bisa dibuat sederhana, tapi coba chat nanti akan gagal. <Button color="inherit" size="small" onClick={() => void goTo(2)}>Hubungkan dulu</Button></Alert>}
            <TextField label="Nama bisnis" placeholder="Contoh: Toko Berkah" value={bizName} onChange={e => setBizName(e.target.value)} fullWidth required />
            <TextField label="Jualan apa? Tulis produk, harga, dan cara order" placeholder={'Contoh:\nKopi bubuk 250 gram Rp45.000. Order lewat chat ini, bayar transfer BCA, kirim besok pakai J&T.'} value={products} onChange={e => setProducts(e.target.value)} fullWidth required multiline minRows={4} />
            <TextField label="Aturan penting (boleh kosong)" placeholder="Contoh: Tidak bisa COD. Retur hanya jika barang rusak." value={extra} onChange={e => setExtra(e.target.value)} fullWidth multiline minRows={2} />
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
              <Button variant="contained" onClick={() => void generateBusiness()} disabled={setupWizard.isPending || !agentId} sx={{ borderRadius: '8px' }}>
                {setupWizard.isPending ? 'Sedang dibuat...' : 'Buat bahan jawaban'}
              </Button>
              <Button onClick={() => void goTo(2)}>Kembali</Button>
            </Stack>
            {published.length > 0 && <Alert severity="success">{published.length} bahan jawaban sudah aktif.</Alert>}
            {drafts.length > 0 && (
              <Alert severity="info" action={<Button color="inherit" size="small" onClick={() => void publishAndContinue()} disabled={bulkReview.isPending}>{bulkReview.isPending ? 'Menerbitkan...' : 'Terbitkan semua'}</Button>}>
                {drafts.length} bahan baru menunggu diterbitkan. Terbitkan agar bisa dicoba di langkah berikut.
              </Alert>
            )}
            {published.length > 0 && drafts.length === 0 && (
              <Button variant="contained" onClick={() => void goTo(4)} sx={{ borderRadius: '8px', alignSelf: 'flex-start' }}>Lanjut coba chat</Button>
            )}
          </Stack>
        </Box>
      )}

      {step === 4 && (
        <Box sx={{ mt: 3 }}>
          <Stack spacing={2} sx={{ maxWidth: 640 }}>
            <Typography variant="body2">Coba tanya seperti pelanggan. AI harus menjawab dari bahan bisnis kamu, bukan mengarang.</Typography>
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
              <Chip label="Tanya harga produkmu" onClick={() => void sendTest('Harganya berapa, Kak?')} clickable />
              <Chip label="Minta bicara dengan CS" onClick={() => void sendTest('Saya mau bicara dengan CS manusia ya')} clickable color={handedOff ? 'success' : 'default'} />
            </Stack>
            <Paper variant="outlined" sx={{ p: 2, minHeight: 140, borderRadius: '8px' }}>
              {msgs.length === 0 ? <Typography color="text.secondary" variant="body2">Belum ada percakapan uji. Klik salah satu contoh di atas, atau tulis pertanyaanmu sendiri di bawah.</Typography> :
                <Stack spacing={1.5}>{msgs.map((m, i) => (
                  <Box key={i} sx={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '85%', bgcolor: m.role === 'user' ? 'primary.main' : 'action.hover', color: m.role === 'user' ? 'primary.contrastText' : 'text.primary', px: 1.5, py: 1, borderRadius: '8px' }}>
                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{m.text}</Typography>
                  </Box>))}
                </Stack>}
              {testChat.isPending && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>AI sedang menjawab...</Typography>}
            </Paper>
            <Stack direction="row" spacing={1}>
              <TextField size="small" fullWidth placeholder="Tulis pertanyaan sebagai pelanggan..." value={chatInput} onChange={e => setChatInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void sendTest(); }} />
              <Button variant="contained" endIcon={<SendIcon />} onClick={() => void sendTest()} disabled={testChat.isPending} sx={{ borderRadius: '8px' }}>Kirim</Button>
            </Stack>
            <Stack direction="row" spacing={2}>
              <Typography variant="caption" color={answered ? 'success.main' : 'text.secondary'}>{answered ? 'Sudah dijawab AI' : 'Belum uji jawaban'}</Typography>
              <Typography variant="caption" color={handedOff ? 'success.main' : 'text.secondary'}>{handedOff ? 'Sudah uji alihkan ke CS' : 'Belum uji alihkan ke CS'}</Typography>
            </Stack>
            <Stack direction="row" spacing={1}>
              <Button onClick={() => void goTo(3)}>Kembali perbaiki bahan</Button>
              <Button variant="contained" disabled={!answered || !handedOff} onClick={() => void goTo(5)} sx={{ borderRadius: '8px' }}>Lanjut aktifkan</Button>
            </Stack>
            {(!answered || !handedOff) && <Typography variant="caption" color="text.secondary">Aktifkan baru bisa setelah dua uji di atas berhasil. Ini mencegah AI hidup sebelum siap.</Typography>}
          </Stack>
        </Box>
      )}

      {step === 5 && (
        <Box sx={{ mt: 3 }}>
          <Stack spacing={2} sx={{ maxWidth: 640 }}>
            <Typography variant="body2">Periksa sekali lagi sebelum AI menjawab pelanggan betulan.</Typography>
            <Stack spacing={1}>
              <Typography variant="body2">{connected ? '✓' : '○'} WhatsApp tersambung{props.waNumber ? ` (+${props.waNumber.replace(/^\+/, '')})` : ''}</Typography>
              <Typography variant="body2">{published.length > 0 ? '✓' : '○'} {published.length} bahan jawaban aktif</Typography>
              <Typography variant="body2">{answered ? '✓' : '○'} Uji jawaban berhasil</Typography>
              <Typography variant="body2">{handedOff ? '✓' : '○'} Uji alihkan ke CS berhasil</Typography>
            </Stack>
            <Stack direction="row" spacing={1}>
              <Button onClick={() => void goTo(4)}>Kembali</Button>
              <Button variant="contained" onClick={() => void activate()} disabled={activating || !connected || published.length === 0 || !answered || !handedOff} sx={{ borderRadius: '8px' }}>
                {activating ? 'Mengaktifkan...' : 'Aktifkan Asisten AI'}
              </Button>
            </Stack>
          </Stack>
        </Box>
      )}
    </Paper>
  );
}
