// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "./services/api";
import type { ChatMsg } from "./types";

export type FollowUpTask = {
  id: number;
  agent_id: number;
  number: string;
  name: string;
  reason: string;
  draft: string;
  due_at: string;
  status: "pending" | "sending" | "uncertain" | "completed" | "cancelled";
  source: "manual" | "ai";
  source_text: string;
  version: number;
  outcome: string;
  created_at: string;
  updated_at: string;
  completed_at?: string;
};
export type FollowUpView = "today" | "scheduled" | "done";
export type FollowUpDetail = {
  data: FollowUpTask;
  context: { messages: ChatMsg[]; context_token: string };
  opted_out: boolean;
};
export type FollowUpInput = {
  number?: string;
  name?: string;
  reason: string;
  draft: string;
  due_at: string;
  version?: number;
  request_id?: string;
};

export function useFollowUpTasks(
  agentId: number,
  view: FollowUpView,
  search: string,
  page: number,
) {
  return useQuery({
    queryKey: ["follow-up-tasks", agentId, view, search, page],
    queryFn: async () =>
      (
        await api.get(`/agents/${agentId}/follow-up-tasks`, {
          params: { view, q: search, page },
        })
      ).data as {
        data: FollowUpTask[];
        counts: Record<FollowUpView, number>;
        total: number;
        page_size: number;
        server_now?: string;
      },
    enabled: agentId > 0,
    refetchInterval: 15_000,
  });
}

export function useFollowUpDetail(agentId: number, id?: number) {
  return useQuery({
    queryKey: ["follow-up-task", agentId, id],
    queryFn: async () =>
      (await api.get(`/agents/${agentId}/follow-up-tasks/${id}`))
        .data as FollowUpDetail,
    enabled: !!id && agentId > 0,
    staleTime: 0,
    // Explicit reload preserves an operator's unsaved draft. Sending checks the
    // reviewed context on the server and rejects changes since this snapshot.
    refetchOnWindowFocus: false,
  });
}

export function useFollowUpActions(agentId: number) {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["crm-contacts", agentId] });
    void qc.invalidateQueries({ queryKey: ["follow-up-reminders"] });
    void qc.invalidateQueries({ queryKey: ["follow-up-tasks", agentId] });
    void qc.invalidateQueries({ queryKey: ["follow-up-task", agentId] });
  };
  const save = useMutation({
    mutationFn: async ({ id, ...body }: FollowUpInput & { id?: number }) =>
      id
        ? (await api.put(`/agents/${agentId}/follow-up-tasks/${id}`, body)).data
        : (await api.post(`/agents/${agentId}/follow-up-tasks`, body)).data,
    onSuccess: refresh,
  });
  const finish = useMutation({
    mutationFn: async (body: {
      id: number;
      version: number;
      action: "complete" | "cancel";
    }) =>
      (
        await api.post(
          `/agents/${agentId}/follow-up-tasks/${body.id}/finish`,
          body,
        )
      ).data,
    onSuccess: refresh,
  });
  const generate = useMutation({
    mutationFn: async (id: number) =>
      (
        await api.post(
          `/agents/${agentId}/follow-up-tasks/${id}/draft`,
          {},
          { timeout: 70_000 },
        )
      ).data as { draft: string; context_token: string },
  });
  const send = useMutation({
    mutationFn: async (body: {
      id: number;
      version: number;
      draft: string;
      context_token: string;
    }) =>
      (
        await api.post(
          `/agents/${agentId}/follow-up-tasks/${body.id}/send`,
          body,
          { timeout: 30_000 },
        )
      ).data as { ok: boolean; warning?: string },
    onSettled: () => {
      refresh();
      void qc.invalidateQueries({ queryKey: ["conversation", agentId] });
      void qc.invalidateQueries({ queryKey: ["contacts", agentId] });
    },
  });
  return { save, finish, generate, send };
}

export function followUpError(
  error: unknown,
  fallback = "Belum berhasil. Coba lagi.",
) {
  return (
    (error as { response?: { data?: { error?: string } } })?.response?.data
      ?.error || fallback
  );
}
export function followUpDate(value: string) {
  return (
    new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value)) + " WIB"
  );
}
export function followUpLocalInput(value: string) {
  return new Date(new Date(value).getTime() + 7 * 3600_000)
    .toISOString()
    .slice(0, 16);
}
