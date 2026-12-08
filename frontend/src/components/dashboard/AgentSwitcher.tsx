// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Autocomplete, Box, Chip, IconButton, Stack, TextField, Tooltip, Typography } from '@mui/material';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import type { Agent } from '../../types';

const statusLabel = (status?: string) => status === 'connected' ? 'Online' : status === 'connecting' ? 'Menyambung…' : status === 'qr' ? 'Scan QR' : status === 'pairing' ? 'Kode penautan' : status ? 'Offline' : 'Status belum tersedia';
const statusColor = (status?: string) => status === 'connected' ? 'success.main' : ['qr', 'connecting', 'pairing'].includes(status || '') ? 'warning.main' : 'text.disabled';

export default function AgentSwitcher({ agents, agentId, statuses, unread, onChange, onManage }: {
  agents: Agent[];
  agentId: number;
  statuses: Record<number, string>;
  unread: Map<number, number>;
  onChange: (id: number) => void;
  onManage?: () => void;
}) {
  const selected = agents.find(agent => agent.id === agentId) || null;
  return <Stack component="section" aria-label="Nomor Customer Service" direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0, width: { xs: '100%', sm: 310 } }}>
    <Autocomplete
      id="active-cs-select" options={agents} value={selected} disableClearable={!!selected}
      size="small" fullWidth openOnFocus
      getOptionLabel={agent => agent.name || `CS ${agent.id}`}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      filterOptions={(options, state) => options.filter(agent => `${agent.name} ${agent.number || ''}`.toLowerCase().includes(state.inputValue.toLowerCase()))}
      onChange={(_, agent) => { if (agent) onChange(agent.id); }}
      noOptionsText="Nomor CS tidak ditemukan"
      slotProps={{ paper: { sx: { border: '1px solid', borderColor: 'divider', boxShadow: 1, mt: .5 } } }}
      renderInput={params => <TextField {...params} label="Nomor CS" placeholder="Cari nama atau nomor" slotProps={{
        ...params.slotProps, input: { ...params.slotProps.input, startAdornment: <Box aria-hidden="true" sx={{ width: 7, height: 7, ml: 1, mr: .5, borderRadius: '50%', bgcolor: statusColor(statuses[agentId]), flexShrink: 0 }} /> },
        htmlInput: { ...params.slotProps.htmlInput },
      }} />}
      renderOption={(props, agent) => {
        const { key, ...optionProps } = props;
        return <Box component="li" key={key} {...optionProps} sx={{ gap: 1.25, py: '10px !important' }}>
          <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: statusColor(statuses[agent.id]), flexShrink: 0 }} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>{agent.name || `CS ${agent.id}`}</Typography>
            <Typography variant="caption" noWrap sx={{ display: 'block' }}>{agent.number ? `+${agent.number.replace(/^\+/, '')} · ` : ''}{statusLabel(statuses[agent.id])}</Typography>
          </Box>
          {!!unread.get(agent.id) && <Chip color="error" label={unread.get(agent.id)} aria-label={`${unread.get(agent.id)} pesan belum dibaca`} />}
        </Box>;
      }}
    />
    {onManage && <Tooltip title="Kelola nomor WhatsApp"><IconButton aria-label="Kelola nomor WhatsApp" onClick={onManage} sx={{ border: '1px solid', borderColor: 'divider' }}><ManageAccountsOutlinedIcon fontSize="small" /></IconButton></Tooltip>}
  </Stack>;
}
