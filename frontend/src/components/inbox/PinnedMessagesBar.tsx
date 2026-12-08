// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useState, type ReactNode } from "react";
import {
  Box,
  Button,
  ButtonBase,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import SyncIcon from "@mui/icons-material/Sync";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import CloseIcon from "@mui/icons-material/Close";
import WhatsAppText from "./WhatsAppText";
import { pinnedMessagePreview, usePinnedMessages } from "../../pinnedMessages";
import type { ChatMsg, HistorySyncStatus } from "../../types";

const pinDate = (date: string) =>
  new Date(date).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function PinnedMessagesBar({
  agentId,
  sender,
  open,
  onOpen,
  onClose,
  onSync,
  syncDisabled,
  syncPending,
  syncStatus,
  canNavigate,
  onNavigate,
  renderMedia,
}: {
  agentId: number;
  sender: string;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSync: () => void;
  syncDisabled: boolean;
  syncPending: boolean;
  syncStatus?: HistorySyncStatus;
  canNavigate: (messageID: string) => boolean;
  onNavigate: (messageID: string) => void;
  renderMedia: (message: ChatMsg, token: string) => ReactNode;
}) {
  const query = usePinnedMessages(agentId, sender);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  const pins = (query.data?.data || []).filter(
    (pin) =>
      !pin.message?.revoked &&
      (!pin.expires_at || Date.parse(pin.expires_at) > now),
  );
  const evidence = syncStatus?.diagnostics;
  const receivedWithoutPins = syncStatus?.state === "completed"
    && syncStatus.sender === sender
    && evidence?.matched_request
    && evidence.pin_events === 0
    && evidence.pin_stubs === 0
    && Date.parse(evidence.received_at) >= Date.parse(syncStatus.started_at || "");
  if (!pins.length && !open && !query.isError) return null;
  return (
    <>
      {query.isError && (
        <Stack
          direction="row"
          sx={{
            alignItems: "center",
            justifyContent: "space-between",
            px: 2,
            py: 0.5,
            bgcolor: "background.paper",
            borderBottom: "1px solid", borderColor: "divider",
          }}
        >
          <Typography variant="caption" color="text.secondary">
            Sematan belum bisa dimuat.
          </Typography>
          <Button
            size="small"
            onClick={() => {
              void query.refetch();
            }}
          >
            Coba lagi
          </Button>
        </Stack>
      )}
      {!query.isError && pins.length > 0 && (
        <ButtonBase
          aria-label={`Lihat ${pins.length} pesan tersemat`}
          onClick={onOpen}
          sx={{
            flexShrink: 0,
            display: "flex",
            gap: 1.25,
            width: "100%",
            px: { xs: 1.5, sm: 2 },
            py: 1,
            textAlign: "left",
            bgcolor: "background.paper",
            borderBottom: "1px solid", borderColor: "divider",
            "&:hover": { bgcolor: "action.hover" },
            "&.Mui-focusVisible": {
              outline: "2px solid", outlineColor: "primary.main",
              outlineOffset: -2,
            },
          }}
        >
          <PushPinOutlinedIcon
            sx={{ fontSize: 20, color: "primary.dark", flexShrink: 0 }}
          />
          <Box
            sx={{
              flex: 1,
              minWidth: 0,
              borderLeft: "3px solid", borderColor: "primary.main",
              pl: 1,
            }}
          >
            <Typography
              sx={{ color: "primary.dark", fontSize: 12, fontWeight: 600 }}
            >
              Pesan tersemat{pins.length > 1 ? ` · ${pins.length}` : ""}
            </Typography>
            <Typography noWrap sx={{ fontSize: 13, color: "text.secondary" }}>
              {pinnedMessagePreview(pins[0])}
            </Typography>
          </Box>
          <KeyboardArrowDownIcon sx={{ color: "text.secondary", fontSize: 20 }} />
        </ButtonBase>
      )}
      <Dialog
        open={open}
        onClose={onClose}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          Pesan tersemat
          <IconButton
            aria-label="Tutup pesan tersemat"
            onClick={onClose}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent
          dividers
          sx={{ bgcolor: "background.default", p: { xs: 1.5, sm: 2 } }}
        >
          {!pins.length && (
            <Stack spacing={1.5} sx={{ py: 1 }}>
              <Typography sx={{ fontWeight: 600 }}>
                {query.isPending ? "Memuat sematan…" : query.isError ? "Sematan belum bisa dimuat" : "Belum ada sematan yang tersimpan"}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {query.isError
                  ? "Data sematan belum dapat dibaca. Coba muat ulang."
                  : syncPending
                    ? "Menunggu riwayat dari WhatsApp. Sematan akan tampil setelah datanya diterima."
                    : receivedWithoutPins
                      ? "Paket riwayat diterima, tetapi tidak memuat data sematan. Ini belum memastikan bahwa tidak ada sematan di WhatsApp."
                      : "Pesan yang disematkan di WhatsApp tampil di sini setelah data sematannya diterima. Anda bisa mencoba sinkronkan riwayat."}
              </Typography>
              {!query.isPending && !query.isError && !syncPending && (
                <Typography variant="body2" color="text.secondary">
                  Jika sematan lama belum muncul setelah sinkronisasi, coba lepas lalu sematkan kembali pesan yang sama di WhatsApp.
                </Typography>
              )}
              {syncStatus?.state === "failed" && !query.isError && (
                <Typography variant="body2" color="error.main">
                  {syncStatus.error || "Permintaan sinkronisasi belum berhasil. Silakan coba lagi."}
                </Typography>
              )}
              {query.isError
                ? <Button variant="outlined" sx={{ alignSelf: "flex-start" }} onClick={() => { void query.refetch(); }}>Muat ulang sematan</Button>
                : <Button variant="outlined" startIcon={<SyncIcon />} disabled={syncDisabled || query.isPending} onClick={onSync} sx={{ alignSelf: "flex-start" }}>
                  {syncPending ? "Menyinkronkan…" : "Sinkronkan riwayat"}
                </Button>}
            </Stack>
          )}
          <Stack spacing={1.5}>
            {pins.map((pin) => (
              <Paper
                key={pin.message_id}
                variant="outlined"
                sx={{ p: 1.5, borderRadius: "6px", minWidth: 0 }}
              >
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: "block", mb: 1 }}
                >
                  Disematkan {pinDate(pin.pinned_at)}
                  {pin.expires_at ? ` · hingga ${pinDate(pin.expires_at)}` : ""}
                </Typography>
                {pin.message ? (
                  <>
                    {[
                      "image",
                      "video",
                      "audio",
                      "document",
                      "sticker",
                    ].includes(pin.message.media_type) && (
                      <Box sx={{ mb: 1, minWidth: 0 }}>
                        {renderMedia(
                          pin.message,
                          query.data?.media_token || "",
                        )}
                      </Box>
                    )}
                    <Box
                      sx={{
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                        fontSize: 14,
                        lineHeight: 1.5,
                      }}
                    >
                      <WhatsAppText text={pinnedMessagePreview(pin)} />
                    </Box>
                    {canNavigate(pin.message_id) && (
                      <Button
                        size="small"
                        variant="text"
                        sx={{ mt: 1 }}
                        onClick={() => {
                          onClose();
                          onNavigate(pin.message_id);
                        }}
                      >
                        Lihat di chat
                      </Button>
                    )}
                  </>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    Pesan sudah disematkan di WhatsApp, tetapi isinya belum
                    tersedia di riwayat yang tersimpan.
                  </Typography>
                )}
              </Paper>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 2, py: 1.5 }}>
          <Button onClick={onClose}>Tutup</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
