// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import WorkspaceIllustration from "./common/WorkspaceIllustration";
import { useDeferredValue, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  InputAdornment,
  Pagination,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import SearchIcon from "@mui/icons-material/Search";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesomeOutlined";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import PageHeader from "./PageHeader";
import FollowUpSequencesPanel from "./FollowUpSequencesPanel";
import WhatsAppText from "./inbox/WhatsAppText";
import FollowUpTaskDialog from "./FollowUpTaskDialog";
import FollowUpNotificationSettings from "./FollowUpNotificationSettings";
import { reminderTimeLabel } from "../followUpReminders";
import {
  followUpDate,
  followUpError,
  useFollowUpTasks,
  type FollowUpView,
} from "../followUpTasks";

export default function FollowUpPanel({
  agentId,
  canManageSequences = false,
  canManageNotifications = false,
  onOpenChat,
}: {
  agentId: number;
  canManageSequences?: boolean;
  canManageNotifications?: boolean;
  onOpenChat: (number: string) => void;
}) {
  const [sequences, setSequences] = useState(false);
  const [view, setView] = useState<FollowUpView>("today");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<number | "new" | null>(null);
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const query = useFollowUpTasks(agentId, view, useDeferredValue(search), page);
  if (sequences && canManageSequences)
    return (
      <Box>
        <Button
          startIcon={<ArrowBackIcon />}
          onClick={() => setSequences(false)}
          sx={{ mb: 2 }}
        >
          Kembali ke tindak lanjut
        </Button>
        <FollowUpSequencesPanel agentId={agentId} />
      </Box>
    );
  return (
    <Box>
      <PageHeader
        title="Follow-up"
        subtitle="Tinjau percakapan, siapkan pesan, lalu tindak lanjuti pelanggan."
        action={
          <>
            {canManageSequences && (
              <Button variant="outlined" onClick={() => setSequences(true)}>
                Urutan otomatis
              </Button>
            )}
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              disabled={!agentId}
              onClick={() => setDialog("new")}
            >
              Tambah pengingat
            </Button>
          </>
        }
      />
      {notice && (
        <Alert severity="success" onClose={() => setNotice("")} sx={{ mb: 2 }}>
          {notice}
        </Alert>
      )}
      <Paper variant="outlined" sx={{ overflow: "hidden" }}>
        <Tabs
          value={view}
          onChange={(_, value: FollowUpView) => {
            setView(value);
            setPage(1);
          }}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{ borderBottom: 1, borderColor: "divider" }}
        >
          {(
            [
              ["today", "Hari ini"],
              ["scheduled", "Terjadwal"],
              ["done", "Selesai"],
            ] as const
          ).map(([value, label]) => (
            <Tab
              key={value}
              value={value}
              label={`${label}${query.data ? ` (${query.data.counts[value]})` : ""}`}
              sx={{ minHeight: 52, px: { xs: 1.5, sm: 3 }, minWidth: 100 }}
            />
          ))}
        </Tabs>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          sx={{
            p: 2,
            alignItems: { sm: "center" },
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <TextField
            size="small"
            fullWidth
            placeholder="Cari pelanggan atau tujuan"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
              htmlInput: { "aria-label": "Cari tindak lanjut" },
            }}
          />
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ flexShrink: 0 }}
          >
            Waktu Indonesia Barat (WIB)
          </Typography>
        </Stack>
        {query.isPending ? (
          <Box sx={{ p: 5, textAlign: "center" }}>
            <CircularProgress size={28} />
          </Box>
        ) : query.isError ? (
          <Alert
            severity="error"
            sx={{ m: 2 }}
            action={<Button onClick={() => query.refetch()}>Coba lagi</Button>}
          >
            {followUpError(
              query.error,
              "Daftar tindak lanjut belum bisa dimuat.",
            )}
          </Alert>
        ) : !query.data.data.length ? (
          <Box sx={{ p: { xs: 3, sm: 5 }, textAlign: "center" }}>
            <WorkspaceIllustration kind={search ? 'search' : view === 'done' ? 'done' : 'schedule'} size={184} />
            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
              {search
                ? "Pelanggan tidak ditemukan"
                : view === "today"
                  ? "Belum ada tindak lanjut hari ini"
                  : view === "scheduled"
                    ? "Belum ada pengingat terjadwal"
                    : "Tindak lanjut yang selesai akan muncul di sini"}
            </Typography>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ mt: 0.75 }}
            >
              {search
                ? "Coba nama, nomor, atau tujuan lain."
                : view === "today"
                  ? "Pengingat yang terlewat juga masuk daftar Hari ini."
                  : "Tambahkan pengingat sesuai waktu yang disepakati pelanggan."}
            </Typography>
          </Box>
        ) : (
          query.data.data.map((task) => {
            const overdue =
              task.status === "pending" &&
              new Date(task.due_at).getTime() <= Date.parse(query.data.server_now || new Date(now).toISOString());
            const uncertain =
              task.status === "uncertain" || task.status === "sending";
            const done =
              task.status === "completed" || task.status === "cancelled";
            return (
              <Box
                key={task.id}
                sx={{
                  p: { xs: 2, sm: 2.5 },
                  borderBottom: 1,
                  borderColor: "divider",
                  "&:last-child": { borderBottom: 0 },
                }}
              >
                <Stack
                  direction={{ xs: "column", md: "row" }}
                  spacing={2}
                  sx={{
                    alignItems: { md: "center" },
                    justifyContent: "space-between",
                  }}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Stack
                      direction="row"
                      useFlexGap
                      spacing={1}
                      sx={{ alignItems: "center", flexWrap: "wrap", mb: 0.75 }}
                    >
                      <Typography
                        variant="subtitle1"
                        sx={{ fontWeight: 600, overflowWrap: "anywhere" }}
                      >
                        {task.name || `+${task.number}`}
                      </Typography>
                      {task.source === "ai" && (
                        <Chip
                          size="small"
                          variant="outlined"
                          icon={<AutoAwesomeIcon />}
                          label="Dari percakapan AI"
                        />
                      )}
                      {overdue && (
                        <Chip
                          size="small"
                          color="warning"
                          label={reminderTimeLabel(task.due_at, query.data.server_now || new Date(now).toISOString())}
                        />
                      )}
                      {uncertain && (
                        <Chip
                          size="small"
                          color="warning"
                          label="Periksa status kirim"
                        />
                      )}
                      {done && (
                        <Chip
                          size="small"
                          color={
                            task.status === "cancelled" ? "default" : "success"
                          }
                          label={
                            task.status === "cancelled"
                              ? "Dibatalkan"
                              : task.outcome === "sent"
                                ? "Pesan terkirim"
                                : "Sudah ditangani"
                          }
                        />
                      )}
                    </Stack>
                    <Typography
                      variant="body2"
                      sx={{ overflowWrap: "anywhere" }}
                    >
                      <WhatsAppText text={task.reason} />
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: "block", mt: 1 }}
                    >
                      {task.name && `+${task.number} · `}
                      {followUpDate(task.due_at)}
                      {task.file_name && " · 1 file"}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
                    <Button
                      variant="outlined"
                      onClick={() => onOpenChat(task.number)}
                    >
                      Buka chat
                    </Button>
                    <Button
                      variant={done ? "outlined" : "contained"}
                      onClick={() => setDialog(task.id)}
                    >
                      {done || uncertain ? "Lihat rincian" : "Tinjau pesan"}
                    </Button>
                  </Stack>
                </Stack>
              </Box>
            );
          })
        )}
        {query.data && query.data.total > query.data.page_size && (
          <Pagination
            count={Math.ceil(query.data.total / query.data.page_size)}
            page={page}
            onChange={(_, value) => setPage(value)}
            size="small"
            sx={{ p: 2 }}
          />
        )}
      </Paper>
      <Box sx={{ mt: 3 }}>
      {canManageNotifications && <FollowUpNotificationSettings agentId={agentId} />}
      </Box>
      {dialog !== null && (
        <FollowUpTaskDialog
          key={dialog}
          agentId={agentId}
          taskId={dialog === "new" ? undefined : dialog}
          onClose={() => setDialog(null)}
          onSaved={(message) => {
            setDialog(null);
            setNotice(message);
            setPage(1);
          }}
          onOpenChat={onOpenChat}
        />
      )}
    </Box>
  );
}
