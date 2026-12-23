// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Alert, Box, Button, ButtonBase, Card, CircularProgress, Divider, Stack, Switch, Tab, Tabs, TextField, Typography, useMediaQuery } from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForwardRounded';
import GreetingIcon from '@mui/icons-material/WavingHandOutlined';
import ScheduleIcon from '@mui/icons-material/ScheduleOutlined';
import ManageIcon from '@mui/icons-material/ManageAccountsOutlined';
import CheckIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import DeleteIcon from '@mui/icons-material/DeleteOutlineRounded';
import type { Agent } from '../../types';
import { swalToast } from '../../services/swal';
import PageHeader from '../PageHeader';
import WorkspaceIllustration from '../common/WorkspaceIllustration';

export type SettingsPage = 'greeting' | 'hours' | 'number-settings';
type Automation = {
  greeting_enabled: boolean; greeting_message: string;
  business_hours_enabled: boolean; business_start: string; business_end: string; away_message: string;
};
type Props = {
  active: boolean;
  page: SettingsPage;
  agent: Agent;
  saving: boolean;
  deleting: boolean;
  onPageChange: (page: SettingsPage) => void;
  onDelete: () => void;
  onNavigate: (target: string) => void;
  onSave: (changes: Partial<Automation>) => Promise<void>;
};

const links = [
  ['numbers', 'Nomor WhatsApp', 'Pindah nomor, ubah nama, atau tambahkan nomor CS.'],
  ['agent-ai', 'Asisten AI', 'Atur profil, instruksi, dan gaya bahasa.'],
  ['knowledge', 'Pengetahuan AI', 'Tambahkan informasi bisnis untuk jawaban AI.'],
  ['team', 'Pengguna CS', 'Kelola anggota tim dan hak akses nomor.'],
  ['ai-model', 'AI & Model', 'Pilih penyedia AI dan model untuk ruang kerja.'],
  ['api', 'Integrasi API', 'Kelola API key dan notifikasi webhook.'],
];

function defaults(agent: Agent): Automation {
  return {
    greeting_enabled: !!agent.greeting_enabled, greeting_message: agent.greeting_message ?? '',
    business_hours_enabled: !!agent.business_hours_enabled, business_start: agent.business_start || '08:00',
    business_end: agent.business_end || '21:00', away_message: agent.away_message ?? '',
  };
}

export default function NumberSettings(props: Props) {
  // Retain edits when switching between settings, numbers and other panels.
  // Untouched fields always follow the latest server values.
  const [drafts, setDrafts] = useState<Record<number, Partial<Automation>>>({});
  const mobile = useMediaQuery('(max-width: 599px)');
  if (!props.active) return null;
  const { agent, page, saving, onNavigate } = props;
  const original = defaults(agent);
  const edits = drafts[agent.id] || {};
  const form = { ...original, ...edits };
  const dirty = (key: keyof Automation) => form[key] !== original[key];
  const greetingDirty = dirty('greeting_enabled') || dirty('greeting_message');
  const hoursDirty = dirty('business_hours_enabled') || dirty('business_start') || dirty('business_end') || dirty('away_message');
  const changed = greetingDirty || hoursDirty;
  const hours = page === 'hours';
  const enabled = hours ? form.business_hours_enabled : form.greeting_enabled;
  const preview = hours ? form.away_message : form.greeting_message;
  const heading = hours ? 'Jam kerja' : 'Sapaan otomatis';
  const description = hours ? 'Di luar jam kerja, AI berhenti membalas. Anda dapat mengirim satu pesan otomatis kepada pelanggan.'
    : 'Sambut pelanggan dengan satu pesan saat mereka pertama kali menghubungi nomor ini.';
  const missingGreeting = greetingDirty && form.greeting_enabled && !form.greeting_message.trim();
  const invalidTime = hoursDirty && form.business_hours_enabled && (!form.business_start || !form.business_end || form.business_start === form.business_end);
  const change = (values: Partial<Automation>) => setDrafts(all => ({ ...all, [agent.id]: { ...all[agent.id], ...values } }));
  const reset = () => setDrafts(all => ({ ...all, [agent.id]: {} }));
  const save = async () => {
    if (!changed || saving || missingGreeting || invalidTime) return;
    const patch = Object.fromEntries(Object.entries(edits).filter(([key]) => dirty(key as keyof Automation)));
    if (hoursDirty && form.business_hours_enabled) {
      // Legacy numbers can have empty times. Persist the displayed range
      // when enabling business hours for the first time.
      if (!agent.business_start) patch.business_start = form.business_start;
      if (!agent.business_end) patch.business_end = form.business_end;
    }
    try {
      await props.onSave(patch);
      reset();
      swalToast('Pengaturan ' + agent.name + ' disimpan.', 'success');
    } catch (error) {
      const detail = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      swalToast(detail || 'Pengaturan belum tersimpan. Coba lagi.', 'error');
    }
  };

  return <Box>
    <PageHeader title="Pengaturan" subtitle={<>Atur layanan untuk <strong>{agent.name}</strong>{agent.number ? ' · +' + agent.number.replace(/^\+/, '') : ''}</>}
      action={!mobile && <Button variant="outlined" startIcon={<ManageIcon />} onClick={() => onNavigate('numbers')}>Kelola nomor</Button>} />
    <Tabs value={page} onChange={(_, next: SettingsPage) => props.onPageChange(next)} aria-label="Pengaturan nomor"
      variant={mobile ? 'fullWidth' : 'standard'} sx={{ '& .MuiTab-root': { minWidth: 0, px: { xs: .5, sm: 2 } } }}>
      <Tab value="greeting" aria-label="Sapaan otomatis" label={(mobile ? 'Sapaan' : 'Sapaan otomatis') + (greetingDirty ? ' •' : '')} />
      <Tab value="hours" aria-label="Jam kerja" label={'Jam kerja' + (hoursDirty ? ' •' : '')} />
      <Tab value="number-settings" aria-label="Nomor & akses" label={mobile ? 'Nomor' : 'Nomor & akses'} />
    </Tabs>
    <Box key={page} className="workspace-enter" sx={{ pt: 3 }}>
      {page !== 'number-settings' ? <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1.5fr) minmax(250px,1fr)' }, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" sx={{ gap: 2, alignItems: 'center', mb: 1.25 }}>
            <Box sx={{ display: 'grid', placeItems: 'center', borderRadius: '50%', width: 44, height: 44, bgcolor: 'action.selected', color: 'primary.main' }}>
              {hours ? <ScheduleIcon /> : <GreetingIcon />}
            </Box>
            <Typography component="h2" sx={{ flex: 1, fontSize: 20 }}>{heading}</Typography>
            <Switch checked={enabled} disabled={saving} slotProps={{ input: { 'aria-label': hours ? 'Batasi jam kerja' : 'Aktifkan sapaan otomatis' } }}
              onChange={e => change(hours ? { business_hours_enabled: e.target.checked } : { greeting_enabled: e.target.checked })} />
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>{description}</Typography>
          {hours && <>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,145px),1fr))', gap: 2 }}>
              <TextField type="time" label="Mulai" value={form.business_start} disabled={!enabled || saving} error={invalidTime}
                onChange={e => change({ business_start: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField type="time" label="Selesai" value={form.business_end} disabled={!enabled || saving} error={invalidTime}
                onChange={e => change({ business_end: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            </Box>
            <Typography variant="caption" color={invalidTime ? 'error.main' : 'text.secondary'} sx={{ display: 'block', mt: .75, mb: 3 }}>
              {invalidTime ? 'Isi waktu mulai dan selesai yang berbeda.' : !enabled ? 'Layanan tersedia sepanjang hari.' :
                form.business_end < form.business_start ? 'Berlaku hingga hari berikutnya, mengikuti waktu server.' : 'Berlaku setiap hari, mengikuti waktu server.'}
            </Typography>
          </>}
          <TextField fullWidth multiline minRows={4} maxRows={9} disabled={!enabled || saving}
            label={hours ? 'Pesan di luar jam kerja' : 'Pesan sapaan'} value={preview}
            error={!hours && missingGreeting} helperText={!hours && missingGreeting ? 'Isi pesan sapaan atau nonaktifkan fitur ini.' : ''}
            onChange={e => change(hours ? { away_message: e.target.value } : { greeting_message: e.target.value })}
            placeholder={hours ? 'Kami akan membalas saat jam kerja dimulai.' : 'Halo, ada yang bisa kami bantu?'} />
          <Button sx={{ mt: 1, ml: -1 }} size="small" onClick={() => onNavigate('auto-reply')} endIcon={<ArrowForwardIcon />}>Atur balasan berdasarkan kata kunci</Button>
        </Box>
        <Box sx={{ borderRadius: '20px', bgcolor: 'var(--color-surface-muted)', p: 2.5, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 500 }}>Pratinjau pesan</Typography>
          <Typography variant="caption">{hours && enabled ? 'Di luar ' + form.business_start + ' – ' + form.business_end : heading}</Typography>
          {enabled && preview.trim() ? <Box key={heading} className="workspace-enter" sx={{ mt: 3, py: 1.75, px: 2, ml: 2,
            borderRadius: '18px 18px 4px 18px', bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
            {preview}
          </Box> : <Box sx={{ textAlign: 'center', my: 1.5 }}>
            <WorkspaceIllustration kind={hours ? 'schedule' : 'message'} size={144} />
            <Typography variant="body2" color="text.secondary">{enabled ? 'Isi pesan untuk melihat pratinjau.' : heading + ' belum diaktifkan.'}</Typography>
          </Box>}
        </Box>
      </Box> : <Stack spacing={2}>
        <Card>{links.map(([id, title, detail], index) =>
          <ButtonBase key={id} onClick={() => onNavigate(id)} sx={{ px: 2.5, py: 2, width: '100%', justifyContent: 'space-between', gap: 2, textAlign: 'left',
            borderTop: index ? '1px solid' : 0, borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' } }}>
            <Box><Typography sx={{ fontWeight: 500 }}>{title}</Typography><Typography variant="body2" color="text.secondary">{detail}</Typography></Box>
            <ArrowForwardIcon color="action" fontSize="small" />
          </ButtonBase>)}</Card>
        <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between', p: 2, gap: 2 }}>
          <Box><Typography sx={{ fontWeight: 500 }}>Hapus nomor</Typography><Typography variant="body2" color="text.secondary">Menghapus nomor dan data layanannya secara permanen.</Typography></Box>
          <Button color="error" variant="outlined" startIcon={<DeleteIcon />} disabled={props.deleting} onClick={props.onDelete}>Hapus nomor ini</Button>
        </Stack>
      </Stack>}
    </Box>
    {changed && ((missingGreeting && hours) || (invalidTime && !hours) || page === 'number-settings') &&
      <Alert severity="info" sx={{ mt: 2 }}>Periksa tab bertanda titik sebelum menyimpan pengaturan.</Alert>}
    {(changed || page !== 'number-settings') && <Box sx={{ position: { xs: 'static', md: 'sticky' }, bottom: 0, bgcolor: 'background.paper', mt: 3, zIndex: 2 }}>
      <Divider />
      <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ alignItems: { sm: 'center' }, py: 2, gap: 1.5 }}>
        <Typography role="status" variant="body2" color={changed ? 'warning.main' : 'text.secondary'} sx={{ flex: 1, display: 'flex', gap: .75, alignItems: 'center' }}>
          {!changed && <CheckIcon fontSize="small" color="success" />}
          {saving ? 'Menyimpan…' : changed ? 'Ada perubahan yang belum disimpan' : 'Semua perubahan tersimpan'}
        </Typography>
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
          {changed && <Button onClick={reset} disabled={saving}>Batal</Button>}
          <Button variant="contained" disabled={!changed || saving || invalidTime || missingGreeting} onClick={save}
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : undefined}>Simpan perubahan</Button>
        </Stack>
      </Stack>
    </Box>}
  </Box>;
}
