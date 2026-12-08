// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from "@mui/material";
import PersonOutlineIcon from "@mui/icons-material/PermIdentity";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutlined";
import ReplayIcon from "@mui/icons-material/Replay";
import { followUpError } from "../../followUpTasks";
import {
  useConversationWorkActions,
  workTiming,
  type ConversationWork,
  type ConversationWorkData,
} from "../../conversationWork";

export default function ConversationWorkBar({
  agentId,
  agentName,
  sender,
  row,
  data,
  loading,
  error: loadError,
  onReload,
}: {
  agentId: number;
  agentName: string;
  sender: string;
  row?: ConversationWork;
  data?: ConversationWorkData;
  loading: boolean;
  error: boolean;
  onReload: () => void;
}) {
  const { change } = useConversationWorkActions(agentId);
  const [transfer, setTransfer] = useState(false);
  const [target, setTarget] = useState<number | "">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  const mine =
    !!row?.assigned_user_id && row.assigned_user_id === data?.current_user_id;
  const resolved = row?.status === "resolved";
  const mayManage = mine || data?.can_manage || !row?.assigned_user_id;
  const recipients = (data?.operators || []).filter(
    (user) => user.id !== row?.assigned_user_id,
  );
  const act = async (action: "claim" | "transfer" | "resolve") => {
    setError("");
    setNotice("");
    try {
      await change.mutateAsync({
        sender,
        action,
        assigned_user_id: action === "transfer" ? Number(target) : undefined,
        version: row?.version || 0,
      });
      setTransfer(false);
      if (action === "transfer") {
        const recipient = recipients.find((user) => user.id === target);
        setNotice(
          target === 0
            ? "Chat dikembalikan ke antrean. CS yang memiliki akses dapat mengambilnya."
            : `Transfer berhasil ke ${recipient?.name || "CS tujuan"}. Penerima dapat membuka Inbox, memilih nomor ${agentName}, lalu Chat Saya.`,
        );
      }
    } catch (err) {
      setError(followUpError(err));
    }
  };
  return (
    <Box
      role="region"
      aria-label="Penanganan percakapan"
      sx={{
        px: { xs: 1.5, md: 2 },
        py: 1,
        bgcolor: "background.paper",
        borderBottom: "1px solid", borderColor: "divider",
        flexShrink: 0,
      }}
    >
      {loadError ? (
        <Alert
          severity="error"
          action={<Button onClick={onReload}>Muat ulang</Button>}
        >
          Penugasan chat belum bisa dimuat.
        </Alert>
      ) : (
        <>
          <Stack
            direction="row"
            spacing={1}
            sx={{
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Stack
                direction="row"
                spacing={0.75}
                sx={{ alignItems: "center" }}
              >
                {resolved
                  ? <CheckCircleOutlineIcon sx={{ fontSize: 21, color: "success.main", flexShrink: 0 }} />
                  : <PersonOutlineIcon sx={{ fontSize: 18, color: "text.secondary", flexShrink: 0 }} />}
                <Typography
                  noWrap
                  variant="body2"
                  sx={{ fontWeight: 600, maxWidth: { xs: 190, sm: 260 }, color: resolved ? "success.dark" : "text.primary" }}
                >
                  {loading
                    ? "Memuat penugasan..."
                    : resolved ? "Percakapan selesai" : row?.assigned_name || "Belum ada penanggung jawab"}
                </Typography>
                {mine && !resolved && (
                  <Typography variant="caption" color="text.secondary">
                    Anda
                  </Typography>
                )}
              </Stack>
              <Typography
                variant="caption"
                sx={{
                  color: row?.overdue ? "error.main" : "text.secondary",
                  display: "block",
                  mt: 0.25,
                }}
              >
                {resolved ? "Penanganan ditutup. Buka kembali jika masih perlu bantuan." : workTiming(row, now)}
                {!resolved && row?.assigned_user_id
                  ? " · AI dijeda selama ditangani CS"
                  : ""}
              </Typography>
            </Box>
            <Stack
              direction="row"
              spacing={1}
              useFlexGap
              sx={{ flexWrap: "wrap", flexShrink: 0 }}
            >
              {!row?.assigned_user_id && (
                <Button
                  variant={resolved ? "outlined" : "contained"}
                  size="small"
                  startIcon={resolved ? <ReplayIcon /> : undefined}
                  disabled={loading || change.isPending || !data}
                  onClick={() => act("claim")}
                >
                  {resolved ? "Buka kembali" : "Ambil chat"}
                </Button>
              )}
              {mayManage && row?.status === "open" && (
                <>
                  {(mine || data?.can_manage) && (
                    <Button
                      variant="outlined"
                      size="small"
                      disabled={change.isPending}
                      onClick={() => {
                        setTarget("");
                        setError("");
                        setTransfer(true);
                      }}
                    >
                      Transfer
                    </Button>
                  )}
                  <Button
                    variant="outlined"
                    size="small"
                    disabled={change.isPending}
                    onClick={() => act("resolve")}
                  >
                    Tandai selesai
                  </Button>
                </>
              )}
            </Stack>
          </Stack>
          {error && !transfer && (
            <Alert severity="error" sx={{ mt: 1 }} onClose={() => setError("")}>
              {error}
            </Alert>
          )}
          {notice && (
            <Alert severity="success" sx={{ mt: 1 }} onClose={() => setNotice("")}>
              {notice}
            </Alert>
          )}
        </>
      )}
      <Dialog
        open={transfer}
        onClose={change.isPending ? undefined : () => setTransfer(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Transfer percakapan</DialogTitle>
        <DialogContent dividers>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Pilih CS penerima. Chat dan riwayatnya tetap di nomor <strong>{agentName}</strong>.
          </Typography>
          <Typography variant="body2" sx={{ mb: 2, overflowWrap: "anywhere" }}>
            Penerima membuka <strong>Inbox → {agentName} → Chat Saya</strong>.
          </Typography>
          {recipients.length === 0 && (
            <Alert severity="info" sx={{ mb: 2 }}>
              Belum ada CS lain yang dapat menerima chat ini. {data?.can_manage
                ? "Buka Pengguna CS, pilih Kelola akses, lalu berikan akses ke nomor WhatsApp ini."
                : "Minta admin memberikan akses nomor ini kepada CS tujuan."}
            </Alert>
          )}
          <FormControl fullWidth>
            <InputLabel id="transfer-cs-label">CS tujuan</InputLabel>
            <Select
              labelId="transfer-cs-label"
              label="CS tujuan"
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
            >
              {recipients.map((user) => (
                <MenuItem key={user.id} value={user.id}>
                  {user.name || "CS"}
                </MenuItem>
              ))}
              <MenuItem value={0}>Kembalikan ke antrean</MenuItem>
            </Select>
          </FormControl>
          {target === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              Penanggung jawab dilepas. Chat masuk ke Belum ditangani dan dapat
              diambil oleh CS yang memiliki akses.
            </Typography>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button
            onClick={() => setTransfer(false)}
            disabled={change.isPending}
          >
            Batal
          </Button>
          <Button
            variant="contained"
            disabled={target === "" || change.isPending}
            onClick={() => act("transfer")}
          >
            {target === 0 ? "Kembalikan ke antrean" : "Transfer ke CS"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
