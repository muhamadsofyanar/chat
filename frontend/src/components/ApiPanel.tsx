// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import './api/confirm.css';
import { useState } from 'react';
import { Alert, Box, Button, CircularProgress, Stack, Tab, Tabs, Typography, useMediaQuery } from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckCircleRounded';
import PhoneIcon from '@mui/icons-material/PhonelinkSetupOutlined';
import KeyIcon from '@mui/icons-material/KeyOutlined';
import WebhookIcon from '@mui/icons-material/WebhookOutlined';
import HistoryIcon from '@mui/icons-material/HistoryRounded';
import GuideIcon from '@mui/icons-material/MenuBookOutlined';
import { useApiSettings } from '../hooks';
import PageHeader from './PageHeader';
import ApiAccess from './api/ApiAccess';
import DeliveryActivity from './api/DeliveryActivity';
import ScalarReference from './api/ScalarReference';
import SecretDialog, { type IntegrationSecret } from './api/SecretDialog';
import WebhookSettings from './api/WebhookSettings';

const tabs = [
  { name: 'Akses API', short: 'Akses', Icon: KeyIcon },
  { name: 'Webhook', short: 'Webhook', Icon: WebhookIcon },
  { name: 'Aktivitas', short: 'Aktivitas', Icon: HistoryIcon },
  { name: 'Dokumentasi API', short: 'Panduan', Icon: GuideIcon },
];

type Props = { agentId: number; onOpenDashboard?: () => void };

function ApiPanelContent({ agentId, onOpenDashboard }: Props) {
  const { data: settings, isLoading, isError, refetch } = useApiSettings(agentId);
  const [tab, setTab] = useState(0);
  // Key and webhook requests can finish together when switching tabs.
  const [secrets, setSecrets] = useState<IntegrationSecret[]>([]);
  const showSecret = (label: IntegrationSecret['label'], value: string) =>
    setSecrets(current => [...current, { label, value }]);
  const compact = useMediaQuery('(max-width: 659px)');

  const connection = settings?.connected ? (
    <Stack direction="row" sx={{ alignItems: 'center', gap: .75, color: 'success.main' }}>
      <CheckIcon sx={{ fontSize: 18 }} />
      <Typography variant="body2" sx={{ fontWeight: 500, fontSize: { xs: 13, sm: 14 } }}>
        {compact ? 'Terhubung' : 'WhatsApp terhubung'}
      </Typography>
    </Stack>
  ) : (
    <Button size="small" variant="outlined" onClick={onOpenDashboard} startIcon={compact ? undefined : <PhoneIcon />}>
      {compact ? 'Hubungkan' : 'Hubungkan WhatsApp'}
    </Button>
  );

  return <Box sx={{ maxWidth: 1120, mx: 'auto', minWidth: 0 }}>
    <PageHeader dense compactMobile title="Integrasi API" action={settings?.allowed && !isError ? connection : undefined} />
    {isLoading ? <Stack sx={{ py: 6, alignItems: 'center' }}>
      <CircularProgress size={26} aria-label="Memuat integrasi API" />
    </Stack> : isError || !settings ?
      <Alert severity="error" action={<Button color="inherit" onClick={() => refetch()}>Coba lagi</Button>}>Pengaturan belum bisa dimuat.</Alert>
      : !settings.allowed ? <Alert severity="info">API belum tersedia untuk akun ini.</Alert>
        : <>
          <Tabs value={tab} onChange={(_, value) => setTab(value)} variant={compact ? 'fullWidth' : 'standard'}
            aria-label="Pengaturan integrasi API" sx={{ mb: { xs: 2, sm: 3 }, '& .MuiTab-root': {
              minHeight: 48, minWidth: 0, px: compact ? .25 : 2.5, fontSize: compact ? 12 : 14,
            } }}>
            {tabs.map(({ name, short, Icon }, i) => <Tab key={name} id={'rest-api-tab-' + i} aria-controls={'rest-api-panel-' + i}
              label={compact ? short : name} icon={compact ? undefined : <Icon fontSize="small" />} iconPosition="start" />)}
          </Tabs>
          {tabs.map(({ name }, i) => <Box key={name} role="tabpanel" hidden={tab !== i} className="workspace-enter"
            id={'rest-api-panel-' + i} aria-labelledby={'rest-api-tab-' + i}>
            {i === 0 && <ApiAccess agentId={agentId} settings={settings}
              onCreated={value => showSecret('Kunci API', value)} />}
            {i === 1 && <WebhookSettings agentId={agentId} settings={settings}
              onCreated={value => showSecret('Secret webhook', value)} />}
            {i === 2 && tab === i && <DeliveryActivity agentId={agentId} />}
            {i === 3 && tab === i && <ScalarReference agentId={agentId} onManageKey={() => setTab(0)} />}
          </Box>)}
        </>}
    {secrets[0] && <SecretDialog key={secrets[0].label} secret={secrets[0]} onClose={() => setSecrets(current => current.slice(1))} />}
  </Box>;
}

// Never carry a secret, form draft or test response over to a different number.
export default function ApiPanel(props: Props) {
  return <ApiPanelContent key={props.agentId} {...props} />;
}
