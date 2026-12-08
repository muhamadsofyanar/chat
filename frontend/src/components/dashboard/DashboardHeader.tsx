// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useState, type ReactNode } from 'react';
import { Autocomplete, Box, Breadcrumbs, Button, Dialog, DialogContent, DialogTitle, IconButton, InputAdornment, Stack, TextField, Tooltip, Typography } from '@mui/material';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import NavigateNextRoundedIcon from '@mui/icons-material/NavigateNextRounded';
import MenuOpenOutlinedIcon from '@mui/icons-material/MenuOpenOutlined';
import MenuOutlinedIcon from '@mui/icons-material/MenuOutlined';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import type { NavGroup } from '../DashboardSidebar';
import { SIDEBAR_DESKTOP_MEDIA } from '../dashboardLayout';

export default function DashboardHeader({ groups, activeTab, collapsed, onToggleSidebar, onNavigate, children }: {
  groups: NavGroup[];
  activeTab: string;
  collapsed: boolean;
  onToggleSidebar: () => void;
  onNavigate: (tab: string) => void;
  children?: ReactNode;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const activeGroup = groups.find(group => group.items.some(item => item.id === activeTab));
  const activeItem = activeGroup?.items.find(item => item.id === activeTab);
  const options = groups.flatMap(group => group.items.map(item => ({ ...item, section: group.section || 'Ruang kerja' })));
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(open => !open);
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  return <Box component="header" sx={{ px: { xs: 2, sm: 3 }, py: { xs: 1.5, sm: 2 }, display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr) auto', lg: children ? 'minmax(0, 1fr) auto auto' : 'minmax(0, 1fr) auto' }, alignItems: 'center', gap: 2, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', flexShrink: 0 }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
        <Tooltip title={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}>
          <IconButton onClick={onToggleSidebar} aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'} sx={{ display: 'none', [SIDEBAR_DESKTOP_MEDIA]: { display: 'inline-flex' } }}>
            {collapsed ? <MenuOutlinedIcon fontSize="small" /> : <MenuOpenOutlinedIcon fontSize="small" />}
          </IconButton>
        </Tooltip>
        <Breadcrumbs aria-label="Lokasi halaman" separator={<NavigateNextRoundedIcon sx={{ fontSize: 16 }} />} sx={{ '& .MuiBreadcrumbs-ol': { flexWrap: 'nowrap' }, '& .MuiBreadcrumbs-li': { minWidth: 0 } }}>
          <Typography variant="body2" noWrap color="text.secondary">{activeGroup?.section || 'Ruang kerja'}</Typography>
          <Typography variant="body2" noWrap sx={{ fontWeight: 500, color: 'text.primary' }}>{activeItem?.label || 'Dashboard'}</Typography>
        </Breadcrumbs>
      </Stack>
      {children && <Box sx={{ gridColumn: { xs: '1 / -1', lg: 'auto' }, gridRow: { xs: 2, lg: 'auto' }, minWidth: 0 }}>{children}</Box>}
      <Button variant="outlined" color="inherit" aria-label="Cari menu" onClick={() => setSearchOpen(true)} startIcon={<SearchOutlinedIcon fontSize="small" />}
        sx={{ color: 'text.secondary', minWidth: 36, px: { xs: 1, sm: 1.5 }, '& .MuiButton-startIcon': { mr: { xs: 0, sm: 1 } }, flexShrink: 0 }}>
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>Cari menu…</Box>
        <Box component="kbd" sx={{ display: { xs: 'none', md: 'inline' }, ml: 3, px: .75, py: .125, border: '1px solid', borderColor: 'divider', borderRadius: .5, fontSize: 10, fontFamily: 'inherit' }}>Ctrl K</Box>
      </Button>
    <Dialog open={searchOpen} onClose={() => setSearchOpen(false)} fullWidth maxWidth="sm" aria-labelledby="menu-search-title" slotProps={{ paper: { sx: { alignSelf: 'flex-start', mt: { xs: 3, sm: '12vh' }, overflow: 'visible' } } }}>
      <DialogTitle id="menu-search-title" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>Buka menu<IconButton aria-label="Tutup pencarian menu" onClick={() => setSearchOpen(false)}><CloseRoundedIcon fontSize="small" /></IconButton></DialogTitle>
      <DialogContent sx={{ pt: '20px !important', overflow: 'visible' }}>
        <Autocomplete options={options} groupBy={item => item.section} getOptionLabel={item => item.label} autoHighlight openOnFocus disablePortal
          noOptionsText="Menu tidak ditemukan" blurOnSelect
          onChange={(_, item) => { if (item) { setSearchOpen(false); onNavigate(item.id); } }}
          filterOptions={(items, state) => items.filter(item => `${item.label} ${item.section}`.toLowerCase().includes(state.inputValue.toLowerCase()))}
          renderInput={params => <TextField {...params} autoFocus placeholder="Ketik nama menu…" slotProps={{ ...params.slotProps, input: { ...params.slotProps.input, startAdornment: <InputAdornment position="start"><SearchOutlinedIcon fontSize="small" /></InputAdornment> }, htmlInput: { ...params.slotProps.htmlInput, 'aria-label': 'Cari halaman' } }} />}
          renderOption={(props, item) => { const { key, ...optionProps } = props; return <Box component="li" key={key} {...optionProps} sx={{ gap: 1.5, minHeight: 44 }}><Box sx={{ display: 'flex', color: 'text.secondary' }}>{item.icon}</Box>{item.label}</Box>; }} />
        <Typography variant="caption" sx={{ display: 'block', mt: 1.5 }}>Gunakan ↑ ↓ untuk memilih, Enter untuk membuka, Esc untuk menutup.</Typography>
      </DialogContent>
    </Dialog>
  </Box>;
}
