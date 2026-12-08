// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Avatar, Badge, Box, Button, Drawer, IconButton, Stack, Tooltip, Typography, useMediaQuery } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CloseIcon from '@mui/icons-material/Close';
import LogoutIcon from '@mui/icons-material/Logout';
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import VolumeOffOutlinedIcon from '@mui/icons-material/VolumeOffOutlined';
import VolumeUpOutlinedIcon from '@mui/icons-material/VolumeUpOutlined';
import ThemeToggle from './common/ThemeToggle';
import logo from '../assets/logo-chatloop-1.png';
import { SIDEBAR_DESKTOP_QUERY } from './dashboardLayout';

export type NavGroup = { section: string; items: { id: string; label: string; icon: ReactNode }[] };
type Props = {
  groups: NavGroup[];
  activeTab: string;
  userName: string;
  isCS: boolean;
  unreadCount: number;
  handoffCount: number;
  reminderCount?: number;
  soundEnabled: boolean;
  addingAgent: boolean;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onNavigate: (tab: string) => void;
  onProfileMenu: (anchor: HTMLElement) => void;
  onProfile: () => void;
  onAddAgent: () => void;
  onManageAgents: () => void;
  onToggleSound: () => void;
  onLogout: () => void;
};

// Adapted from the official MUI Dashboard SideMenu: outlined navigation and
// an account footer, with ChatLoop's permissions, badges and compact Inbox rail.
export default function DashboardSidebar(props: Props) {
  const desktop = useMediaQuery(SIDEBAR_DESKTOP_QUERY);
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [savedCollapsed, setSavedCollapsed] = useState(() => localStorage.getItem('chatloop_sidebar_collapsed') === 'true');
  const inbox = props.activeTab === 'inbox';
  const collapsed = props.collapsed ?? savedCollapsed;
  const compact = desktop && (inbox || collapsed);
  useEffect(() => {
    const media = window.matchMedia(SIDEBAR_DESKTOP_QUERY);
    const closeOnResize = () => setMobileOpen(false);
    media.addEventListener('change', closeOnResize);
    return () => media.removeEventListener('change', closeOnResize);
  }, []);
  const toggleCollapsed = () => {
    if (props.onToggleCollapsed) return props.onToggleCollapsed();
    setSavedCollapsed(!collapsed);
    localStorage.setItem('chatloop_sidebar_collapsed', String(!collapsed));
  };
  const act = (action: () => void) => { setMobileOpen(false); action(); };
  const soundLabel = props.soundEnabled ? 'Nonaktifkan suara pesan' : 'Aktifkan suara pesan';
  const soundIcon = props.soundEnabled ? <VolumeUpOutlinedIcon fontSize="small" /> : <VolumeOffOutlinedIcon fontSize="small" />;
  const brand = <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', minWidth: 0 }}>
    <Box component="img" src={logo} alt="" sx={{ width: 32, height: 32, objectFit: 'contain', flexShrink: 0 }} />
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontSize: 16, fontWeight: 600, letterSpacing: '-.025em', lineHeight: 1.3 }}>ChatLoop</Typography>
      <Typography variant="caption" sx={{ fontSize: 11 }}>Ruang kerja WhatsApp</Typography>
    </Box>
  </Stack>;

  const content = <>
    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: compact ? 'center' : 'space-between', gap: 1, flexShrink: 0, height: 72, px: compact ? 0 : .5 }}>
      {!compact && brand}
      {compact ? <Tooltip title={inbox ? 'Kembali ke dashboard' : 'Perluas sidebar'} placement="right">
        <IconButton aria-label={inbox ? 'Kembali ke dashboard' : 'Perluas sidebar'} onClick={inbox ? () => props.onNavigate(props.isCS ? 'cs-workspace' : 'dashboard') : toggleCollapsed}>
          {inbox ? <Box component="img" src={logo} alt="ChatLoop" sx={{ width: 30, height: 30, objectFit: 'contain' }} /> : <MenuIcon fontSize="small" />}
        </IconButton>
      </Tooltip> : !desktop && <IconButton aria-label="Tutup menu" onClick={() => setMobileOpen(false)}><CloseIcon fontSize="small" /></IconButton>}
    </Stack>
    <Box component="nav" aria-label="Menu utama" sx={{ display: 'flex', flexDirection: 'column', gap: .25, flex: 1, minHeight: 0, py: 1, overflowY: 'auto', overflowX: 'hidden', scrollbarWidth: 'thin' }}>
      {props.groups.map((group, index) => {
        const collapsible = ['Integrasi', 'Pengaturan'].includes(group.section);
        const expanded = compact || (openGroups[group.section] ?? (!collapsible || group.items.some(item => item.id === props.activeTab)));
        return <Fragment key={group.section || 'main'}>
        {group.section && (compact ? <Box sx={{ borderTop: '1px solid', borderColor: 'divider', mx: 1.25, mt: 1, mb: .5 }} /> : collapsible ? <Button aria-label={`Menu ${group.section}`} aria-expanded={expanded} onClick={() => setOpenGroups(current => ({ ...current, [group.section]: !expanded }))}
          sx={{ mt: 1.25, mb: .25, px: 1.25, py: .5, minHeight: 32, justifyContent: 'space-between', color: 'text.secondary', fontSize: 11, fontWeight: 500 }}>
          {group.section}<ExpandMoreIcon sx={{ fontSize: 16, transform: expanded ? 'rotate(180deg)' : undefined }} />
        </Button> : <Typography variant="caption" sx={{ px: 1.25, mt: index === 0 ? .25 : 1.5, mb: .5, fontSize: 11, fontWeight: 500 }}>{group.section}</Typography>)}
        <Box sx={{ display: expanded ? 'contents' : 'none' }}>
        {group.items.map(item => {
          const active = props.activeTab === item.id;
          const count = item.id === 'inbox' ? props.unreadCount : item.id === 'handoff' ? props.handoffCount : item.id === 'follow-up' ? (props.reminderCount || 0) : 0;
          const countDescription = count > 0 ? `${count} ${item.id === 'inbox' ? 'pesan belum dibaca' : item.id === 'handoff' ? 'percakapan perlu ditangani' : 'pengingat jatuh tempo'}` : undefined;
          return <Tooltip title={compact ? [group.section, item.label, countDescription].filter(Boolean).join(' · ') : ''} placement="right" key={item.id}>
            <Button aria-label={item.label} aria-description={countDescription} aria-current={active ? 'page' : undefined} className="nav-item"
              variant="text" onClick={() => act(() => props.onNavigate(item.id))}
              sx={{ flexShrink: 0, justifyContent: compact ? 'center' : 'flex-start', minWidth: 0, minHeight: desktop ? 36 : 44, px: compact ? 0 : 1.25, py: .625, gap: 1.25, borderRadius: '6px', fontSize: 13, fontWeight: active ? 600 : 400, color: active ? 'text.primary' : 'text.secondary', bgcolor: active ? 'action.selected' : 'transparent', border: '1px solid', borderColor: active ? 'divider' : 'transparent', '&:hover': { bgcolor: 'action.hover' } }}>
              <Badge color="error" badgeContent={count} max={99} invisible={!compact || count <= 0}
                sx={{ '& .MuiBadge-badge': { minWidth: 20, height: 20, px: .5, border: '2px solid', borderColor: 'background.paper', borderRadius: '5px', fontSize: 10, lineHeight: 1, fontWeight: 600 } }}>
                <Box component="span" sx={{ display: 'flex', color: active ? 'text.primary' : 'text.secondary', flexShrink: 0, '& svg': { fontSize: 19 } }}>{item.icon}</Box>
              </Badge>
              {!compact && <><Box component="span" sx={{ flex: 1, textAlign: 'left', overflowWrap: 'anywhere' }}>{item.label}</Box>
                {count > 0 && <Box component="span" sx={{ minWidth: 20, px: .5, py: .125, fontSize: 11, fontWeight: 600, borderRadius: '4px', bgcolor: 'error.main', color: 'error.contrastText', flexShrink: 0 }}>{count > 99 ? '99+' : count}</Box>}
              </>}
            </Button>
          </Tooltip>;
        })}
        </Box>
      </Fragment>; })}
    </Box>
    <Box sx={{ flexShrink: 0, mt: 1, pt: 1.25, pb: 1, borderTop: '1px solid', borderColor: 'divider' }}>
      {!props.isCS && <Stack direction={compact ? 'column' : 'row'} spacing={.5} sx={{ mb: 1.25 }}>
        <Tooltip title={compact ? 'Kelola nomor WhatsApp' : ''} placement="right"><Button aria-label="Kelola nomor di sidebar" variant="outlined" color="inherit" onClick={() => act(props.onManageAgents)} sx={{ minWidth: 0, flex: 1, px: 1, gap: 1, fontSize: 12 }}><ManageAccountsOutlinedIcon fontSize="small" />{!compact && 'Kelola nomor'}</Button></Tooltip>
        <Tooltip title="Tambah nomor" placement={compact ? 'right' : 'top'}><IconButton aria-label="Tambah nomor" disabled={props.addingAgent} onClick={() => act(props.onAddAgent)} sx={{ border: '1px solid', borderColor: 'divider' }}><AddIcon fontSize="small" /></IconButton></Tooltip>
      </Stack>}
      <Tooltip title={compact ? 'Profil' : ''} placement="right"><Button aria-label="Profil" onClick={() => act(props.onProfile)} sx={{ width: '100%', minWidth: 0, color: 'text.secondary', justifyContent: compact ? 'center' : 'flex-start', gap: 1, mb: .5 }}><PersonOutlinedIcon fontSize="small" />{!compact && 'Profil'}</Button></Tooltip>
      <Stack direction={compact ? 'column' : 'row'} sx={{ alignItems: 'center', justifyContent: 'space-between', gap: .5 }}>
        <ThemeToggle />
        <Tooltip title={soundLabel}><IconButton aria-label={soundLabel} onClick={props.onToggleSound}>{soundIcon}</IconButton></Tooltip>
        <Tooltip title="Logout"><IconButton aria-label="Logout" onClick={() => act(props.onLogout)}><LogoutIcon fontSize="small" /></IconButton></Tooltip>
      </Stack>
      <Tooltip title={compact ? `Informasi akun · ${props.userName}` : ''} placement="right">
        <Button aria-label="Informasi akun" onClick={event => props.onProfileMenu(event.currentTarget)} sx={{ mt: 1, width: '100%', minWidth: 0, p: compact ? .5 : 1, justifyContent: compact ? 'center' : 'flex-start', gap: 1.25, color: 'text.primary', borderTop: compact ? 0 : '1px solid', borderColor: 'divider', borderRadius: 0 }}>
          <Avatar sx={{ width: 30, height: 30, bgcolor: 'action.selected', color: 'text.primary', border: '1px solid', borderColor: 'divider' }}>{props.userName.charAt(0).toUpperCase()}</Avatar>
          {!compact && <><Box sx={{ textAlign: 'left', flex: 1, minWidth: 0 }}><Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>{props.userName}</Typography><Typography variant="caption" sx={{ display: 'block', fontSize: 11 }}>{props.isCS ? 'Customer service' : 'Administrator'}</Typography></Box><ChevronRightIcon sx={{ fontSize: 16, color: 'text.secondary' }} /></>}
        </Button>
      </Tooltip>
    </Box>
  </>;

  if (desktop) return <Box component="aside" aria-label="Navigasi dashboard" data-collapsed={compact} sx={{ width: compact ? 72 : 'var(--sidebar-width)', flexShrink: 0, px: compact ? 1 : 1.5, display: 'flex', flexDirection: 'column', height: '100dvh', minHeight: 0, bgcolor: 'background.paper', borderRight: '1px solid', borderColor: 'divider', transition: reducedMotion ? 'none' : 'width 160ms ease', overflow: 'hidden' }}>{content}</Box>;

  return <>
    <Box component="header" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1.5, height: 64, flexShrink: 0, bgcolor: 'background.paper', borderBottom: '1px solid', borderColor: 'divider', position: 'sticky', top: 0, zIndex: 120 }}>
      <IconButton aria-label="Buka menu" aria-expanded={mobileOpen} aria-controls={mobileOpen ? 'dashboard-navigation' : undefined} onClick={() => setMobileOpen(true)}><MenuIcon /></IconButton>
      {brand}
      <Box sx={{ ml: 'auto' }}><ThemeToggle /></Box>
    </Box>
    <Drawer open={mobileOpen} onClose={() => setMobileOpen(false)} transitionDuration={reducedMotion ? 0 : 180} slotProps={{ paper: { id: 'dashboard-navigation', role: 'dialog', 'aria-label': 'Navigasi dashboard', 'aria-modal': true, sx: { width: 'min(288px, calc(100vw - 24px))', px: 1.5, borderRadius: 0, display: 'flex', overflow: 'hidden' } } }}>
      {content}
    </Drawer>
  </>;
}
