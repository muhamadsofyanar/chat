// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesomeOutlined";
import SendIcon from "@mui/icons-material/SendOutlined";
import { useCrmContacts } from "../hooks";
import { normalizePhone, isValidPhone, PHONE_INPUT_HINT } from "../services/phone";
import {
  followUpError,
  followUpLocalInput,
  useFollowUpActions,
  useFollowUpDetail,
} from "../followUpTasks";

export default function FollowUpTaskDialog({
  agentId,
  taskId,
  initialContact,
  onClose,
  onSaved,
  onOpenChat,
}: {
  agentId: number;
  taskId?: number;
  initialContact?: { number: string; name: string };
  onClose: () => void;
  onSaved: (message: string) => void;
  onOpenChat: (number: string) => void;
}) {
  const detail = useFollowUpDetail(agentId, taskId);
  const { save, send, finish, generate } = useFollowUpActions(agentId);
  const [number, setNumber] = useState(initialContact?.number || "");
  const [name, setName] = useState(initialContact?.name || "");
  const [contactSearch, setContactSearch] = useState("");
  const contacts = useCrmContacts(!taskId && !initialContact ? agentId : 0, contactSearch, "", "", 1);
  const [reason, setReason] = useState("");
  const [draft, setDraft] = useState("");
  const [due, setDue] = useState(() =>
    followUpLocalInput(new Date(Date.now() + 3600_000).toISOString()),
  );
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(crypto.randomUUID());
  const loadedVersion = useRef(0);
  const task = detail.data?.data;
  const pending =
    save.isPending || send.isPending || finish.isPending || generate.isPending;
  const editable = !task || task.status === "pending";
  const done = task?.status === "completed" || task?.status === "cancelled";
  useEffect(() => {
    if (task && loadedVersion.current !== task.version) {
      loadedVersion.current = task.version;
      setNumber(task.number);
      setName(task.name);
      setReason(task.reason);
      setDraft(task.draft);
      setDue(followUpLocalInput(task.due_at));
      setReviewed(false);
    }
  }, [task]);
  const fail = (err: unknown) => setError(followUpError(err));
  const saveTask = async () => {
    setError("");
    if (!isValidPhone(normalizePhone(number))) {
      setError("Pilih pelanggan atau isi nomor WhatsApp yang valid.");
      return;
    }
    if (!reason.trim()) {
      setError("Isi tujuan tindak lanjut.");
      return;
    }
    if (!due || Number.isNaN(new Date(`${due}:00+07:00`).getTime())) {
      setError("Pilih tanggal dan jam pengingat.");
      return;
    }
    const when =
      task && due === followUpLocalInput(task.due_at)
        ? task.due_at
        : new Date(`${due}:00+07:00`).toISOString();
    try {
      await save.mutateAsync({
        id: taskId,
        number,
        name,
        reason,
        draft,
        due_at: when,
        version: task?.version,
        request_id: requestId.current,
      });
      onSaved(
        taskId
          ? "Pengingat diperbarui."
          : "Pengingat tersimpan. Tinjau pesan saat akan menghubungi pelanggan.",
      );
    } catch (err) {
      fail(err);
    }
  };
  const sendTask = async () => {
    if (!task || !detail.data || !reviewed) return;
    setError("");
    try {
      const result = await send.mutateAsync({
        id: task.id,
        version: task.version,
        draft,
        context_token: detail.data.context.context_token,
      });
      onSaved(
        result.warning || "Pesan terkirim. Tindak lanjut masuk daftar Selesai.",
      );
    } catch (err) {
      fail(err);
      setReviewed(false);
    }
  };
  const finishTask = async (action: "complete" | "cancel") => {
    if (!task) return;
    setError("");
    try {
      await finish.mutateAsync({ id: task.id, version: task.version, action });
      onSaved(
        action === "complete"
          ? "Tindak lanjut ditandai selesai."
          : "Pengingat dibatalkan.",
      );
    } catch (err) {
      fail(err);
    }
  };
  const generateDraft = async () => {
    if (!task) return;
    setError("");
    try {
      const result = await generate.mutateAsync(task.id);
      if (detail.data?.context.context_token !== result.context_token) {
        setError(
          "Ada pesan baru. Muat ulang percakapan sebelum menyusun draf.",
        );
        return;
      }
      setDraft(result.draft);
      setReviewed(false);
    } catch (err) {
      fail(err);
    }
  };
  return (
    <Dialog
      open
      onClose={pending ? undefined : onClose}
      fullWidth
      maxWidth="md"
      aria-labelledby="follow-up-dialog-title"
      slotProps={{
        paper: {
          sx: {
            m: { xs: 1, sm: 3 },
            width: { xs: "calc(100% - 16px)", sm: "100%" },
            maxHeight: "calc(100dvh - 32px)",
          },
        },
      }}
    >
      <DialogTitle id="follow-up-dialog-title">
        {taskId ? "Tinjau tindak lanjut" : "Tambah pengingat"}
      </DialogTitle>
      <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
        {taskId && detail.isPending ? (
          <Box sx={{ p: 3, textAlign: "center" }}>
            <CircularProgress />
          </Box>
        ) : taskId && detail.isError ? (
          <Alert
            severity="error"
            action={<Button onClick={() => detail.refetch()}>Coba lagi</Button>}
          >
            {followUpError(detail.error)}
          </Alert>
        ) : (
          <Stack spacing={2.5}>
            {error && (
              <Alert
                severity="error"
                action={
                  taskId ? (
                    <Button
                      disabled={pending}
                      onClick={async () => {
                        const refreshed = await detail.refetch();
                        if (!refreshed.isError) setError('');
                        setReviewed(false);
                      }}
                    >
                      Muat ulang
                    </Button>
                  ) : undefined
                }
              >
                {error}
              </Alert>
            )}
            {!taskId ? (
              <>
                {initialContact ? (
                  <TextField label="Pelanggan" value={`${initialContact.name || 'Kontak'} · +${initialContact.number}`} slotProps={{ input: { readOnly: true } }} />
                ) : <Autocomplete
                  freeSolo
                  options={contacts.data?.data || []}
                  getOptionLabel={(option) =>
                    typeof option === "string"
                      ? option
                      : `${option.name || option.number} (+${option.number})`
                  }
                  onInputChange={(_, value, cause) => {
                    if (cause === "input" || cause === "clear") {
                      setContactSearch(value);
                      setNumber(normalizePhone(value));
                      setName("");
                    }
                  }}
                  onChange={(_, value) => {
                    if (value && typeof value !== "string") {
                      setNumber(value.number);
                      setName(value.name);
                    } else if (typeof value === "string")
                      setNumber(normalizePhone(value));
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Pelanggan"
                      placeholder="Cari nama atau ketik nomor WhatsApp"
                      helperText={PHONE_INPUT_HINT}
                    />
                  )}
                />}
                {number && (
                  <Typography variant="body2" color="text.secondary">
                    Penerima: {name ? `${name} · ` : ""}+{number}
                  </Typography>
                )}
              </>
            ) : (
              <Stack
                direction="row"
                sx={{
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 1,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography
                    sx={{ fontWeight: 600, overflowWrap: "anywhere" }}
                  >
                    {task?.name || `+${task?.number}`}
                  </Typography>
                  {task?.name && (
                    <Typography variant="body2" color="text.secondary">
                      +{task.number}
                    </Typography>
                  )}
                </Box>
                <Button
                  variant="outlined"
                  onClick={() => {
                    onClose();
                    onOpenChat(number);
                  }}
                >
                  Buka chat
                </Button>
              </Stack>
            )}
            {task?.source_text && (
              <Box
                sx={{
                  p: 1.5,
                  bgcolor: "action.hover",
                  borderLeft: 3,
                  borderColor: "primary.main",
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  Permintaan pelanggan
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ mt: 0.5, overflowWrap: "anywhere" }}
                >
                  {task.source_text}
                </Typography>
              </Box>
            )}
            {detail.data?.opted_out && (
              <Alert severity="warning">
                Pelanggan memilih STOP. Pengiriman tindak lanjut dinonaktifkan.
              </Alert>
            )}
            {(task?.status === "uncertain" || task?.status === "sending") && (
              <Alert severity="warning">
                Status kirim perlu diperiksa di Inbox. Pengiriman tidak diulang
                otomatis. Setelah diperiksa, tandai selesai atau batalkan
                pengingat.
              </Alert>
            )}
            <TextField
              label="Tujuan tindak lanjut"
              placeholder="Contoh: Melanjutkan konsultasi paket yang dipilih"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              multiline
              minRows={2}
              disabled={!editable || pending}
              slotProps={{ htmlInput: { maxLength: 1000 } }}
            />
            <TextField
              label="Ingatkan pada (WIB)"
              type="datetime-local"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              disabled={!editable || pending}
              slotProps={{ inputLabel: { shrink: true } }}
              helperText="Waktu ini menjadi pengingat untuk CS. Pesan dikirim setelah ditinjau."
            />
            {taskId && (
              <>
                <Divider />
                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    Percakapan terakhir
                  </Typography>
                  <Box
                    sx={{
                      maxHeight: 220,
                      overflowY: "auto",
                      p: 1.5,
                      bgcolor: "action.hover",
                      borderRadius: 1,
                    }}
                  >
                    {!detail.data?.context.messages.length && (
                      <Typography variant="body2" color="text.secondary">
                        Belum ada riwayat percakapan.
                      </Typography>
                    )}
                    {detail.data?.context.messages.map((message) => (
                      <Box
                        key={message.id}
                        sx={{ mb: 1.5, "&:last-child": { mb: 0 } }}
                      >
                        {message.message && (
                          <Typography
                            variant="body2"
                            sx={{
                              whiteSpace: "pre-wrap",
                              overflowWrap: "anywhere",
                            }}
                          >
                            <strong>Pelanggan:</strong> {message.message}
                          </Typography>
                        )}
                        {message.reply && (
                          <Typography
                            variant="body2"
                            sx={{
                              whiteSpace: "pre-wrap",
                              overflowWrap: "anywhere",
                              mt: 0.5,
                            }}
                          >
                            <strong>{message.from_human ? "CS" : "AI"}:</strong>{" "}
                            {message.reply}
                          </Typography>
                        )}
                      </Box>
                    ))}
                  </Box>
                </Box>
              </>
            )}
            <Box>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={1}
                sx={{
                  justifyContent: "space-between",
                  alignItems: { sm: "center" },
                  mb: 1.5,
                }}
              >
                <Typography variant="subtitle2">
                  {taskId ? "Pesan untuk pelanggan" : "Draf pesan (opsional)"}
                </Typography>
                {taskId && editable && (
                  <Button
                    variant="outlined"
                    startIcon={
                      generate.isPending ? (
                        <CircularProgress size={16} />
                      ) : (
                        <AutoAwesomeIcon />
                      )
                    }
                    disabled={
                      pending ||
                      reason !== task?.reason ||
                      detail.data?.opted_out
                    }
                    onClick={generateDraft}
                  >
                    Susun dengan AI
                  </Button>
                )}
              </Stack>
              <TextField
                fullWidth
                multiline
                minRows={4}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setReviewed(false);
                }}
                disabled={!editable || pending}
                placeholder="Tulis pesan sesuai percakapan pelanggan..."
                slotProps={{
                  htmlInput: {
                    maxLength: 4000,
                    "aria-label": "Draf pesan tindak lanjut",
                  },
                }}
              />
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mt: 0.75 }}
              >
                {taskId
                  ? "Susun dengan AI memakai saldo model. Periksa isi dan konteksnya sebelum mengirim."
                  : "Setelah disimpan, AI dapat membantu menyusun draf berdasarkan percakapan dan pengetahuan."}
              </Typography>
            </Box>
            {taskId && editable && (
              <FormControlLabel
                sx={{ m: 0, alignItems: "flex-start" }}
                control={
                  <Checkbox
                    checked={reviewed}
                    disabled={pending || detail.data?.opted_out}
                    onChange={(e) => setReviewed(e.target.checked)}
                  />
                }
                label={
                  <Typography variant="body2" sx={{ pt: 1 }}>
                    Saya sudah memeriksa percakapan dan pesan ini sesuai untuk
                    dikirim.
                  </Typography>
                }
              />
            )}
            {taskId && !done && (
              <Stack
                direction="row"
                spacing={1}
                useFlexGap
                sx={{ flexWrap: "wrap" }}
              >
                <Button
                  variant="outlined"
                  disabled={pending}
                  onClick={() => finishTask("complete")}
                >
                  Sudah ditangani
                </Button>
                <Button
                  color="inherit"
                  disabled={pending}
                  onClick={() => finishTask("cancel")}
                >
                  Batalkan pengingat
                </Button>
              </Stack>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ p: 2, gap: 1, flexWrap: "wrap" }}>
        <Button color="inherit" disabled={pending} onClick={onClose}>
          Tutup
        </Button>
        {editable && (!taskId || !!task) && (
          <Button
            variant={taskId ? "outlined" : "contained"}
            disabled={pending || (taskId !== undefined && !task)}
            onClick={saveTask}
          >
            {save.isPending ? "Menyimpan..." : "Simpan pengingat"}
          </Button>
        )}
        {taskId && task?.status === "pending" && (
          <Button
            variant="contained"
            startIcon={<SendIcon />}
            disabled={
              pending || !reviewed || !draft.trim() || detail.data?.opted_out
            }
            onClick={sendTask}
          >
            {send.isPending ? "Mengirim..." : "Kirim sekarang"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
