// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Autocomplete, Box, Chip, IconButton, Stack, TextField, Tooltip, Typography } from '@mui/material';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import type { Agent } from '../../types';
import { whatsappStatusLabel } from '../../services/whatsappConnection';

const statusColor = (status?: string) => status === 'connected' ? 'success.main' : ['qr', 'connecting', 'pairing'].includes(status || '') ? 'warning.main' : 'text.disabled';

export default function AgentSwitcher({ agents, agentId, statuses, unread, onChange, onManage, compact = false }: {
  compact?: boolean;
  agents: Agent[];
  agentId: number;
  statuses: Record<number, string>;
  unread: Map<number, number>;
  onChange: (id: number) => void;
  onManage?: () => void;
}) {
  const selected = agents.find(agent => agent.id === agentId) || null;
  return <Stack component="section" aria-label="Nomor Customer Service" direction="row" spacing={compact ? 0.25 : 1} sx={{ alignItems: 'center', minWidth: 0, width: '100%' }}>
    <Autocomplete
      id="active-cs-select" options={agents} value={selected} disableClearable={!!selected}
      size="small" fullWidth openOnFocus
      sx={compact ? { minWidth: 0, maxWidth: 200,
        '& .MuiOutlinedInput-root': { minHeight: 36, fontSize: 13, py: 0.25, borderRadius: '20px',
          '& fieldset': { borderColor: 'transparent' }, '&:hover': { bgcolor: 'action.hover' } },
        '& .MuiAutocomplete-input': { minWidth: '0 !important', textOverflow: 'ellipsis' },
        '& .MuiAutocomplete-popupIndicator': { minWidth: '28px !important', minHeight: '28px !important', p: .25 },
        '& .MuiOutlinedInput-root.MuiInputBase-root': { pr: '34px', pl: .5 },
        '@media (max-width: 359px)': { '& .MuiAutocomplete-input': { fontSize: 12 } },
      } : {
        minWidth: 0, '& .MuiOutlinedInput-root': { height: 42, borderRadius: '24px', bgcolor: 'transparent', py: 0, fontWeight: 500,
          '& fieldset': { borderColor: 'divider' }, '& .MuiAutocomplete-input': { pl: .75, minWidth: 0 } },
        '& .MuiAutocomplete-endAdornment': { right: '8px !important' },
        '& .MuiAutocomplete-popupIndicator': { minWidth: 30, minHeight: 30, p: .5 },
      }}
      getOptionLabel={agent => agent.name || `CS ${agent.id}`}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      filterOptions={(options, state) => options.filter(agent => `${agent.name} ${agent.number || ''}`.toLowerCase().includes(state.inputValue.toLowerCase()))}
      onChange={(_, agent) => { if (agent) onChange(agent.id); }}
      noOptionsText="Nomor CS tidak ditemukan"
      slotProps={{ paper: { sx: { minWidth: 238, borderRadius: '16px', boxShadow: 'var(--workspace-shadow)', mt: .75 } } }}
      renderInput={params => <TextField {...params} placeholder="Cari nama atau nomor" slotProps={{
        ...params.slotProps, input: { ...params.slotProps.input, startAdornment: <Box aria-hidden="true" sx={{ width: 7, height: 7, ml: 1, mr: .5, borderRadius: '50%', bgcolor: statusColor(statuses[agentId]), flexShrink: 0 }} /> },
        htmlInput: { ...params.slotProps.htmlInput, 'aria-label': compact ? 'Nomor WhatsApp' : 'Nomor CS', title: selected?.name },
      }} />}
      renderOption={(props, agent) => {
        const { key, ...optionProps } = props;
        return <Box component="li" key={key} {...optionProps} sx={{ gap: 1.25, py: '10px !important' }}>
          <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: statusColor(statuses[agent.id]), flexShrink: 0 }} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>{agent.name || `CS ${agent.id}`}</Typography>
            <Typography variant="caption" noWrap sx={{ display: 'block' }}>{agent.number ? `+${agent.number.replace(/^\+/, '')} · ` : ''}{whatsappStatusLabel(statuses[agent.id])}</Typography>
          </Box>
          {!!unread.get(agent.id) && <Chip color="error" label={unread.get(agent.id)} aria-label={`${unread.get(agent.id)} pesan belum dibaca`} />}
        </Box>;
      }}
    />
    {onManage && <Tooltip title="Kelola nomor WhatsApp"><IconButton size={compact ? 'small' : 'medium'} aria-label="Kelola nomor WhatsApp" onClick={onManage} sx={{ flexShrink: 0, color: 'text.secondary' }}><ManageAccountsOutlinedIcon fontSize="small" /></IconButton></Tooltip>}
  </Stack>;
}
