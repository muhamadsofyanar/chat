// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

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
  FormControlLabel,
  IconButton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesomeOutlined";
import BellIcon from "@mui/icons-material/NotificationsNoneRounded";
import CloseIcon from "@mui/icons-material/CloseRounded";
import FollowUpFile from "./FollowUpFile";
import WhatsAppEditor from "./WhatsAppEditor";
import SendIcon from "@mui/icons-material/SendOutlined";
import { useCrmContacts } from "../hooks";
import { normalizePhone, isValidPhone } from "../services/phone";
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
  const [file, setFile] = useState<File | null>();
  const [fileApproval, setFileApproval] = useState("");
  const [messageApproval, setMessageApproval] = useState("");
  const [error, setError] = useState("");
  const requestId = useRef(crypto.randomUUID());
  const loadedVersion = useRef(0);
  const task = detail.data?.data;
  // A check made for an earlier conversation or attachment cannot authorize a new one.
  const contextToken = detail.data?.context.context_token;
  const reviewKey = task && contextToken ? `${task.id}:${task.version}:${contextToken}` : "";
  const reviewed = !!reviewKey && messageApproval === reviewKey;
  const includeFile = !!reviewKey && fileApproval === reviewKey;
  const pending =
    save.isPending || send.isPending || finish.isPending || generate.isPending;
  const editable = !task || task.status === "pending";
  const unsaved = !!task && (file !== undefined || reason !== task.reason || due !== followUpLocalInput(task.due_at));
  const invalid = reason.length > 1000 || draft.length > 4000;
  const done = task?.status === "completed" || task?.status === "cancelled";
  useEffect(() => {
    if (task && loadedVersion.current !== task.version) {
      loadedVersion.current = task.version;
      setNumber(task.number);
      setName(task.name);
      setReason(task.reason);
      setDraft(task.draft);
      setDue(followUpLocalInput(task.due_at));
      setFile(undefined);
      setFileApproval("");
      setMessageApproval("");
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
      setError("Isi catatan untuk CS.");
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
        file,
      });
      onSaved(
        taskId
          ? "Pengingat diperbarui."
          : "Pengingat tersimpan.",
      );
    } catch (err) {
      fail(err);
    }
  };
  const sendTask = async () => {
    if (!task || !detail.data || !reviewed || unsaved || invalid || !editable) return;
    setError("");
    try {
      const result = await send.mutateAsync({
        id: task.id,
        version: task.version,
        draft,
        context_token: detail.data.context.context_token,
        include_file: !!task.file_name && includeFile,
      });
      onSaved(
        result.warning || "Pesan terkirim.",
      );
    } catch (err) {
      fail(err);
      setFileApproval("");
      setMessageApproval("");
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
      setMessageApproval("");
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
            maxHeight: "calc(100dvh - 24px)",
            maxWidth: 620,
            borderRadius: { xs: "20px", sm: "28px" },
            bgcolor: "background.paper",
            backgroundImage: "none",
            "& .MuiButton-root": { borderRadius: "999px", whiteSpace: "nowrap" },
            "& .MuiOutlinedInput-root": { borderRadius: "12px", minWidth: 0 },
            "& .MuiTextField-root": { minWidth: 0 },
            "& .MuiFormControlLabel-label": { fontSize: 14 },
          },
        },
      }}
    >
      <DialogTitle
        id="follow-up-dialog-title"
        sx={{ px: { xs: 2, sm: 3 }, py: 2, display: "flex", alignItems: "center", gap: 1.5, fontSize: { xs: 18, sm: 21 } }}
      >
        <Box component="span" sx={{ display: "grid", placeItems: "center", color: "primary.main", bgcolor: "action.selected", borderRadius: "14px", width: 40, height: 40, flexShrink: 0 }}>
          <BellIcon />
        </Box>
        {taskId ? "Tinjau tindak lanjut" : "Tambah pengingat"}
        <IconButton aria-label="Tutup" sx={{ ml: "auto" }} disabled={pending} onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ p: { xs: 2, sm: 3 }, overscrollBehavior: "contain" }}>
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
          <Stack spacing={taskId ? 1.5 : 2}>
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
                        setMessageApproval("");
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
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 1fr) 232px" }, alignItems: "center", gap: 2 }}>
              {task || initialContact ? (
                <Stack direction="row" sx={{ alignItems: "center", minWidth: 0, gap: 1 }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="subtitle2" title={name} noWrap>{name || "Pelanggan"}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
                      +{number.replace(/^\+/, "")}
                    </Typography>
                  </Box>
                  {task && (
                    <Button size="small" disabled={pending} onClick={() => { onClose(); onOpenChat(number); }}>
                      Buka chat
                    </Button>
                  )}
                </Stack>
              ) : (
                <Autocomplete
                  size="small"
                  disabled={pending}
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
                      placeholder="Nama atau nomor WhatsApp"
                    />
                  )}
                />
              )}
              <TextField
                fullWidth
                size="small"
                label="Ingatkan CS (WIB)"
                type="datetime-local"
                value={due}
                onChange={(e) => { setDue(e.target.value); setMessageApproval(""); }}
                disabled={!editable || pending}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Box>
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
                Pelanggan memilih STOP. Pengiriman dinonaktifkan.
              </Alert>
            )}
            {(task?.status === "uncertain" || task?.status === "sending") && (
              <Alert severity="warning">
                Cek status di Inbox. Pesan tidak dikirim ulang.
              </Alert>
            )}
            <Box>
              <Typography variant="subtitle2" sx={{ mb: .75 }}>Catatan untuk CS</Typography>
              <WhatsAppEditor
                compact
                label="Catatan untuk CS"
                placeholder="Contoh: Cek stok sebelum menghubungi pelanggan"
                value={reason}
                onChange={(value) => { setReason(value); setMessageApproval(""); }}
                rows={2}
                maxLength={1000}
                error={reason.length > 1000}
                disabled={!editable || pending}
              />
              <FollowUpFile
                task={task}
                file={file}
                editable={editable}
                disabled={pending}
                onChange={(value) => {
                  setFile(value);
                  setMessageApproval("");
                  setFileApproval("");
                }}
              />
              {editable && task?.file_name && file === undefined && (
                <FormControlLabel
                  sx={{ mx: 0 }}
                  control={<Checkbox
                    checked={includeFile}
                    disabled={pending || unsaved || detail.data?.opted_out}
                    onChange={(e) => { setFileApproval(e.target.checked ? reviewKey : ""); setMessageApproval(""); }}
                  />}
                  label="Sertakan file untuk pelanggan"
                />
              )}
            </Box>
            {!!detail.data?.context.messages.length && (
                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    Percakapan terakhir
                  </Typography>
                  <Box
                    sx={{
                      maxHeight: 150,
                      overflowY: "auto",
                      p: 1.5,
                      bgcolor: "action.hover",
                      borderRadius: "12px",
                    }}
                  >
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
            )}
            <Box>
              <Stack
                direction="row"
                useFlexGap
                sx={{
                  justifyContent: "space-between",
                  alignItems: "center", flexWrap: "wrap", gap: .5,
                  mb: .75,
                }}
              >
                <Typography variant="subtitle2">
                  Pesan untuk pelanggan
                  {!taskId && <Typography component="span" variant="body2" color="text.secondary"> (opsional)</Typography>}
                </Typography>
                {taskId && editable && (
                  <Button
                    variant="text"
                    size="small"
                    startIcon={
                      generate.isPending ? (
                        <CircularProgress size={16} />
                      ) : (
                        <AutoAwesomeIcon />
                      )
                    }
                    disabled={pending || detail.data?.opted_out}
                    onClick={generateDraft}
                  >
                    Susun dengan AI
                  </Button>
                )}
              </Stack>
              <WhatsAppEditor
                compact
                label="Pesan untuk pelanggan"
                rows={taskId ? 3 : 2}
                value={draft}
                maxLength={4000}
                error={draft.length > 4000}
                onChange={(value) => { setDraft(value); setMessageApproval(""); }}
                disabled={!editable || pending}
                placeholder="Tulis pesan…"
              />
              {editable && (
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .75 }}>
                  {taskId ? "Draf AI menggunakan saldo API." : "Pesan ke pelanggan tidak dikirim otomatis."}
                </Typography>
              )}
            </Box>
            {invalid && <Alert severity="error">{reason.length > 1000 ? "Catatan maksimal 1.000 karakter." : "Pesan maksimal 4.000 karakter."}</Alert>}
            {taskId && !done && (
              <Stack
                direction="row"
                spacing={1}
                useFlexGap
                sx={{ flexWrap: "wrap" }}
              >
                <Button
                  variant="outlined"
                  size="small"
                  disabled={pending}
                  onClick={() => finishTask("complete")}
                >
                  Sudah ditangani
                </Button>
                <Button
                  color="inherit"
                  size="small"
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
      <DialogActions disableSpacing sx={{ px: { xs: 2, sm: 3 }, py: { xs: 1, sm: 1.75 }, gap: 1, rowGap: .5, flexWrap: "wrap" }}>
        {task && editable && !detail.data?.opted_out && (
          <Box sx={{ mr: "auto", flexBasis: { xs: "100%", sm: "auto" } }}>
            {unsaved ? (
              <Typography variant="body2" color="text.secondary">Simpan perubahan dahulu.</Typography>
            ) : (
              <FormControlLabel
                sx={{ my: 0, ml: -1, mr: 0 }}
                control={<Checkbox
                  checked={reviewed}
                  disabled={pending || !draft.trim()}
                  onChange={(e) => setMessageApproval(e.target.checked ? reviewKey : "")}
                />}
                label="Saya sudah memeriksa pesan"
              />
            )}
          </Box>
        )}
        {(!taskId || !editable) && (
          <Button color="inherit" disabled={pending} onClick={onClose}>
            {taskId ? "Tutup" : "Batal"}
          </Button>
        )}
        {editable && (!taskId || !!task) && (
          <Button
            variant={taskId ? "outlined" : "contained"}
            disabled={pending || invalid || (taskId !== undefined && !task)}
            onClick={saveTask}
          >
            {save.isPending ? "Menyimpan…" : taskId ? "Simpan" : "Simpan pengingat"}
          </Button>
        )}
        {taskId && task?.status === "pending" && (
          <Button
            variant="contained"
            startIcon={<SendIcon />}
            disabled={
              pending || invalid || unsaved || !reviewed || !draft.trim() || detail.data?.opted_out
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
