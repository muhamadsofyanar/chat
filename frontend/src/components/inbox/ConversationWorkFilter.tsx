// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import TimerOutlinedIcon from "@mui/icons-material/TimerOutlined";
import { followUpError } from "../../followUpTasks";
import {
  matchesWorkFilter,
  useConversationWorkActions,
  type ConversationWorkData,
  type WorkFilter,
} from "../../conversationWork";

export default function ConversationWorkFilter({
  agentId,
  value,
  onChange,
  data,
}: {
  agentId: number;
  value: WorkFilter;
  onChange: (value: WorkFilter) => void;
  data?: ConversationWorkData;
}) {
  const { saveSLA } = useConversationWorkActions(agentId);
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState(15);
  const [error, setError] = useState("");
  return (
    <>
      <Stack direction="row" spacing={0} sx={{ alignItems: "center", width: "100%", minWidth: 0, "& .MuiSelect-select": { fontSize: 12, py: "8px" }, "& .MuiIconButton-root": { p: 0.5 } }}>
        <FormControl fullWidth size="small">
          <InputLabel id="work-filter-label">Penanganan chat</InputLabel>
          <Select
            labelId="work-filter-label"
            label="Penanganan chat"
            value={value}
            renderValue={value => ({ all: "Semua chat", mine: "Chat saya", unassigned: "Belum ditangani", overdue: "Terlambat", resolved: "Selesai" }[value])}
            onChange={(e) => onChange(e.target.value as WorkFilter)}
          >
            {(
              [
                ["all", "Semua percakapan"],
                ["mine", "Chat Saya"],
                ["unassigned", "Belum ditangani"],
                ["overdue", "Terlambat dibalas"],
                ["resolved", "Selesai"],
              ] as const
            ).map(([filter, label]) => {
              const count = (data?.data || []).filter((row) =>
                matchesWorkFilter(row, filter, data?.current_user_id || 0),
              ).length;
              return (
                <MenuItem value={filter} key={filter}>
                  {label}
                  {filter !== "all" && data ? ` (${count})` : ""}
                </MenuItem>
              );
            })}
          </Select>
        </FormControl>
        {data?.can_manage && (
          <Tooltip title="Target waktu balas">
            <IconButton
              aria-label="Atur target waktu balas"
              onClick={() => {
                setMinutes(data.sla_minutes);
                setError("");
                setOpen(true);
              }}
            >
              <TimerOutlinedIcon />
            </IconButton>
          </Tooltip>
        )}
      </Stack>
      <Dialog
        open={open}
        onClose={saveSLA.isPending ? undefined : () => setOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Target waktu balas</DialogTitle>
        <DialogContent dividers>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Chat yang belum dibalas akan ditandai saat melewati target. Riwayat
            lama tidak memulai hitungan baru.
          </Typography>
          <TextField
            fullWidth
            label="Target (menit)"
            type="number"
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            slotProps={{ htmlInput: { min: 0, max: 1440 } }}
            helperText="Isi 0 untuk menonaktifkan. Maksimal 1.440 menit."
          />
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", mt: 2 }}
          >
            Dihitung sejak pesan masuk. Berlaku untuk antrean baru.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setOpen(false)}>Batal</Button>
          <Button
            variant="contained"
            disabled={
              saveSLA.isPending ||
              minutes < 0 ||
              minutes > 1440 ||
              !Number.isInteger(minutes)
            }
            onClick={async () => {
              try {
                await saveSLA.mutateAsync(minutes);
                setOpen(false);
              } catch (err) {
                setError(followUpError(err));
              }
            }}
          >
            Simpan target
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
