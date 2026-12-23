// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Box, Button, Collapse, IconButton, Stack, Switch, Tooltip, Typography, useMediaQuery } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import SearchIcon from '@mui/icons-material/ManageSearchRounded';
import RefreshIcon from '@mui/icons-material/RefreshRounded';
import ExpandIcon from '@mui/icons-material/ExpandMoreRounded';
import api from '../services/api';

const states: Record<string, string> = {
  idle: 'Siaga', preparing: 'Menyiapkan…', loading: 'Memuat…', ready: 'Aktif',
  error: 'Belum siap', stopped: 'Berhenti', disabled: 'Nonaktif',
};

interface Props {
  enabled: boolean;
  saved: boolean;
  onChange: (enabled: boolean) => void;
}

export default function AIKnowledgeSearch({ enabled, saved, onChange }: Props) {
  const [expanded, setExpanded] = useState(false);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const show = expanded && enabled && saved;
  const status = useQuery({
    queryKey: ['embedding-status'],
    queryFn: async ({ signal }) => (await api.get<{ state: string }>('/settings/embedding-status', { signal })).data,
    enabled: show,
    staleTime: 0, retry: false,
    refetchInterval: query => {
      if (!show || query.state.error) return false;
      switch (query.state.data?.state) {
        case 'preparing': case 'loading': return 5_000;
        case 'ready': return 15_000;
        default: return false;
      }
    },
  });
  const state = status.isError ? 'error' : status.data?.state;
  return <Box>
    <Stack direction="row" sx={{ alignItems: 'center', gap: 1.25 }}>
      <SearchIcon sx={{ color: 'text.secondary' }} />
      <Typography component="label" htmlFor="ai-search-mode" sx={{ flex: 1, fontSize: 16, fontWeight: 500, cursor: 'pointer' }}>
        Cari berdasarkan makna
      </Typography>
      <Switch id="ai-search-mode" slotProps={{ input: { 'aria-describedby': 'ai-search-detail' } }}
        checked={enabled} onChange={event => onChange(event.target.checked)} />
    </Stack>
    <Box sx={{ pl: 4.25, mt: .5 }}>
      <Typography variant="body2" color="text.secondary" id="ai-search-detail">
        {enabled ? 'Model lokal menelusuri FAQ dan produk.' : 'Hanya kata kunci. Lebih hemat RAM.'}
      </Typography>
      {enabled && saved && <Button size="small" aria-controls="ai-search-status" aria-expanded={show}
        onClick={() => setExpanded(v => !v)} sx={{ mt: .5, ml: -1, px: 1, minHeight: 36 }}
        endIcon={<ExpandIcon sx={{ transform: show ? 'rotate(180deg)' : 'none', transition: reduced ? 'none' : 'transform 180ms' }} />}>
        Status model
      </Button>}
      <Collapse in={show} timeout={reduced ? 0 : 180} unmountOnExit>
        <Stack id="ai-search-status" direction="row" sx={{ gap: 1, alignItems: 'center', pt: 1 }}>
          <Box role="status" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            <Typography variant="body2" sx={{ fontWeight: 500 }}>Google EmbeddingGemma 2</Typography>
            <Typography variant="body2" color="text.secondary">
              {status.isFetching && !state ? 'Memeriksa…' : states[state || ''] || 'Status tidak tersedia'}
            </Typography>
          </Box>
          <Tooltip title="Periksa lagi"><span><IconButton aria-label="Periksa status model" disabled={status.isFetching}
            onClick={() => void status.refetch()}><RefreshIcon fontSize="small" /></IconButton></span></Tooltip>
        </Stack>
      </Collapse>
    </Box>
  </Box>;
}
