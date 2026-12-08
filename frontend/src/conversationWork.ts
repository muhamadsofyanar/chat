// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "./services/api";

export type ConversationWork = {
  sender: string;
  assigned_user_id: number;
  assigned_name: string;
  status: "open" | "resolved";
  waiting_since: string | null;
  due_at: string | null;
  overdue: boolean;
  version: number;
};
export type ConversationWorkData = {
  data: ConversationWork[];
  operators: { id: number; name: string }[];
  current_user_id: number;
  can_manage: boolean;
  sla_minutes: number;
};
export type WorkFilter = "all" | "mine" | "unassigned" | "overdue" | "resolved";

export function useConversationWork(agentId: number) {
  return useQuery({
    queryKey: ["conversation-work", agentId],
    queryFn: async () =>
      (await api.get(`/agents/${agentId}/conversation-work`))
        .data as ConversationWorkData,
    enabled: agentId > 0,
    refetchInterval: 15_000,
  });
}

export function useConversationWorkActions(agentId: number) {
  const qc = useQueryClient();
  const refresh = () => {
    for (const key of [
      "conversation-work",
      "contacts",
      "conversation",
      "conversation-brief",
      "handoffs",
    ])
      void qc.invalidateQueries({ queryKey: [key, agentId] });
  };
  const change = useMutation({
    mutationFn: async (body: {
      sender: string;
      action: "claim" | "transfer" | "resolve";
      assigned_user_id?: number;
      version: number;
    }) =>
      (
        await api.post(
          `/agents/${agentId}/conversation-work/${encodeURIComponent(body.sender)}`,
          body,
        )
      ).data,
    onSettled: refresh,
  });
  const saveSLA = useMutation({
    mutationFn: async (minutes: number) =>
      (
        await api.put(`/agents/${agentId}/conversation-work-settings`, {
          minutes,
        })
      ).data,
    onSuccess: refresh,
  });
  return { change, saveSLA };
}

export function matchesWorkFilter(
  row: ConversationWork | undefined,
  filter: WorkFilter,
  userID: number,
) {
  if (filter === "mine")
    return row?.status === "open" && row.assigned_user_id === userID;
  if (filter === "unassigned")
    return (
      row?.status === "open" &&
      row.assigned_user_id === 0
    );
  if (filter === "overdue") return row?.status === "open" && row.overdue;
  if (filter === "resolved") return row?.status === "resolved";
  return true;
}

export function workTiming(row: ConversationWork | undefined, now: number) {
  if (row?.status === "resolved") return "Selesai";
  if (!row?.waiting_since)
    return row?.assigned_user_id ? "Sedang ditangani" : "Belum ditugaskan";
  if (!row.due_at) return "Menunggu balasan";
  const minutes = Math.ceil((Date.parse(row.due_at) - now) / 60_000);
  return minutes > 0
    ? `Balas dalam ${minutes} mnt`
    : `Terlambat ${Math.max(1, -minutes)} mnt`;
}
