// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import WorkspaceIllustration from "./common/WorkspaceIllustration";
import { useMemo, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  InputAdornment,
  Pagination,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/EditOutlined';
import PersonOffIcon from '@mui/icons-material/PersonOffOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import LinkIcon from '@mui/icons-material/Link';
import SearchIcon from '@mui/icons-material/Search';
import { useAgents, useCSActivity, useDeleteTeamUser, useTeamUsers } from '../hooks';
import type { CSActivity, TeamUser } from '../types';
import { swalConfirm, swalToast } from '../services/swal';
import PageHeader from './PageHeader';
import TeamUserDialog from './dashboard/TeamUserDialog';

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
  const deleteUser = useDeleteTeamUser();
  const [editor, setEditor] = useState<TeamUser | null>();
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
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditor(null)}>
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
          <Box sx={{ p: 3, textAlign: 'center' }}>
            <WorkspaceIllustration kind={search ? 'search' : 'people'} size={178} />
            <Typography sx={{ fontWeight: 500, mt: 1, fontSize: 18 }}>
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
                      onClick={() => setEditor(user)}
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
            <Box sx={{ textAlign: 'center' }}>
              <WorkspaceIllustration kind="activity" size={112} />
              <Typography variant="body2" color="text.secondary">Belum ada aktivitas.</Typography>
            </Box>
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

      {editor !== undefined && (
        <TeamUserDialog user={editor} onDismiss={() => setEditor(undefined)} onSaved={setNotice} />
      )}
    </Stack>
  );
}
