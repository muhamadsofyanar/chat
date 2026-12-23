// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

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
      action: "claim" | "resolve";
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
