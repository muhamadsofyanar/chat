// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useMemo, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  IconButton,
  InputAdornment,
  InputLabel,
  ListItemText,
  MenuItem,
  Pagination,
  Paper,
  Select,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/EditOutlined';
import PersonOffIcon from '@mui/icons-material/PersonOffOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import LinkIcon from '@mui/icons-material/Link';
import SearchIcon from '@mui/icons-material/Search';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffOutlined';
import { useAgents, useCSActivity, useDeleteTeamUser, useSaveTeamUser, useTeamUsers } from '../hooks';
import type { CSActivity, TeamUser } from '../types';
import { swalConfirm, swalToast } from '../services/swal';
import PageHeader from './PageHeader';

type TeamForm = {
  id?: number;
  name: string;
  username: string;
  password: string;
  active: boolean;
  agent_ids: number[];
  create_agent: boolean;
  agent_name: string;
  can_connect: boolean;
  can_manage_ai: boolean;
};
const freshForm = (): TeamForm => ({
  name: '',
  username: '',
  password: '',
  active: true,
  agent_ids: [],
  create_agent: true,
  agent_name: '',
  can_connect: true,
  can_manage_ai: true,
});
const accessLabel = (user: Pick<TeamUser, 'can_connect' | 'can_manage_ai'>) =>
  user.can_connect && user.can_manage_ai
    ? 'Mandiri'
    : !user.can_connect && !user.can_manage_ai
      ? 'Inbox saja'
      : 'Izin khusus';
const actionLabels: Record<string, string> = {
  read: 'Membaca chat',
  reply: 'Membalas pesan',
  reply_media: 'Mengirim media',
  connect: 'Menautkan WhatsApp',
  disconnect: 'Memutus WhatsApp',
  assistant_settings: 'Mengatur AI',
};

function ActivityRow({ item }: { item: CSActivity }) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1, py: 1.5, alignItems: { sm: 'center' } }}>
      <Box sx={{ width: { sm: 185 }, flexShrink: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {item.user_name || 'CS'}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {new Date(item.created_at).toLocaleString('id-ID', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </Typography>
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2">{actionLabels[item.action] || item.action}</Typography>
        <Typography variant="caption" color="text.secondary">
          {item.agent_name || 'Nomor layanan'}
          {item.sender ? ` · +${item.sender}` : ''}
        </Typography>
      </Box>
    </Stack>
  );
}

export default function TeamPanel() {
  const usersQuery = useTeamUsers();
  const { data: users = [] } = usersQuery;
  const agentsQuery = useAgents();
  const { data: agents = [] } = agentsQuery;
  const [activityOpen, setActivityOpen] = useState(false);
  const [activityPage, setActivityPage] = useState(1);
  const activityQuery = useCSActivity(activityPage, 20, activityOpen);
  const activity = activityQuery.data?.data || [];
  const activityTotal = activityQuery.data?.total || 0;
  const saveUser = useSaveTeamUser();
  const deleteUser = useDeleteTeamUser();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<TeamForm>(freshForm);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const agentNames = useMemo(
    () => new Map(agents.map((agent) => [agent.id, agent.name || `Nomor ${agent.id}`])),
    [agents],
  );
  const filtered = users.filter((user) =>
    `${user.name} ${user.username}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const activeCount = users.filter((user) => user.role === 'cs' && user.active).length;
  const preset =
    form.can_connect && form.can_manage_ai
      ? 'independent'
      : !form.can_connect && !form.can_manage_ai
        ? 'inbox'
        : 'custom';
  const change = (patch: Partial<TeamForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setError('');
  };
  const openCreate = () => {
    setForm(freshForm());
    setShowPassword(false);
    setError('');
    setDialogOpen(true);
  };
  const openEdit = (user: TeamUser) => {
    setForm({
      id: user.id,
      name: user.name,
      username: user.username,
      password: '',
      active: user.active,
      agent_ids: user.agent_ids || [],
      create_agent: false,
      agent_name: '',
      can_connect: !!user.can_connect,
      can_manage_ai: !!user.can_manage_ai,
    });
    setError('');
    setShowPassword(false);
    setDialogOpen(true);
  };
  const submit = async () => {
    if (saveUser.isPending) return;
    setError('');
    if (!form.name.trim() || !form.username.trim()) {
      setError('Isi nama dan username CS.');
      return;
    }
    if (
      (!form.id || form.password) &&
      (form.password.length < 8 || new TextEncoder().encode(form.password).length > 72)
    ) {
      setError(
        form.password.length < 8
          ? 'Password minimal 8 karakter.'
          : 'Password terlalu panjang. Pendekkan lalu coba lagi.',
      );
      return;
    }
    if (!form.create_agent && form.agent_ids.length === 0) {
      setError('Pilih nomor yang dapat diakses.');
      return;
    }
    try {
      await saveUser.mutateAsync({
        ...form,
        name: form.name.trim(),
        username: form.username.trim(),
        password: form.password || undefined,
        agent_ids: form.create_agent ? [] : form.agent_ids,
      });
      setDialogOpen(false);
      setNotice(
        form.id
          ? `Akses ${form.name} diperbarui.`
          : `Akun ${form.name} dibuat. Bagikan link login dan akun kepada CS.${form.create_agent && form.can_connect ? ' CS bisa langsung scan dari WhatsApp Saya.' : ''}`,
      );
    } catch (failure) {
      setError(
        (failure as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Akun belum tersimpan. Coba lagi.',
      );
    }
  };
  const deactivate = async (user: TeamUser) => {
    if (
      !(await swalConfirm(
        `Nonaktifkan ${user.name || user.username}?`,
        'Akses login dicabut. Nomor WhatsApp, pengetahuan, dan riwayat tetap tersedia untuk admin.',
      ))
    )
      return;
    try {
      await deleteUser.mutateAsync(user.id);
      setNotice(`Akun ${user.name} dinonaktifkan.`);
    } catch {
      swalToast('Akun belum bisa dinonaktifkan.', 'error');
    }
  };
  const copyLogin = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/login`);
      swalToast('Link login disalin.');
    } catch {
      setNotice(`Link login CS: ${window.location.origin}/login`);
    }
  };

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title="Pengguna CS"
        subtitle="Setiap CS login sendiri. Anda mengatur nomor dan aksesnya."
        action={
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
            Tambah akun CS
          </Button>
        }
      />
      {notice && (
        <Alert severity="success" onClose={() => setNotice('')}>
          {notice}
        </Alert>
      )}
      <Paper variant="outlined" sx={{ px: { xs: 2, sm: 2.5 }, py: 2 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          sx={{ gap: 1.5, alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
        >
          <Box>
            <Typography sx={{ fontWeight: 600 }}>Akun → WhatsApp → Asisten AI</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              CS mandiri dapat scan, mengisi pengetahuan, dan menguji jawaban dari ruang kerjanya.
            </Typography>
          </Box>
          <Button
            variant="outlined"
            color="inherit"
            startIcon={<LinkIcon />}
            onClick={() => void copyLogin()}
            sx={{ flexShrink: 0 }}
          >
            Salin link login
          </Button>
        </Stack>
      </Paper>
      <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          sx={{
            gap: 1.5,
            p: { xs: 2, sm: 2.5 },
            alignItems: { sm: 'center' },
            justifyContent: 'space-between',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Box>
            <Typography sx={{ fontWeight: 700 }}>Akun tim</Typography>
            <Typography variant="caption" color="text.secondary">
              {activeCount} CS aktif
            </Typography>
          </Box>
          <TextField
            size="small"
            label="Cari pengguna"
            placeholder="Nama atau username"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ width: { xs: '100%', sm: 300 } }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
          />
        </Stack>
        {usersQuery.isError ? (
          <Alert
            severity="error"
            sx={{ m: 2 }}
            action={
              <Button color="inherit" onClick={() => void usersQuery.refetch()}>
                Coba lagi
              </Button>
            }
          >
            Daftar CS belum bisa dimuat.
          </Alert>
        ) : usersQuery.isPending ? (
          <Stack direction="row" spacing={1.5} sx={{ p: 3, alignItems: 'center' }}>
            <CircularProgress size={20} />
            <Typography variant="body2">Memuat akun…</Typography>
          </Stack>
        ) : !filtered.length ? (
          <Box sx={{ p: 3 }}>
            <Typography sx={{ fontWeight: 600 }}>
              {search ? 'Pengguna tidak ditemukan' : 'Belum ada akun CS'}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {search
                ? 'Coba nama atau username lain.'
                : 'Tambahkan akun pertama agar CS dapat login sendiri.'}
            </Typography>
          </Box>
        ) : (
          filtered.map((user, index) => (
            <Box
              key={user.id}
              sx={{
                p: { xs: 2, sm: 2.5 },
                borderTop: index ? '1px solid' : 0,
                borderColor: 'divider',
                '&:hover': { bgcolor: 'action.hover' },
              }}
            >
              <Stack direction={{ xs: 'column', md: 'row' }} sx={{ gap: 2, alignItems: { md: 'center' } }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" sx={{ gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
                      {user.name || user.username}
                    </Typography>
                    <Chip
                      size="small"
                      variant="outlined"
                      color={!user.active ? 'default' : 'success'}
                      label={user.active ? 'Aktif' : 'Nonaktif'}
                    />
                    <Chip
                      size="small"
                      variant="outlined"
                      label={user.role === 'cs' ? accessLabel(user) : 'Admin'}
                    />
                  </Stack>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 0.5, overflowWrap: 'anywhere' }}
                  >
                    @{user.username}
                  </Typography>
                  <Stack direction="row" sx={{ gap: 0.75, mt: 1, flexWrap: 'wrap' }}>
                    {user.role !== 'cs' ? (
                      <Typography variant="caption" color="text.secondary">
                        Akses semua nomor
                      </Typography>
                    ) : (user.agent_ids || []).length ? (
                      user.agent_ids.map((id) => (
                        <Chip
                          key={id}
                          size="small"
                          label={agentNames.get(id) || `Nomor ${id}`}
                          sx={{ maxWidth: '100%' }}
                        />
                      ))
                    ) : (
                      <Typography variant="caption" color="text.secondary">
                        Belum ada nomor yang ditugaskan
                      </Typography>
                    )}
                  </Stack>
                </Box>
                {user.role === 'cs' && (
                  <Stack direction="row" spacing={1} sx={{ flexShrink: 0, flexWrap: 'wrap', rowGap: 1 }}>
                    <Button
                      variant="outlined"
                      startIcon={<EditIcon />}
                      onClick={() => openEdit(user)}
                      aria-label={`Kelola ${user.name}`}
                    >
                      Kelola akses
                    </Button>
                    {user.active && (
                      <IconButton
                        color="error"
                        aria-label={`Nonaktifkan ${user.name}`}
                        onClick={() => void deactivate(user)}
                        disabled={deleteUser.isPending}
                      >
                        <PersonOffIcon />
                      </IconButton>
                    )}
                  </Stack>
                )}
              </Stack>
            </Box>
          ))
        )}
      </Paper>
      <Accordion
        expanded={activityOpen}
        onChange={(_, value) => setActivityOpen(value)}
        disableGutters
        sx={{ border: '1px solid', borderColor: 'divider', '&:before': { display: 'none' } }}
      >
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Box>
            <Typography sx={{ fontWeight: 600 }}>Aktivitas tim</Typography>
            <Typography variant="caption" color="text.secondary">
              Lihat siapa yang membalas dan mengelola nomor.
            </Typography>
          </Box>
        </AccordionSummary>
        <AccordionDetails>
          {activityQuery.isError ? (
            <Alert severity="error">Aktivitas belum bisa dimuat.</Alert>
          ) : activityQuery.isLoading ? (
            <CircularProgress size={20} />
          ) : !activity.length ? (
            <Typography variant="body2" color="text.secondary">
              Belum ada aktivitas.
            </Typography>
          ) : (
            <Stack divider={<Divider />}>
              {activity.map((item) => (
                <ActivityRow key={item.id} item={item} />
              ))}
            </Stack>
          )}
          {activityTotal > 20 && (
            <Pagination
              sx={{ mt: 2 }}
              count={Math.ceil(activityTotal / 20)}
              page={activityPage}
              onChange={(_, value) => setActivityPage(value)}
              disabled={activityQuery.isFetching}
            />
          )}
        </AccordionDetails>
      </Accordion>

      <Dialog
        open={dialogOpen}
        onClose={() => !saveUser.isPending && setDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        aria-labelledby="team-dialog-title"
      >
        <Box
          component="form"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}
        >
          <DialogTitle id="team-dialog-title">
            {form.id ? `Kelola ${form.name || 'akun CS'}` : 'Tambah akun CS'}
          </DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2.5}>
              {error && <Alert severity="error">{error}</Alert>}
              <Box>
                <Typography sx={{ fontWeight: 700, mb: 1.5 }}>1. Akun login</Typography>
                <Stack spacing={2}>
                  <TextField
                    label="Nama CS"
                    value={form.name}
                    onChange={(e) => change({ name: e.target.value })}
                    required
                    autoFocus
                    disabled={saveUser.isPending}
                  />
                  <TextField
                    label="Username"
                    value={form.username}
                    onChange={(e) => change({ username: e.target.value })}
                    helperText="Minimal 3 karakter. Tanpa spasi."
                    required
                    autoComplete="off"
                    disabled={saveUser.isPending}
                  />
                  <TextField
                    label={form.id ? 'Password baru' : 'Password'}
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                    onChange={(e) => change({ password: e.target.value })}
                    helperText={
                      form.id ? 'Kosongkan untuk memakai password saat ini.' : 'Minimal 8 karakter.'
                    }
                    required={!form.id}
                    autoComplete="new-password"
                    disabled={saveUser.isPending}
                    slotProps={{
                      input: {
                        endAdornment: (
                          <InputAdornment position="end">
                            <IconButton
                              aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                              onClick={() => setShowPassword((v) => !v)}
                            >
                              <>{showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}</>
                            </IconButton>
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                </Stack>
              </Box>
              <Divider />
              <Box>
                <Typography sx={{ fontWeight: 700, mb: 1.5 }}>2. Nomor WhatsApp</Typography>
                {!form.id && (
                  <ToggleButtonGroup
                    exclusive
                    value={form.create_agent ? 'new' : 'existing'}
                    onChange={(_, v) => v && change({ create_agent: v === 'new', agent_ids: [] })}
                    aria-label="Pilihan nomor WhatsApp"
                    fullWidth
                    sx={{ mb: 1.5 }}
                    disabled={saveUser.isPending}
                  >
                    <ToggleButton value="new">Nomor baru</ToggleButton>
                    <ToggleButton value="existing">Nomor yang ada</ToggleButton>
                  </ToggleButtonGroup>
                )}
                {form.create_agent ? (
                  <>
                    <TextField
                      fullWidth
                      label="Nama nomor (opsional)"
                      placeholder={form.name ? `CS ${form.name}` : 'CS Penjualan'}
                      value={form.agent_name}
                      onChange={(e) => change({ agent_name: e.target.value })}
                      disabled={saveUser.isPending}
                    />
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                      Nomor disiapkan otomatis. CS menautkan WhatsApp setelah login.
                    </Typography>
                  </>
                ) : (
                  <>
                    {agentsQuery.isError ? (
                      <Alert
                        severity="error"
                        action={<Button onClick={() => void agentsQuery.refetch()}>Coba lagi</Button>}
                      >
                        Daftar nomor belum bisa dimuat.
                      </Alert>
                    ) : (
                      <FormControl fullWidth>
                        <InputLabel id="team-agent-label">Nomor yang dapat diakses</InputLabel>
                        <Select
                          labelId="team-agent-label"
                          multiple
                          value={form.agent_ids}
                          label="Nomor yang dapat diakses"
                          disabled={saveUser.isPending || agentsQuery.isPending}
                          onChange={(e) => change({ agent_ids: e.target.value as number[] })}
                          renderValue={(selected) =>
                            selected.map((id) => agentNames.get(id) || `Nomor ${id}`).join(', ')
                          }
                        >
                          {agents.map((agent) => (
                            <MenuItem key={agent.id} value={agent.id}>
                              <Checkbox checked={form.agent_ids.includes(agent.id)} />
                              <ListItemText
                                primary={agent.name}
                                secondary={agent.number ? `+${agent.number}` : 'Belum ditautkan'}
                              />
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    )}
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                      {!agents.length
                        ? 'Belum ada nomor. Pilih Nomor baru untuk menyiapkannya.'
                        : 'Jika nomor dipakai bersama, riwayat dan pengetahuan AI juga dipakai bersama.'}
                    </Typography>
                  </>
                )}
              </Box>
              <Divider />
              <Box>
                <Typography sx={{ fontWeight: 700, mb: 1.5 }}>3. Akses CS</Typography>
                <ToggleButtonGroup
                  exclusive
                  value={preset}
                  onChange={(_, v) =>
                    v && change({ can_connect: v === 'independent', can_manage_ai: v === 'independent' })
                  }
                  aria-label="Akses CS"
                  fullWidth
                  disabled={saveUser.isPending}
                  sx={{
                    '& .MuiToggleButton-root': {
                      alignItems: 'flex-start',
                      flexDirection: 'column',
                      p: 1.5,
                      textAlign: 'left',
                      width: '50%',
                    },
                  }}
                >
                  <ToggleButton value="independent">
                    <Typography sx={{ fontWeight: 700 }}>Mandiri</Typography>
                    <Typography variant="caption" sx={{ mt: 0.5 }}>
                      Scan, balas chat, dan kelola AI.
                    </Typography>
                  </ToggleButton>
                  <ToggleButton value="inbox">
                    <Typography sx={{ fontWeight: 700 }}>Inbox saja</Typography>
                    <Typography variant="caption" sx={{ mt: 0.5 }}>
                      Balas chat dan tangani pelanggan.
                    </Typography>
                  </ToggleButton>
                </ToggleButtonGroup>
                <Accordion
                  disableGutters
                  elevation={0}
                  sx={{
                    mt: 1.5,
                    '&:before': { display: 'none' },
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                    <Typography variant="body2">
                      Sesuaikan izin{preset === 'custom' ? ' · Izin khusus' : ''}
                    </Typography>
                  </AccordionSummary>
                  <AccordionDetails>
                    <Stack>
                      <FormControlLabel
                        control={
                          <Switch
                            checked={form.can_connect}
                            onChange={(e) => change({ can_connect: e.target.checked })}
                            disabled={saveUser.isPending}
                          />
                        }
                        label="Tautkan dan putuskan WhatsApp"
                      />
                      <FormControlLabel
                        control={
                          <Switch
                            checked={form.can_manage_ai}
                            onChange={(e) => change({ can_manage_ai: e.target.checked })}
                            disabled={saveUser.isPending}
                          />
                        }
                        label="Kelola persona, pengetahuan, dan simulasi AI"
                      />
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      Izin berlaku pada nomor yang dipilih, termasuk menerbitkan pengetahuan dan mengatur
                      notifikasi CS.
                    </Typography>
                  </AccordionDetails>
                </Accordion>
                {form.create_agent && !form.can_connect && (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                    Admin perlu menautkan nomor baru ini sebelum CS mulai melayani.
                  </Typography>
                )}
              </Box>
              {form.id && (
                <FormControlLabel
                  control={
                    <Switch
                      checked={form.active}
                      onChange={(e) => change({ active: e.target.checked })}
                      disabled={saveUser.isPending}
                    />
                  }
                  label="Akun aktif"
                />
              )}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2, gap: 1 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saveUser.isPending}>
              Batal
            </Button>
            <Button type="submit" variant="contained" disabled={saveUser.isPending}>
              {saveUser.isPending ? 'Menyimpan…' : form.id ? 'Simpan akses' : 'Buat akun CS'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Stack>
  );
}
