// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useState, type ReactNode } from 'react';
import {
  Autocomplete, Avatar, Box, ButtonBase, IconButton, InputAdornment,
  Stack, TextField, Tooltip, Typography, useMediaQuery,
} from '@mui/material';
import ServiceIcon from '@mui/icons-material/AssignmentOutlined';
import SearchIcon from '@mui/icons-material/SearchRounded';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import MenuIcon from '@mui/icons-material/MenuRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import ScheduleIcon from '@mui/icons-material/ScheduleOutlined';
import GreetingIcon from '@mui/icons-material/WavingHandOutlined';
import KnowledgeIcon from '@mui/icons-material/MenuBookOutlined';
import PhoneIcon from '@mui/icons-material/PhonelinkSetupOutlined';
import type { NavGroup } from '../DashboardSidebar';
import ThemeToggle from '../common/ThemeToggle';
import { SIDEBAR_DESKTOP_QUERY } from '../dashboardLayout';
import { WorkspaceBrand } from './WorkspaceBrand';

type HeaderProps = {
  groups: NavGroup[];
  collapsed: boolean;
  mobileOpen: boolean;
  userName: string;
  onToggleSidebar: () => void;
  onNavigate: (destination: string) => void;
  onProfileMenu: (anchor: HTMLElement) => void;
  profileOpen?: boolean;
  onQuickSettings: () => void;
  children?: ReactNode;
};

const shortcuts = [
  { id: 'numbers', label: 'Kelola nomor WhatsApp', icon: <PhoneIcon />, terms: 'qr scan tautkan pairing koneksi cs', parent: 'settings' },
  { id: 'knowledge', label: 'Pengetahuan AI', icon: <KnowledgeIcon />, terms: 'bahan jawaban knowledge base faq', parent: 'agent-ai' },
  { id: 'ai-services', label: 'Layanan AI', icon: <ServiceIcon />, terms: 'booking formulir form pendaftaran konsultasi permintaan data', parent: 'agent-ai' },
  { id: 'hours', label: 'Jam kerja', icon: <ScheduleIcon />, terms: 'jam layanan jadwal operasional pesan di luar jam', parent: 'settings' },
  { id: 'greeting', label: 'Sapaan otomatis', icon: <GreetingIcon />, terms: 'salam pesan pembuka greeting', parent: 'settings' },
];
const terms: Record<string, string> = {
  api: 'webhook api key token developer', 'ai-model': 'provider model openrouter deepseek mesin',
  'agent-ai': 'instruksi persona profil bot gaya bahasa', team: 'hak akses anggota tim pengguna',
  settings: 'pengaturan konfigurasi otomasi', inbox: 'percakapan pesan chat', broadcast: 'pesan massal kirim',
};

export default function DashboardHeader({ groups, collapsed, mobileOpen, userName,
  onToggleSidebar, onNavigate, onProfileMenu, profileOpen = false, onQuickSettings, children }: HeaderProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const desktop = useMediaQuery(SIDEBAR_DESKTOP_QUERY);
  const small = useMediaQuery('(max-width: 759px)');
  const searchLabel = !desktop && !small ? 'Cari menu' : 'Telusuri menu dan pengaturan';
  const pages = groups.flatMap(group => group.items.map(item => ({
    ...item, section: group.section || 'Ruang kerja', terms: terms[item.id] || '',
  })));
  const options = [...pages, ...shortcuts.filter(link => pages.some(page => page.id === link.parent))
    .map(link => ({ ...link, section: 'Akses cepat' }))];
  const menuLabel = desktop ? (collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar') : 'Buka menu';
  const go = (id: string) => { setSearchOpen(false); onNavigate(id); };
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
        event.preventDefault();
        setSearchOpen(open => !open);
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  return <Box component="header" sx={{
    display: 'flex', flexWrap: small ? 'wrap' : 'nowrap', alignItems: 'center',
    minHeight: small ? 60 : 72, pb: small && children ? 1.25 : 0,
    pr: { xs: 1.25, sm: 2 }, pl: { xs: 1, sm: 2 }, flexShrink: 0,
    position: 'sticky', top: 0, zIndex: 1100, bgcolor: 'background.default', gap: { xs: .5, sm: 1 },
  }}>
    <Stack direction="row" sx={{ alignItems: 'center', gap: { xs: .25, sm: 1 }, flexShrink: 0, width: desktop ? 'calc(var(--sidebar-width) - 24px)' : 'auto' }}>
      <Tooltip title={menuLabel}><IconButton aria-label={menuLabel} aria-expanded={desktop ? !collapsed : mobileOpen}
        aria-controls={desktop || mobileOpen ? 'dashboard-navigation' : undefined} onClick={onToggleSidebar}
        sx={{ width: 44, height: 44, color: 'text.secondary' }}><MenuIcon /></IconButton></Tooltip>
      <ButtonBase aria-label="Beranda ChatLoop" onClick={() => go(pages[0].id)} sx={{ borderRadius: 1, minHeight: 44 }}>
        <WorkspaceBrand />
      </ButtonBase>
    </Stack>

    <Box sx={{
      flex: 1, minWidth: 0, maxWidth: small ? 'none' : 760, mr: 'auto', display: 'flex', justifyContent: small ? 'flex-end' : 'flex-start',
      ...(!desktop && searchOpen && { position: 'absolute', top: small ? 6 : 12, left: 8, right: 8, maxWidth: 'none', zIndex: 1 }),
    }}>
      {!searchOpen ? <ButtonBase aria-label="Cari menu" onClick={() => setSearchOpen(true)} sx={{
        width: small ? 42 : '100%', height: small ? 42 : 48, borderRadius: '28px', bgcolor: small ? 'transparent' : 'var(--workspace-search)',
        px: small ? 0 : desktop ? 2 : 1.5, gap: desktop ? 1.75 : 1, color: 'text.secondary', '&:hover': { bgcolor: 'action.hover' },
      }}>
        <SearchIcon />
        {!small && <>
          <Typography noWrap sx={{ flex: 1, fontSize: 16, textAlign: 'left' }}>{searchLabel}</Typography>
          <Box component="kbd" sx={{ display: { xs: 'none', lg: 'block' }, fontFamily: 'inherit', fontSize: 12, px: .875, py: .25,
            border: '1px solid', borderColor: 'action.disabled', borderRadius: '6px' }}>
            {/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}
          </Box>
        </>}
      </ButtonBase> : <Autocomplete
        options={options} getOptionLabel={item => item.label} groupBy={item => item.section}
        autoHighlight openOnFocus fullWidth forcePopupIcon={false} blurOnSelect clearOnEscape
        noOptionsText="Menu tidak ditemukan" onClose={(_, reason) => { if (reason !== 'selectOption') setSearchOpen(false); }}
        onChange={(_, item) => { if (item) go(item.id); }}
        filterOptions={(items, state) => items.filter(item => [item.label, item.section, item.terms].join(' ').toLowerCase().includes(state.inputValue.trim().toLowerCase()))}
        slotProps={{ paper: { sx: { mt: .75, borderRadius: '18px', boxShadow: 'var(--workspace-shadow)' } },
          listbox: { sx: { maxHeight: 'min(62dvh, 480px)', '& .MuiListSubheader-root': { bgcolor: 'background.paper' } } } }}
        renderInput={params => <TextField {...params} autoFocus placeholder="Telusuri menu dan pengaturan"
          sx={{ '& .MuiOutlinedInput-root': { height: 48, fontSize: 16, borderRadius: '24px', boxShadow: 'var(--workspace-shadow)' },
            '& .MuiOutlinedInput-notchedOutline': { border: 0 } }}
          slotProps={{ ...params.slotProps, input: { ...params.slotProps.input,
            startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment>,
            endAdornment: <IconButton aria-label="Tutup pencarian menu" onClick={() => setSearchOpen(false)}><CloseIcon /></IconButton> },
            htmlInput: { ...params.slotProps.htmlInput, 'aria-label': 'Cari halaman' } }} />}
        renderOption={(props, item) => {
          const { key, ...attributes } = props;
          return <Box key={key} component="li" {...attributes} sx={{ gap: 2, minHeight: 44 }}>
            <Box sx={{ display: 'flex', color: 'text.secondary', '& svg': { fontSize: 21 } }}>{item.icon}</Box>{item.label}
          </Box>;
        }} />}
    </Box>

    {children && <Box sx={{ minWidth: 0, ml: small ? 1 : 1.25, order: small ? 5 : 0,
      flex: small ? '1 0 calc(100% - 16px)' : '0 1 clamp(272px, 23vw, 320px)' }}>{children}</Box>}
    <Stack direction="row" sx={{ alignItems: 'center', gap: { xs: 0, lg: .5 }, flexShrink: 0, '& .MuiIconButton-root': {
      color: 'text.secondary', width: small ? 40 : 42, height: small ? 40 : 42, minWidth: 40, minHeight: 40, '& svg': { fontSize: 23 },
    } }}>
      <ThemeToggle />
      <Tooltip title="Pengaturan cepat"><IconButton aria-label="Pengaturan cepat" onClick={onQuickSettings}><SettingsIcon /></IconButton></Tooltip>
      <Tooltip title={userName}><IconButton aria-label="Informasi akun" aria-haspopup="dialog" aria-expanded={profileOpen}
        aria-controls={profileOpen ? 'chatloop-account-menu' : undefined} onClick={event => onProfileMenu(event.currentTarget)} sx={{ ml: { sm: .5 }, p: .5 }}>
        <Avatar sx={{ width: 34, height: 34, bgcolor: '#00796b', color: 'white', fontSize: 16, fontWeight: 500 }}>{userName.charAt(0).toUpperCase()}</Avatar>
      </IconButton></Tooltip>
    </Stack>
  </Box>;
}
