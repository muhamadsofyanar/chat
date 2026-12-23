// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useMemo, useRef, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Checkbox, CircularProgress, Collapse, Divider,
  FormControlLabel, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery,
} from '@mui/material';
import BadgeIcon from '@mui/icons-material/BadgeOutlined';
import CheckIcon from '@mui/icons-material/CheckRounded';
import ExpandIcon from '@mui/icons-material/ExpandMoreRounded';
import LockIcon from '@mui/icons-material/LockOutlined';
import ManageIcon from '@mui/icons-material/ManageAccountsOutlined';
import PersonAddIcon from '@mui/icons-material/PersonAddAltOutlined';
import PhoneIcon from '@mui/icons-material/PhoneIphoneRounded';
import { isAxiosError } from 'axios';
import { useAgents, useSaveTeamUser } from '../../hooks';
import type { TeamUser } from '../../types';
import { newPasswordIssue, usernameIssue } from '../../services/accountFields';
import AccountAvatar from '../common/AccountAvatar';
import AccountDialog from '../common/AccountDialog';
import AccountPasswordField from '../common/AccountPasswordField';
import WorkspaceIllustration from '../common/WorkspaceIllustration';

function initialForm(user: TeamUser | null) {
  return {
    id: user?.id, name: user?.name || '', username: user?.username || '', password: '',
    active: user?.active ?? true, agent_ids: user?.agent_ids || [], create_agent: !user, agent_name: '',
    can_connect: user ? !!user.can_connect : true, can_manage_ai: user ? !!user.can_manage_ai : true,
  };
}

type ChoiceProps = {
  label: string; value: string; options: [string, string][]; disabled: boolean;
  onChoose: (value: string) => void;
};

function Choice({ label, value, options, disabled, onChoose }: ChoiceProps) {
  return <ToggleButtonGroup exclusive value={value} fullWidth aria-label={label} disabled={disabled}
    onChange={(_, next) => { if (next) onChoose(next); }} sx={{
      '& .MuiToggleButton-root': {
        flex: 1, minWidth: 0, gap: .5, minHeight: 44, px: .75, fontSize: { xs: 13, sm: 14 },
        lineHeight: 1.3, borderColor: theme => theme.palette.mode === 'dark' ? '#8e918f' : '#747775',
        '&.Mui-selected, &.Mui-selected:hover': { bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)' },
      },
      '& .MuiToggleButton-root:first-of-type': { borderRadius: '24px 0 0 24px' },
      '& .MuiToggleButton-root:last-of-type': { borderRadius: '0 24px 24px 0' },
    }}>
    {options.map(([id, text]) => <ToggleButton value={id} key={id}>
      {value === id && <CheckIcon sx={{ fontSize: 18 }} />}{text}
    </ToggleButton>)}
  </ToggleButtonGroup>;
}

interface Props {
  user: TeamUser | null;
  onDismiss: () => void;
  onSaved: (notice: string) => void;
}

export default function TeamUserDialog({ user, onDismiss, onSaved }: Props) {
  const [form, setForm] = useState(() => initialForm(user));
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(() => form.can_connect !== form.can_manage_ai);
  const permissions = useRef<HTMLDivElement>(null);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const saveUser = useSaveTeamUser();
  const busy = saveUser.isPending;
  const agentsQuery = useAgents();
  const agents = agentsQuery.data || [];
  const selected = useMemo(() => agentsQuery.data?.filter(agent => form.agent_ids.includes(agent.id)) || [],
    [agentsQuery.data, form.agent_ids]);
  const preset = form.can_connect && form.can_manage_ai ? 'independent'
    : !form.can_connect && !form.can_manage_ai ? 'inbox' : 'custom';
  const change = (value: Partial<typeof form>) => {
    setForm(current => ({ ...current, ...value }));
    setError('');
  };
  const nameIssue = !form.name.trim() ? 'Isi nama CS.' : '';
  const loginIssue = usernameIssue(form.username);
  const passwordIssue = !user || form.password ? newPasswordIssue(form.password) : '';
  const numberIssue = !form.create_agent && !selected.length ? 'Pilih minimal satu nomor WhatsApp.' : '';

  const submit = async () => {
    setSubmitted(true);
    setError('');
    if (nameIssue || loginIssue || passwordIssue || numberIssue) return false;
    try {
      await saveUser.mutateAsync({
        ...form, name: form.name.trim(), username: form.username.trim(), password: form.password || undefined,
        agent_name: form.create_agent ? form.agent_name.trim() : '',
        agent_ids: form.create_agent ? [] : selected.map(agent => agent.id),
      });
      onSaved(user ? 'Akses ' + form.name.trim() + ' diperbarui.'
        : 'Akun ' + form.name.trim() + ' dibuat. Bagikan link login dan akun kepada CS.'
          + (form.create_agent && form.can_connect ? ' CS bisa menautkan nomor di WhatsApp Saya.' : ''));
      return true;
    } catch (cause) {
      const detail = isAxiosError<{ error?: string }>(cause) && cause.response?.data?.error;
      setError(detail || 'Akun belum tersimpan. Coba lagi.');
      return false;
    }
  };

  return <AccountDialog title={user ? 'Kelola akses CS' : 'Tambah akun CS'} width={862} fullScreenMobile
    icon={user ? <ManageIcon /> : <PersonAddIcon />} busy={busy}
    disabled={!form.create_agent && (agentsQuery.isPending || agentsQuery.isError || !agents.length)}
    submitLabel={user ? 'Simpan akses' : 'Buat akun CS'} onDismiss={onDismiss} onSubmit={submit}>
    <Box>
      {error && <Alert tabIndex={-1} severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{
        display: 'grid', alignItems: 'start', gap: { xs: 2.5, md: 3.5 },
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1.15fr)' },
        '& h3': { fontSize: 16, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 1.25 },
        '& h3 svg': { color: 'text.secondary', fontSize: 21 },
      }}>
        <Stack component="section" spacing={2.25} sx={{ minWidth: 0, pt: { md: 2.5 } }}>
          <Typography component="h3"><BadgeIcon />Akun login</Typography>
          <TextField label="Nama CS" fullWidth autoFocus required disabled={busy}
            name="cs-name" autoComplete="off" value={form.name} onChange={e => change({ name: e.target.value })}
            error={submitted && !!nameIssue} helperText={submitted && nameIssue} />
          <TextField label="Username" fullWidth required disabled={busy} autoComplete="off" name="cs-username"
            value={form.username} onChange={e => change({ username: e.target.value })}
            slotProps={{ htmlInput: { autoCapitalize: 'none', spellCheck: false } }}
            error={submitted && !!loginIssue} helperText={submitted && loginIssue || '3–64 karakter, tanpa spasi.'} />
          <AccountPasswordField label={user ? 'Password baru' : 'Password'} required={!user} disabled={busy}
            value={form.password} onChange={password => change({ password })} error={submitted ? passwordIssue : ''}
            hint={user ? 'Kosongkan jika password tetap sama.' : 'Minimal 8 karakter.'} />
          <Box sx={{ display: { xs: 'none', md: 'block' } }}>
            {form.name.trim() || form.username.trim() ?
              <Stack key="preview" className="workspace-enter" spacing={1.25} sx={{ pt: 1.5 }}>
                <Typography variant="caption">Pratinjau akun</Typography>
                <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
                  <AccountAvatar small name={form.name.trim() || form.username} />
                  <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    <Typography variant="subtitle1">{form.name.trim() || 'Nama CS'}</Typography>
                    <Typography variant="body2" color="text.secondary">{form.username.trim() ? '@' + form.username.trim() : 'Username belum diisi'}</Typography>
                  </Box>
                </Stack>
              </Stack> :
              <Stack key="empty" direction="row" spacing={1.5} sx={{ alignItems: 'center', pt: 1 }}>
                <WorkspaceIllustration kind="people" size={106} />
                <Typography variant="body2" color="text.secondary">Setiap anggota tim masuk dengan akun sendiri.</Typography>
              </Stack>}
          </Box>
          {user && <FormControlLabel label="Akun aktif" labelPlacement="start" sx={{ ml: 0, justifyContent: 'space-between' }}
            control={<Switch checked={form.active} onChange={e => change({ active: e.target.checked })} disabled={busy} />} />}
        </Stack>

        <Stack component="section" spacing={2} sx={{ minWidth: 0, bgcolor: 'var(--color-surface-muted)', borderRadius: '20px', p: { xs: 1.75, sm: 2.5 } }}>
          <Typography component="h3"><PhoneIcon />Nomor WhatsApp</Typography>
          {!user && <Choice label="Pilihan nomor WhatsApp" value={form.create_agent ? 'new' : 'existing'}
            options={[[ 'new', 'Nomor baru' ], [ 'existing', 'Nomor yang ada' ]]}
            disabled={busy} onChoose={value => change({ create_agent: value === 'new' })} />}
          {form.create_agent ? <Box className="workspace-enter" key="new">
            <TextField fullWidth label="Nama nomor (opsional)" placeholder={form.name.trim() ? 'CS ' + form.name.trim() : 'CS Penjualan'}
              value={form.agent_name} disabled={busy} onChange={e => change({ agent_name: e.target.value })}
              helperText={form.can_connect ? 'CS menautkan WhatsApp setelah login.' : 'Admin perlu menautkan nomor ini sebelum CS mulai bekerja.'} />
          </Box> : <Box className="workspace-enter" key="existing">
            {agentsQuery.isError ? <Alert severity="error"
              action={<Button type="button" color="inherit" onClick={() => void agentsQuery.refetch()}>Coba lagi</Button>}>
              Daftar nomor belum bisa dimuat.
            </Alert> : agentsQuery.isPending ? <Stack direction="row" spacing={1} role="status" sx={{ alignItems: 'center' }}>
              <CircularProgress size={18} /><Typography>Memuat nomor…</Typography>
            </Stack> : !agents.length ? <Stack sx={{ alignItems: 'center', textAlign: 'center' }}>
              <WorkspaceIllustration kind="phone" size={108} />
              <Typography sx={{ fontWeight: 500 }}>Belum ada nomor</Typography>
              <Typography variant="caption">{user ? 'Tambahkan nomor di Kelola nomor sebelum mengatur akses.' : 'Pilih Nomor baru untuk menyiapkannya.'}</Typography>
            </Stack> : <Autocomplete multiple disableCloseOnSelect fullWidth options={agents} value={selected}
              disabled={busy} noOptionsText="Nomor tidak ditemukan" clearText="Hapus semua" openText="Pilih nomor" closeText="Tutup pilihan"
              getOptionLabel={agent => agent.name || 'Nomor ' + agent.id} getOptionKey={agent => agent.id}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              filterOptions={(options, state) => options.filter(a => [a.name, a.number].join(' ').toLowerCase().includes(state.inputValue.trim().toLowerCase().replace(/^\+/, '')))}
              onChange={(_, list) => change({ agent_ids: list.map(a => a.id) })}
              renderOption={({ key, ...props }, agent, state) => <li key={key} {...props}>
                <Checkbox size="small" checked={state.selected} tabIndex={-1} sx={{ mr: 1 }} />
                <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <Typography>{agent.name || 'Nomor ' + agent.id}</Typography>
                  <Typography variant="caption">{agent.number ? '+' + agent.number : 'Belum ditautkan'}</Typography>
                </Box>
              </li>}
              renderInput={params => <TextField {...params} label="Nomor yang dapat diakses" placeholder={selected.length ? '' : 'Cari nama atau nomor'}
                error={submitted && !!numberIssue} helperText={submitted && numberIssue || 'Riwayat dan pengetahuan AI dibagikan pada nomor yang sama.'} />}
            />}
          </Box>}
          <Divider />
          <Typography component="h3"><LockIcon />Akses CS</Typography>
          <Choice label="Akses CS" value={preset} options={[[ 'independent', 'Mandiri' ], [ 'inbox', 'Inbox saja' ]]}
            disabled={busy} onChoose={value => change({ can_connect: value === 'independent', can_manage_ai: value === 'independent' })} />
          <Box ref={permissions}>
            <Typography role="status" variant="body2" color="text.secondary">
              {preset === 'independent' ? 'CS dapat membalas chat, menautkan nomor, dan mengelola AI.'
                : preset === 'inbox' ? 'CS dapat membaca dan membalas chat pelanggan.'
                  : form.can_connect ? 'CS dapat membalas chat dan menautkan nomor.' : 'CS dapat membalas chat dan mengelola AI.'}
            </Typography>
            <Button type="button" size="small" disabled={busy} aria-expanded={expanded} aria-controls="cs-custom-permissions"
              onClick={() => setExpanded(!expanded)} sx={{ mt: .5, ml: -1, px: 1, minHeight: 38 }}
              endIcon={<ExpandIcon sx={{ transition: reduced ? 'none' : 'transform 180ms', transform: expanded ? 'rotate(180deg)' : 'none' }} />}>
              {preset === 'custom' ? 'Izin khusus' : 'Sesuaikan izin'}
            </Button>
            <Collapse in={expanded} timeout={reduced ? 0 : 200}
              onEntered={() => permissions.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })}>
              <Stack id="cs-custom-permissions" sx={{ '& .MuiFormControlLabel-root': { mx: 0, gap: 1, minHeight: 48, justifyContent: 'space-between' } }}>
                <FormControlLabel labelPlacement="start" label="Tautkan dan putuskan WhatsApp" control={
                  <Switch checked={form.can_connect} onChange={e => change({ can_connect: e.target.checked })} disabled={busy} />
                } />
                <FormControlLabel labelPlacement="start" label="Kelola persona, pengetahuan, dan simulasi AI" control={
                  <Switch checked={form.can_manage_ai} onChange={e => change({ can_manage_ai: e.target.checked })} disabled={busy} />
                } />
                <Typography variant="caption" sx={{ mt: 1 }}>Izin AI mencakup penerbitan pengetahuan dan pengaturan notifikasi CS pada nomor yang dipilih.</Typography>
              </Stack>
            </Collapse>
          </Box>
        </Stack>
      </Box>
    </Box>
  </AccountDialog>;
}
