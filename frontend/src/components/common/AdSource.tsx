// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Avatar, Box, Stack, Typography } from '@mui/material';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import type { AdReferral, WhatsAppAd } from '../../types';
import { adPlatform, adReceivedAt } from '../../services/adSource';

export function AdThumbnail({ ad, size = 42 }: { ad: WhatsAppAd; size?: number }) {
  return <Avatar src={ad.thumbnail || undefined} variant="rounded" alt=""
    slotProps={{ img: { referrerPolicy: 'no-referrer', loading: 'lazy' } }}
    sx={{ width: size, height: size, flexShrink: 0, borderRadius: '10px', bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)' }}>
    <CampaignIcon sx={{ fontSize: 23 }} />
  </Avatar>;
}

export function AdMessageSource({ ad }: { ad: WhatsAppAd }) {
  return <Box data-inbox-private="contact" aria-label="Iklan pada pesan ini" role="group"
    sx={{ bgcolor: 'action.hover', borderRadius: '6px', px: 1, py: .75, mb: .75, overflowWrap: 'anywhere' }}>
    <Stack direction="row" sx={{ alignItems: 'center', gap: .5, color: 'primary.main' }}>
      <CampaignIcon sx={{ fontSize: 16 }} />
      <Typography sx={{ fontSize: 12, fontWeight: 600 }}>{adPlatform(ad)}</Typography>
    </Stack>
    {ad.ad_title && <Typography sx={{ fontSize: 13, fontWeight: 500, lineHeight: 1.4 }}>{ad.ad_title}</Typography>}
    {ad.source_id && <Typography sx={{ fontSize: 11, color: 'text.secondary', userSelect: 'text' }}>ID {ad.source_id}</Typography>}
  </Box>;
}

export function AdSourceDetails({ ad }: { ad: AdReferral }) {
  const date = adReceivedAt(ad.received_at);
  return <Box component="section" aria-label="Asal prospek iklan" data-inbox-private="contact"
    sx={{ bgcolor: 'background.paper', px: 2, py: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: '12px' }}>
    <Typography component="h3" sx={{ color: 'primary.main', fontSize: 13, fontWeight: 600 }}>Iklan pertama</Typography>
    <Stack direction="row" sx={{ alignItems: 'center', mt: 1, gap: 1.5 }}>
      {!!ad.thumbnail && <AdThumbnail ad={ad} size={64} />}
      <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{ad.ad_title || adPlatform(ad)}</Typography>
        {ad.ad_title && <Typography variant="body2">{adPlatform(ad)}</Typography>}
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', userSelect: 'text' }}>
          {ad.source_id ? 'ID iklan ' + ad.source_id : 'ID iklan tidak tersedia'}
        </Typography>
      </Box>
    </Stack>
    {date && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Chat masuk {date} WIB</Typography>}
    {ad.prior_customer && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5 }}>
      Sudah menjadi pelanggan saat chat ini masuk.
    </Typography>}
  </Box>;
}
