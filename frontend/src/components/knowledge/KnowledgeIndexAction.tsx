// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@mui/material';
import { useKnowledgeUsage } from '../../hooks';
import api from '../../services/api';
import { swalToast } from '../../services/swal';

export default function KnowledgeIndexAction({ agentId }: { agentId: number }) {
  const qc = useQueryClient();
  const { data: status, isPending } = useKnowledgeUsage(agentId);
  const rebuild = useMutation({
    mutationFn: () => api.post(`/agents/${agentId}/knowledge/reindex`),
    onSuccess: async () => {
      const queryKey = ['agent', agentId, 'knowledge-usage'];
      qc.setQueryData(queryKey, current => ({ ...(current as object || {}), indexing: true }));
      await qc.invalidateQueries({ queryKey });
      await qc.invalidateQueries({ queryKey: ['agent', agentId, 'ai-readiness'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      swalToast(err.response?.data?.error || 'Pencarian belum bisa diperbarui. Coba lagi.', 'error'),
  });
  useEffect(() => {
    if (status?.search_status === 'ready' && !status.indexing) {
      void qc.invalidateQueries({ queryKey: ['agent', agentId, 'ai-readiness'] });
    }
  }, [agentId, qc, status?.indexing, status?.search_status]);

  const preparing = isPending || rebuild.isPending || status?.indexing;
  return <Button size="small" disabled={!!preparing} onClick={() => rebuild.mutate()}>
    {preparing ? 'Menyiapkan…' : 'Perbarui'}
  </Button>;
}
