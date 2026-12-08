// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';
import { useAgents, useAgentStatuses } from '../../hooks';

export function useBroadcastRotation(agentId: number) {
  const agentsQuery = useAgents();
  const statusesQuery = useAgentStatuses();
  const agents = agentsQuery.data ?? [];
  const statuses = statusesQuery.data ?? {};
  const [selection, setSelection] = useState({ agentId, ids: [] as number[] });
  // Scope the draft to its primary sender, including switching away and back.
  if (selection.agentId !== agentId) setSelection({ agentId, ids: [] });
  const ids = selection.agentId === agentId ? selection.ids : [];
  const pool = [agentId, ...ids];
  const known = new Set(agents.map(agent => agent.id));
  const unavailable = ids.filter(id => !known.has(id) || statuses[id] !== 'connected');
  const checking = agentsQuery.isPending || statusesQuery.isPending;
  const failed = agentsQuery.isError || statusesQuery.isError;
  const problem = checking ? 'Sedang memeriksa nomor pengirim…'
    : failed ? 'Status nomor belum bisa diperiksa. Coba periksa kembali.'
      : !known.has(agentId) ? 'Nomor utama tidak tersedia untuk akun ini.'
        : statuses[agentId] !== 'connected' ? 'Hubungkan nomor utama sebelum memulai Blast.'
          : unavailable.length ? 'Ada nomor tambahan yang belum tersambung atau tidak tersedia. Hubungkan kembali atau batalkan pilihannya.'
            : '';
  return {
    agentId, agents, statuses, ids, pool, problem, checking, failed,
    setIds: (next: number[]) => setSelection({ agentId, ids: next }),
    refresh: () => { void agentsQuery.refetch(); void statusesQuery.refetch(); },
    // A changed configuration remounts the simulator, discarding old results and
    // ignoring responses still in flight for a previous selection or connection.
    simulationKey: JSON.stringify([pool.map(id => [id, known.has(id), statuses[id]]), checking, failed]),
  };
}
