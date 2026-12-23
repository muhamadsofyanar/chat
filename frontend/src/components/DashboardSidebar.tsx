// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Badge, Box, Button, ButtonBase, Collapse, Drawer, IconButton, Stack, Tooltip, Typography, useMediaQuery } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import LogoutIcon from '@mui/icons-material/LogoutRounded';
import ManageAccountsIcon from '@mui/icons-material/ManageAccountsOutlined';
import MenuIcon from '@mui/icons-material/MenuRounded';
import VolumeOffIcon from '@mui/icons-material/VolumeOffOutlined';
import VolumeUpIcon from '@mui/icons-material/VolumeUpOutlined';
import PersonIcon from '@mui/icons-material/PersonOutlineRounded';
import ThemeToggle from './common/ThemeToggle';
import { WorkspaceBrand } from './dashboard/WorkspaceBrand';
import { SIDEBAR_DESKTOP_QUERY } from './dashboardLayout';

export type NavGroup = { section: string; items: { id: string; label: string; icon: ReactNode }[] };
type Props = {
  groups: NavGroup[];
  activeTab: string;
  isCS: boolean;
  unreadCount: number;
  handoffCount: number;
  reminderCount?: number;
  soundEnabled: boolean;
  addingAgent: boolean;
  inboxLayout?: boolean;
  collapsed?: boolean;
  mobileOpen?: boolean;
  onMobileChange?: (open: boolean) => void;
  onNavigate: (tab: string) => void;
  onProfile: () => void;
  onAddAgent: () => void;
  onManageAgents: () => void;
  onToggleSound: () => void;
  onLogout: () => void;
};

function revealActiveItem(button: HTMLButtonElement | null) {
  button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export default function DashboardSidebar(props: Props) {
  const desktop = useMediaQuery(SIDEBAR_DESKTOP_QUERY);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const inbox = props.inboxLayout ?? props.activeTab === 'inbox';
  const [inboxNavOpen, setInboxNavOpen] = useState(false);
  const rail = desktop && inbox;
  const compact = desktop && (inbox || props.collapsed);
  const { onMobileChange, mobileOpen } = props;
  useEffect(() => {
    if (desktop && mobileOpen) onMobileChange?.(false);
  }, [desktop, mobileOpen, onMobileChange]);
  const closeMenu = () => { onMobileChange?.(false); setInboxNavOpen(false); };
  const act = (action: () => void) => { closeMenu(); action(); };
  const soundLabel = props.soundEnabled ? 'Nonaktifkan suara pesan' : 'Aktifkan suara pesan';
  const home = () => props.onNavigate(props.isCS ? 'cs-workspace' : 'dashboard');
  const content = (inDrawer: boolean) => {
    const compact = !inDrawer && desktop && (inbox || props.collapsed);
    const quickAccess = rail && !inDrawer;
    const groups = quickAccess ? [{ section: '', items: props.groups.flatMap(group => group.items)
      .filter(item => ['inbox', 'handoff', 'follow-up', 'kontak'].includes(item.id)) }] : props.groups;
    return <>
    {inDrawer && <Stack direction="row" sx={{ height: 64, flexShrink: 0, alignItems: 'center', justifyContent: 'space-between', px: 2 }}>
      <WorkspaceBrand />
      <IconButton aria-label="Tutup menu" onClick={closeMenu}><CloseIcon /></IconButton>
    </Stack>}
    {quickAccess && <Tooltip title="Kembali ke dashboard" placement="right">
      <ButtonBase aria-label="Kembali ke dashboard" onClick={home} sx={{
        minHeight: 48, my: 1, borderRadius: 1, '&:hover': { bgcolor: 'action.hover' },
        '&:focus-visible': { outlineOffset: -2 },
      }}><WorkspaceBrand compact /></ButtonBase>
    </Tooltip>}
    {quickAccess && <Tooltip title="Semua menu" placement="right">
      <IconButton aria-label="Buka menu" aria-expanded={inboxNavOpen} onClick={() => setInboxNavOpen(true)}
        sx={{ mx: 'auto', mb: 1, color: 'text.primary' }}><MenuIcon /></IconButton>
    </Tooltip>}
    {!props.isCS && !inbox && <Tooltip title={compact ? 'Tambah nomor' : ''} placement="right">
      <Button variant="text" aria-label="Tambah nomor" disabled={props.addingAgent} onClick={() => act(props.onAddAgent)}
        sx={{ alignSelf: compact ? 'center' : 'flex-start', mx: compact ? 0 : 2, my: 1, mb: 2, gap: 1.5, flexShrink: 0,
          color: 'text.primary', borderRadius: '16px', bgcolor: 'background.paper', minHeight: 54, minWidth: 54, p: compact ? 0 : '0 22px 0 16px',
          boxShadow: theme => theme.palette.mode === 'dark' ? 'var(--workspace-shadow)' : '0 1px 3px 0 #3c40434d, 0 4px 8px 3px #3c404315',
          transition: 'box-shadow 180ms ease, background-color 180ms ease',
          '&:hover': { bgcolor: 'background.paper', boxShadow: '0 3px 5px -1px #3c404340, 0 6px 12px 2px #3c404333' } }}>
        <AddIcon sx={{ fontSize: 27 }} />{!compact && 'Tambah nomor'}
      </Button>
    </Tooltip>}
    <Box component="nav" aria-label="Menu utama" sx={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0,
      overflowY: 'auto', overflowX: 'hidden', px: compact ? .5 : 1.5, pb: 1.5, scrollbarWidth: 'thin' }}>
      {groups.map(group => {
        const expanded = compact || !group.section || openGroups[group.section] !== false;
        return <Fragment key={group.section || 'home'}>
          {group.section && (compact ?
            <Box sx={{ borderTop: '1px solid', borderColor: 'divider', mx: 1.5, my: .75 }} /> :
            <Button aria-label={`Menu ${group.section}`} aria-expanded={expanded}
              onClick={() => setOpenGroups(prev => ({ ...prev, [group.section]: !expanded }))}
              sx={{ mt: desktop ? .75 : 1.25, mb: .25, px: 2, py: 0, minHeight: '32px !important', flexShrink: 0, justifyContent: 'space-between',
                color: 'text.secondary', fontWeight: 500, fontSize: 13 }}>
              {group.section}<ExpandMoreIcon sx={{ fontSize: 18, transform: expanded ? 'rotate(180deg)' : 'none',
                transition: reduced ? 'none' : 'transform 180ms ease' }} />
            </Button>)}
          <Collapse in={expanded} timeout={reduced ? 0 : 195} sx={{ flexShrink: 0 }}>
            {group.items.map(item => {
              const active = props.activeTab === item.id;
              const count = item.id === 'inbox' ? props.unreadCount : item.id === 'handoff' ? props.handoffCount : item.id === 'follow-up' ? props.reminderCount ?? 0 : 0;
              const detail = count > 0 ? `${count} ${item.id === 'inbox' ? 'pesan belum dibaca' : item.id === 'handoff' ? 'percakapan perlu ditangani' : 'pengingat jatuh tempo'}` : undefined;
              return <Tooltip key={item.id} title={compact ? [item.label, detail].filter(Boolean).join(' · ') : ''} placement="right">
                <Button ref={active ? revealActiveItem : undefined} aria-label={item.label} aria-description={detail} aria-current={active ? 'page' : undefined} className="nav-item"
                  onClick={() => act(() => props.onNavigate(item.id))}
                  sx={{
                    display: 'flex', justifyContent: compact ? 'center' : 'flex-start', minWidth: 0, width: quickAccess ? 40 : compact ? 52 : '100%',
                    minHeight: quickAccess ? 40 : desktop ? 36 : 44, mx: 'auto', my: quickAccess ? .5 : .125, px: compact ? 0 : 2, py: .5, gap: 1.75, borderRadius: '28px',
                    fontSize: 14, fontWeight: active || count > 0 ? 600 : 400, whiteSpace: 'nowrap',
                    bgcolor: active ? quickAccess ? 'action.selected' : 'var(--workspace-selected)' : 'transparent',
                    color: active && !quickAccess ? 'var(--workspace-on-selected)' : 'text.primary',
                    '&:hover': { bgcolor: active ? 'var(--workspace-selected)' : 'var(--workspace-hover)' },
                    '&:focus-visible': { outlineOffset: -2 },
                  }}>
                  <Badge color="error" badgeContent={count} max={99} invisible={!compact || count <= 0}
                    sx={{ '& .MuiBadge-badge': { minWidth: 18, height: 18, fontSize: 10, border: '1px solid', borderColor: 'background.default' } }}>
                    <Box component="span" sx={{ display: 'flex', color: active ? 'inherit' : 'text.secondary', '& svg': { fontSize: 21 } }}>{item.icon}</Box>
                  </Badge>
                  {!compact && <>
                    <Box component="span" sx={{ flex: 1, textAlign: 'left' }}>{item.label}</Box>
                    {count > 0 && <Typography component="span" sx={{ fontSize: 12, fontWeight: 600 }}>{count > 99 ? '99+' : count}</Typography>}
                  </>}
                </Button>
              </Tooltip>;
            })}
          </Collapse>
        </Fragment>;
      })}
    </Box>
    <Stack sx={{ mx: compact ? 1 : 2, py: .875, flexShrink: 0, borderTop: '1px solid', borderColor: 'divider', gap: .25 }}>
      {!props.isCS && <Tooltip title={compact ? 'Kelola nomor WhatsApp' : ''} placement="right">
        <Button aria-label="Kelola nomor di sidebar" onClick={() => act(props.onManageAgents)}
          sx={{ justifyContent: compact ? 'center' : 'flex-start', px: compact ? 0 : 1.5, gap: 1.75, minWidth: 0, color: 'text.secondary' }}>
          <ManageAccountsIcon fontSize="small" />{!compact && 'Kelola nomor'}
        </Button>
      </Tooltip>}
      {inbox && <Stack direction={compact ? 'column' : 'row'} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <ThemeToggle />
        <Tooltip title={soundLabel}><IconButton aria-label={soundLabel} onClick={props.onToggleSound}>{props.soundEnabled ? <VolumeUpIcon /> : <VolumeOffIcon />}</IconButton></Tooltip>
        <Tooltip title="Profil"><IconButton aria-label="Profil" onClick={() => act(props.onProfile)}><PersonIcon /></IconButton></Tooltip>
        {!quickAccess && <Tooltip title="Logout"><IconButton aria-label="Logout" onClick={() => act(props.onLogout)}><LogoutIcon /></IconButton></Tooltip>}
      </Stack>}
    </Stack>
  </>;
  };
  return <>
    {desktop && <Box component="aside" id="dashboard-navigation" aria-label="Navigasi dashboard" data-collapsed={!!compact} sx={{
    width: compact ? 72 : 'var(--sidebar-width)', height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0,
    overflow: 'hidden', flexShrink: 0, bgcolor: 'background.default', transition: reduced ? 'none' : 'width 230ms cubic-bezier(.2,0,0,1)',
    ...(rail && { bgcolor: 'action.hover', borderRight: '1px solid', borderColor: 'divider' }),
    }}>{content(false)}</Box>}
    <Drawer open={desktop ? rail && inboxNavOpen : !!mobileOpen} onClose={closeMenu} transitionDuration={reduced ? 0 : 225}
      slotProps={{ paper: { id: desktop ? 'dashboard-navigation-full' : 'dashboard-navigation', role: 'dialog', 'aria-label': 'Navigasi dashboard', 'aria-modal': true,
        sx: { width: 'min(312px, calc(100vw - 24px))', bgcolor: 'background.default', borderRadius: '0 24px 24px 0', overflow: 'hidden' } } }}>
      {content(true)}
    </Drawer>
  </>;
}
