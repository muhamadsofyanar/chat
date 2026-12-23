// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { isAxiosError } from 'axios';
import { Alert, Box, Button, Divider, FormControlLabel, Grid, IconButton, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutlineRounded';
import ServiceIcon from '@mui/icons-material/AssignmentOutlined';
import { useSaveAIForm } from '../../hooks';
import { swalToast } from '../../services/swal';
import type { AIForm, AIFormStepConfig, AIFormStepType } from '../../types';
import AccountDialog from '../common/AccountDialog';

const defaultAIFormSteps = (): AIFormStepConfig[] => [
  { key: 'name', summary_label: 'Nama lengkap', label: 'Boleh dibantu nama lengkapnya?', type: 'text', required: true },
  { key: 'need', summary_label: 'Kebutuhan', label: 'Kebutuhan atau kendalanya apa?', type: 'text', required: true },
  { key: 'schedule', summary_label: 'Jadwal', label: 'Kapan waktu yang diinginkan?', type: 'text', required: false },
  { key: 'note', summary_label: 'Catatan', label: 'Ada catatan tambahan? Ketik lewati jika tidak ada.', type: 'text', required: false },
];

const defaultAIFormSuccess = 'Terima kasih, kak. Permintaannya sudah saya catat dengan kode *{code}*.';

function parseAIFormJSON<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as T : fallback;
  } catch {
    return fallback;
  }
}

export default function AIServiceDialog({ agentId, editingAIForm, onDismiss }: {
  agentId: number; editingAIForm?: AIForm; onDismiss: () => void;
}) {
  const saveAIFormMut = useSaveAIForm(agentId);
  const [aiFormName, setAIFormName] = useState(editingAIForm?.name ?? '');
  const [aiFormGoal, setAIFormGoal] = useState(editingAIForm?.goal ?? '');
  const [aiFormHints, setAIFormHints] = useState(() => parseAIFormJSON<string[]>(editingAIForm?.intent_hints_json, []).join('\n'));
  const [aiFormSteps, setAIFormSteps] = useState(() => parseAIFormJSON<AIFormStepConfig[]>(editingAIForm?.steps_json, defaultAIFormSteps()));
  const [aiFormEnabled, setAIFormEnabled] = useState(editingAIForm?.enabled ?? false);
  const [aiFormHandoff, setAIFormHandoff] = useState(editingAIForm?.handoff ?? true);
  const [aiFormSuccess, setAIFormSuccess] = useState(editingAIForm?.success_message ?? defaultAIFormSuccess);
  const [aiFormErrors, setAIFormErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const updateAIFormStep = (index: number, patch: Partial<AIFormStepConfig>) => {
    setAIFormSteps(prev => prev.map((step, i) => i === index ? { ...step, ...patch } : step));
    setAIFormErrors(prev => ({ ...prev, steps: '' }));
  };
  const save = async () => {
    const e: Record<string, string> = {};
    if (!aiFormName.trim()) e.name = 'Isi nama layanan.';
    if (!aiFormGoal.trim()) e.goal = 'Jelaskan kapan layanan ini diperlukan.';
    if (aiFormSteps.some(step => !step.label.trim())) e.steps = 'Pertanyaan tidak boleh kosong';
    if (aiFormSteps.some(step => !step.summary_label?.trim() || Array.from(step.summary_label).length > 80)) e.steps = 'Isi nama data yang singkat, maksimal 80 karakter';
    if (aiFormSteps.some(step => {
      if (step.type !== 'select') return false;
      const options = (step.options || []).map(v => v.trim().toLowerCase());
      return options.length < 2 || options.length > 10 || options.includes('') || new Set(options).size !== options.length;
    })) {
      e.steps = 'Gunakan 2 sampai 10 opsi berbeda dan isi semua pilihan.';
    }
    if (aiFormHints.split('\n').filter(v => v.trim()).length > 20) e.hints = 'Gunakan maksimal 20 contoh kalimat.';
    setError('');
    setAIFormErrors(e);
    if (Object.keys(e).length > 0) return false;
    const normalizedSteps = aiFormSteps.map(step => ({
      ...step,
      key: step.key,
      label: step.label.trim(),
      summary_label: step.summary_label?.trim(),
      options: step.type === 'select' ? (step.options || []).map(o => o.trim()).filter(Boolean) : undefined,
    }));
    const hints = aiFormHints.split('\n').map(v => v.trim()).filter(Boolean);
    try {
      await saveAIFormMut.mutateAsync({
        id: editingAIForm?.id,
        name: aiFormName.trim(),
        goal: aiFormGoal.trim(),
        intent_hints_json: JSON.stringify(hints),
        steps_json: JSON.stringify(normalizedSteps),
        enabled: aiFormEnabled,
        handoff: aiFormHandoff,
        success_message: aiFormSuccess.trim(),
      });
      swalToast(aiFormEnabled ? 'Layanan aktif. Pengaturan disimpan.' : 'Layanan disimpan dalam keadaan nonaktif.', 'success');
      return true;
    } catch (cause) {
      setError((isAxiosError(cause) && cause.response?.data?.error) || 'Layanan belum bisa disimpan. Coba lagi.');
      return false;
    }
  };
  return <AccountDialog title={editingAIForm ? 'Edit layanan' : 'Tambah layanan'} width={770} fullScreenMobile
    icon={<ServiceIcon />} busy={saveAIFormMut.isPending} onSubmit={save} onDismiss={onDismiss}
    submitLabel={aiFormEnabled && !editingAIForm?.enabled ? 'Simpan & aktifkan' : editingAIForm ? 'Simpan perubahan' : 'Simpan layanan'}>
    <Stack component="fieldset" disabled={saveAIFormMut.isPending} sx={{ p: 0, m: 0, minWidth: 0, border: 0, gap: 2.5 }}>
      {!!error && <Alert severity="error" tabIndex={-1}>{error}</Alert>}
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 2, p: 2, borderRadius: '16px', bgcolor: 'var(--color-surface-muted)' }}>
        <Box>
          <Typography sx={{ fontWeight: 500 }}>Aktifkan layanan</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: .25 }}>
            {aiFormEnabled ? 'AI bisa memulai layanan ini jika balasan otomatis aktif dan pelanggan ingin melanjutkan.' :
              editingAIForm?.enabled ? 'Setelah disimpan, pengisian yang belum selesai dihentikan. Permintaan terkonfirmasi tetap tersimpan.' :
                'Nonaktif. Siapkan informasi dulu, lalu aktifkan jika sudah siap.'}
          </Typography>
        </Box>
        <Switch checked={aiFormEnabled} slotProps={{ input: { 'aria-label': 'Aktifkan layanan' } }} onChange={e => setAIFormEnabled(e.target.checked)} />
      </Stack>
      <TextField size="small" fullWidth label="Nama layanan" slotProps={{ htmlInput: { maxLength: 160 } }} placeholder="Booking konsultasi" value={aiFormName}
        onChange={e => { setAIFormName(e.target.value); if (aiFormErrors.name) setAIFormErrors(p => ({ ...p, name: '' })); }}
        error={!!aiFormErrors.name} helperText={aiFormErrors.name || 'Contoh nama yang dikenali pelanggan saat membuat permintaan.'} />
      <TextField size="small" fullWidth multiline rows={2} label="Tujuan layanan" placeholder="Mencatat jadwal saat pelanggan ingin memesan konsultasi."
        value={aiFormGoal}
        onChange={e => { setAIFormGoal(e.target.value); if (aiFormErrors.goal) setAIFormErrors(p => ({ ...p, goal: '' })); }}
        error={!!aiFormErrors.goal} helperText={aiFormErrors.goal || 'Jelaskan kapan AI perlu mencatat permintaan ini.'} />
      <TextField size="small" fullWidth multiline rows={3} label="Contoh kalimat pelanggan (opsional)"
        placeholder={'Saya mau konsultasi\nTolong jadwalkan konsultasi besok.'}
        value={aiFormHints}
        onChange={e => { setAIFormHints(e.target.value); if (aiFormErrors.hints) setAIFormErrors(p => ({ ...p, hints: '' })); }}
        error={!!aiFormErrors.hints} helperText={aiFormErrors.hints || 'Satu contoh per baris. Gunakan kalimat pelanggan yang sudah siap memesan.'} />

      <Box>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Data yang dibutuhkan</Typography>
          <Button size="small" variant="outlined" startIcon={<AddIcon />} disabled={aiFormSteps.length >= 12} onClick={() => setAIFormSteps(prev => [...prev, { key: `field_${Date.now()}`, summary_label: '', label: '', type: 'text', required: true }])}>Tambah</Button>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>AI hanya menanyakan informasi yang masih kurang. Pelanggan memeriksa ringkasan sebelum permintaan dicatat.</Typography>
        <Stack spacing={1.5}>
          {aiFormSteps.map((step, index) => (
            <Box key={step.key} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '16px', p: 1.75 }}>
              <Grid container spacing={1.5}>
                <Grid size={{ xs: 12, md: 4 }}>
                  <TextField size="small" fullWidth label={`Nama data ${index + 1}`} placeholder="Nama lengkap" value={step.summary_label || ''}
                    onChange={e => updateAIFormStep(index, { summary_label: e.target.value })} slotProps={{ htmlInput: { maxLength: 80 } }} />
                </Grid>
                <Grid size={{ xs: 12, md: 8 }}>
                  <TextField size="small" fullWidth label={`Contoh pertanyaan ${index + 1}`} placeholder="Boleh dibantu nama lengkapnya?" value={step.label} slotProps={{ htmlInput: { maxLength: 500 } }}
                    onChange={e => updateAIFormStep(index, { label: e.target.value })} />
                </Grid>
                <Grid size={{ xs: 12, md: 4 }}>
                  <TextField size="small" select fullWidth label="Tipe" value={step.type}
                    onChange={e => updateAIFormStep(index, { type: e.target.value as AIFormStepType, options: e.target.value === 'select' ? (step.options?.length ? step.options : ['Pilihan 1', 'Pilihan 2']) : undefined })}>
                    <MenuItem value="text">Teks</MenuItem>
                    <MenuItem value="number">Angka</MenuItem>
                    <MenuItem value="select">Pilihan</MenuItem>
                  </TextField>
                </Grid>
                <Grid size={{ xs: 12, md: 8 }}>
                  <Stack direction="row" sx={{ justifyContent: 'flex-end', alignItems: 'center', gap: 0.5 }}>
                    <FormControlLabel control={<Switch size="small" checked={step.required} onChange={e => updateAIFormStep(index, { required: e.target.checked })} />} label="Wajib" />
                    <IconButton size="small" color="error" aria-label={`Hapus data ${index + 1}`} disabled={aiFormSteps.length <= 1} onClick={() => setAIFormSteps(prev => prev.filter((_, i) => i !== index))}><DeleteIcon fontSize="small" /></IconButton>
                  </Stack>
                </Grid>
                {step.type === 'select' && (
                  <Grid size={{ xs: 12 }}>
                    <TextField size="small" fullWidth label="Opsi pilihan" value={(step.options || []).join(',')}
                      onChange={e => updateAIFormStep(index, { options: e.target.value.split(',') })}
                      placeholder="Ya, Tidak, Mungkin" />
                  </Grid>
                )}
              </Grid>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1.25 }}>
                Pratinjau ringkasan <Box component="span" sx={{ color: 'text.primary' }}>{step.summary_label?.trim() || 'Nama data'}: {step.type === 'number' ? '2' : step.type === 'select' ? (step.options?.[0] || 'Pilihan pelanggan') : 'Jawaban pelanggan'}</Box>
              </Typography>
            </Box>
          ))}
        </Stack>
        {aiFormErrors.steps && <Typography role="alert" tabIndex={-1} variant="caption" color="error" sx={{ display: 'block', mt: 0.5 }}>{aiFormErrors.steps}</Typography>}
      </Box>


      <Divider />
      <Typography sx={{ fontWeight: 500 }}>Setelah pelanggan mengonfirmasi</Typography>
      <FormControlLabel sx={{ m: 0 }} control={<Switch checked={aiFormHandoff} onChange={e => setAIFormHandoff(e.target.checked)} />}
        label="Teruskan permintaan ke Butuh CS" />
      <TextField size="small" fullWidth multiline minRows={2} label="Pesan setelah konfirmasi" value={aiFormSuccess}
        onChange={e => setAIFormSuccess(e.target.value)} placeholder={defaultAIFormSuccess}
        helperText="Gunakan {form} untuk nama layanan. Kode {code} akan ditambahkan otomatis jika belum ditulis." />
    </Stack>
  </AccountDialog>;
}
