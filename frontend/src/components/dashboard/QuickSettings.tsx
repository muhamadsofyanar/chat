// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, Button, ButtonBase, Divider, Drawer, IconButton, Stack, Switch, Typography, useMediaQuery } from '@mui/material';
import CloseIcon from '@mui/icons-material/CloseRounded';
import ChevronRightIcon from '@mui/icons-material/ChevronRightRounded';
import CheckIcon from '@mui/icons-material/CheckCircleRounded';
import ClockIcon from '@mui/icons-material/ScheduleOutlined';
import GreetingIcon from '@mui/icons-material/WavingHandOutlined';
import PhoneIcon from '@mui/icons-material/PhonelinkSetupOutlined';
import KnowledgeIcon from '@mui/icons-material/MenuBookOutlined';
import { useThemeMode } from '../../themeModeContext';

type Props = {
  open: boolean;
  onClose: () => void;
  isCS: boolean;
  canManageAI: boolean;
  name?: string;
  busy: boolean;
  ai: boolean;
  autoRead: boolean;
  sound: boolean;
  onToggleAI: (value: boolean) => void;
  onAutoRead: (value: boolean) => void;
  onSound: () => void;
  onNavigate: (target: string) => void;
};

function Option({ title, description, checked, onChange, disabled }: {
  title: string; description: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) {
  return <Stack component="label" direction="row" sx={{ gap: 1.5, alignItems: 'center', my: 2, cursor: disabled ? 'default' : 'pointer' }}>
    <Box sx={{ flex: 1 }}>
      <Typography sx={{ fontWeight: 500 }}>{title}</Typography>
      <Typography variant="caption">{description}</Typography>
    </Box>
    <Switch checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)}
      slotProps={{ input: { 'aria-label': title } }} />
  </Stack>;
}

export default function QuickSettings(props: Props) {
  const { mode, toggleMode } = useThemeMode();
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const open = (target: string) => { props.onClose(); props.onNavigate(target); };
  const links = [
    ...(!props.isCS ? [
      { title: 'Kelola nomor WhatsApp', target: 'numbers', icon: <PhoneIcon /> },
      { title: 'Sapaan otomatis', target: 'greeting', icon: <GreetingIcon /> },
      { title: 'Jam kerja', target: 'hours', icon: <ClockIcon /> },
    ] : []),
    ...(props.canManageAI && props.name ? [{ title: 'Pengetahuan AI', target: 'knowledge', icon: <KnowledgeIcon /> }] : []),
  ];
  return <Drawer anchor="right" open={props.open} onClose={props.onClose} transitionDuration={reduced ? 0 : 240}
    slotProps={{
      backdrop: { sx: { bgcolor: 'rgba(32,33,36,.18)' } },
      paper: { role: 'dialog', 'aria-label': 'Pengaturan cepat', 'aria-modal': true,
        sx: { width: 'min(370px,100%)', p: 0, borderRadius: { xs: 0, sm: '22px 0 0 22px' }, boxShadow: 'var(--workspace-shadow)' } },
    }}>
    <Box sx={{ p: 2.5, pb: 2, position: 'sticky', top: 0, bgcolor: 'background.paper', zIndex: 1 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography component="h2" sx={{ fontSize: 21 }}>Pengaturan cepat</Typography>
        <IconButton onClick={props.onClose} aria-label="Tutup pengaturan cepat"><CloseIcon /></IconButton>
      </Stack>
      {!props.isCS && <Button variant="outlined" fullWidth sx={{ mt: 1.75 }} onClick={() => open('settings')}>Lihat semua pengaturan</Button>}
    </Box>
    <Divider />
    <Box sx={{ px: 2.5, py: 2 }}>
      <Typography component="h3" variant="subtitle1">Tampilan</Typography>
      <Stack direction="row" spacing={1.5} sx={{ mt: 1.5 }}>
        {(['light', 'dark'] as const).map(option => {
          const dark = option === 'dark';
          const selected = option === mode;
          return <ButtonBase key={option} aria-pressed={selected} onClick={() => { if (!selected) toggleMode(); }}
            sx={{ display: 'block', flex: 1, borderRadius: '12px', textAlign: 'left' }}>
            <Box aria-hidden="true" sx={{ height: 72, p: .875, borderRadius: '12px', bgcolor: dark ? '#151618' : '#f1f5fb',
              border: '2px solid', borderColor: selected ? 'primary.main' : 'divider' }}>
              <Box sx={{ width: '53%', height: 8, ml: '25%', bgcolor: dark ? '#393b3e' : '#dee6f2', borderRadius: 2 }} />
              <Box sx={{ display: 'flex', gap: .75, mt: .75 }}>
                <Box sx={{ width: '21%', height: 7, borderRadius: 3, bgcolor: dark ? '#004a77' : '#a8c7fa' }} />
                <Box sx={{ flex: 1, height: 38, borderRadius: 1, bgcolor: dark ? '#282a2c' : '#fff' }} />
              </Box>
            </Box>
            <Stack direction="row" sx={{ mt: .75, px: .5, justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="body2">{dark ? 'Gelap' : 'Terang'}</Typography>
              {selected && <CheckIcon sx={{ fontSize: 18, color: 'primary.main' }} />}
            </Stack>
          </ButtonBase>;
        })}
      </Stack>
      <Option title="Suara pesan" description="Saat ada pesan masuk di perangkat ini" checked={props.sound} onChange={props.onSound} />
      {props.name && !props.isCS && <>
        <Divider sx={{ mb: 2 }} />
        <Typography component="h3" variant="subtitle1" sx={{ overflowWrap: 'anywhere' }}>{props.name}</Typography>
        <Option title="Balasan AI" description="Jawab otomatis dengan asisten AI" checked={props.ai} onChange={props.onToggleAI} disabled={props.busy} />
        <Option title="Tanda dibaca" description="Tandai pesan masuk sebagai dibaca" checked={props.autoRead} onChange={props.onAutoRead} disabled={props.busy} />
      </>}
      {!!links.length && <>
        <Divider sx={{ mb: 1.5 }} />
        {links.map(link => <ButtonBase key={link.target} onClick={() => open(link.target)}
          sx={{ width: '100%', minHeight: 48, px: 1, gap: 1.5, borderRadius: '12px', textAlign: 'left', '&:hover': { bgcolor: 'action.hover' } }}>
          <Box sx={{ display: 'flex', color: 'text.secondary', '& svg': { fontSize: 21 } }}>{link.icon}</Box>
          <Typography sx={{ flex: 1 }}>{link.title}</Typography>
          <ChevronRightIcon color="action" fontSize="small" />
        </ButtonBase>)}
      </>}
    </Box>
  </Drawer>;
}
