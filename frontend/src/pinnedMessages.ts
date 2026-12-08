// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useQuery } from "@tanstack/react-query";
import api from "./services/api";
import type { ChatMsg } from "./types";

export type PinnedMessage = {
  message_id: string;
  pinned_at: string;
  expires_at: string | null;
  message: ChatMsg | null;
};

export function usePinnedMessages(agentId: number, sender: string) {
  return useQuery({
    queryKey: ["pinned-messages", agentId, sender],
    queryFn: async ({ signal }) =>
      (
        await api.get(`/agents/${agentId}/pinned-messages`, {
          params: { sender },
          signal,
        })
      ).data as { data: PinnedMessage[]; sender: string; media_token: string },
    enabled: agentId > 0 && Boolean(sender),
    refetchInterval: 30_000,
    staleTime: 4_000,
    retry: false,
  });
}

export function pinnedMessagePreview(pin: PinnedMessage) {
  const message = pin.message;
  if (!message) return "Isi pesan belum tersedia di riwayat.";
  if (message.revoked) return "Pesan ini dihapus";
  return (
    (message.message || message.reply || "").trim() ||
    {
      image: "Foto",
      video: "Video",
      audio: "Pesan suara",
      document: "Dokumen",
      sticker: "Stiker",
      location: "Lokasi",
    }[message.media_type] ||
    "Pesan"
  );
}
