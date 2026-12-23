// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useRef, useState } from "react";
import { Box, Button, ButtonBase, CircularProgress, IconButton, Stack, Typography } from "@mui/material";
import AttachFileIcon from "@mui/icons-material/AttachFile";
import FileIcon from "@mui/icons-material/InsertDriveFileOutlined";
import RemoveIcon from "@mui/icons-material/Close";
import DownloadIcon from "@mui/icons-material/DownloadOutlined";
import { downloadFollowUpFile, type FollowUpTask } from "../followUpTasks";

export default function FollowUpFile({
  task, file, onChange, editable, disabled,
}: {
  task?: FollowUpTask;
  file?: File | null;
  onChange: (file?: File | null) => void;
  editable: boolean;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const name = file === undefined ? task?.file_name : file?.name;
  const size = file?.size ?? task?.file_size ?? 0;
  if (!editable && !name) return null;

  return (
    <Box sx={{ mt: 1 }}>
      {name && (
        <Stack direction="row" sx={{ alignItems: "center", pr: editable ? .75 : 0, bgcolor: "action.hover", borderRadius: "12px" }}>
          <ButtonBase type="button" aria-label="Unduh file" title={`Unduh ${name}`} aria-busy={loading}
            disabled={loading || disabled} sx={{ flex: 1, minWidth: 0, textAlign: "left", gap: 1, p: 1, px: 1.5,
              borderRadius: "12px", "&:hover, &.Mui-focusVisible": { bgcolor: "action.selected" } }}
            onClick={async event => {
              const source = file ?? task;
              if (event.detail > 1 || !source || loading) return;
              setLoading(true);
              setError("");
              try { await downloadFollowUpFile(source); }
              catch { setError("File tidak tersedia."); }
              finally { setLoading(false); }
            }}>
            <FileIcon color="primary" fontSize="small" />
            <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
              <Typography component="span" sx={{ display: "block" }} noWrap variant="body2">{name}</Typography>
              <Typography variant="caption" color="text.secondary">
                {size >= 1048576 ? `${(size / 1048576).toFixed(1)} MB` : `${Math.ceil(size / 1024)} KB`}
              </Typography>
            </Box>
            {loading ? <CircularProgress size={18} /> : <DownloadIcon fontSize="small" />}
          </ButtonBase>
          {editable && (
            <IconButton aria-label="Hapus file" disabled={disabled} onClick={() => {
              setError("");
              onChange(task?.file_name ? null : undefined);
            }}>
              <RemoveIcon fontSize="small" />
            </IconButton>
          )}
        </Stack>
      )}
      {editable && !name && (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <input type="file" hidden ref={input} disabled={disabled} onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = "";
            if (!picked) return;
            if (!picked.size || picked.size > 16 * 1024 * 1024) {
              setError(picked.size ? "Maksimal 16 MB." : "File kosong.");
              return;
            }
            setError("");
            onChange(picked);
          }} />
          <Button size="small" variant="outlined" disabled={disabled} startIcon={<AttachFileIcon />} onClick={() => input.current?.click()}>
            Lampirkan file
          </Button>
          {file === null && task?.file_name ?
            <Button size="small" disabled={disabled} onClick={() => { setError(""); onChange(); }}>Urungkan</Button> :
            <Typography variant="caption" color="text.secondary">Maks. 16 MB</Typography>}
        </Stack>
      )}
      {error && <Typography role="alert" variant="caption" color="error">{error}</Typography>}
    </Box>
  );
}
