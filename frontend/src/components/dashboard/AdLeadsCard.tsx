// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Alert, Box, Button, ButtonBase, Collapse, Divider, IconButton, Skeleton, Stack, Tooltip, Typography } from '@mui/material';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import ExpandIcon from '@mui/icons-material/ExpandMoreRounded';
import ArrowForwardIcon from '@mui/icons-material/ArrowForwardRounded';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightIcon from '@mui/icons-material/ChevronRightRounded';
import InfoIcon from '@mui/icons-material/InfoOutlined';
import { useAdLeadReport } from '../../hooks';
import { adConversionRate, adKey, adPlatform } from '../../services/adSource';
import type { AdLeadCounts, WhatsAppAd } from '../../types';
import { AdThumbnail } from '../common/AdSource';
import { activityHeader, interactiveRow, panelInset as pad } from './overviewStyles';

const wide = '@container ad-report (min-width: 500px)';
const narrow = '@container ad-report (max-width: 336px)';
const format = (value: number) => value.toLocaleString('id-ID');

function AdRow({ ad, onOpen }: { ad: WhatsAppAd & AdLeadCounts; onOpen: (key: string) => void }) {
  const platform = adPlatform(ad);
  const title = ad.ad_title || platform;
  const subtitle = (ad.ad_title ? platform + ' · ' : '') + (ad.source_id ? 'ID ' + ad.source_id : 'ID tidak tersedia');
  const conversion = ad.leads ? format(ad.hot) + ' Hot · Konversi ' + adConversionRate(ad) : '';
  return <ButtonBase onClick={() => onOpen(adKey(ad))}
    aria-label={`Lihat kontak ${title}, ${subtitle}, ${ad.leads} prospek, ${ad.customers} pelanggan baru, ${ad.prior_customers} pelanggan lama. ${conversion}`}
    sx={{
      width: '100%', display: 'grid', textAlign: 'left', px: pad, py: 1.5, columnGap: 1.5, rowGap: .5,
      gridTemplateColumns: 'auto minmax(0,1fr) auto', alignItems: 'center',
      ...interactiveRow,
      [narrow]: { columnGap: 1 },
      [wide]: { gridTemplateColumns: 'auto minmax(0,1fr) auto auto' },
    }}>
    <AdThumbnail ad={ad} />
    <Box sx={{ minWidth: 0 }}>
      <Typography noWrap title={title} sx={{ fontSize: 14, fontWeight: 500 }}>{title}</Typography>
      <Typography color="text.secondary" title={subtitle} sx={{ fontSize: 12, overflowWrap: 'anywhere' }}>{subtitle}</Typography>
    </Box>
    <Box sx={{ minWidth: 0, gridColumn: 2, fontVariantNumeric: 'tabular-nums', [wide]: { gridColumn: 3, textAlign: 'right' } }}>
      <Typography sx={{ fontSize: 13, fontWeight: 500, textWrap: 'balance', [narrow]: { fontSize: 12 } }}>{format(ad.leads)} prospek · {format(ad.customers)} pelanggan baru</Typography>
      {conversion && <Typography color="text.secondary" sx={{ fontSize: 12 }}>{conversion}</Typography>}
      {!!ad.prior_customers && <Typography color="text.secondary" sx={{ fontSize: 12 }}>{format(ad.prior_customers)} pelanggan lama</Typography>}
    </Box>
    <ChevronRightIcon sx={{ fontSize: 20, color: 'text.secondary', gridColumn: 3, gridRow: '1 / 3', [wide]: { gridColumn: 4, gridRow: 1 } }} />
  </ButtonBase>;
}

export default function AdLeadsCard({ agentId, onOpen }: { agentId: number; onOpen: (key: string) => void }) {
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const query = useAdLeadReport(agentId, page);
  const data = query.data;
  const totals = data?.summary;
  const hasAds = !query.isError && !!totals?.total;
  const pages = data && totals ? Math.ceil(totals.total / data.limit) : 1;
  return <Box component="section" aria-label="Prospek dari iklan"
    sx={{ containerName: 'ad-report', containerType: 'inline-size', minWidth: 0 }}>
    <Box sx={activityHeader}>
      <CampaignIcon color="primary" sx={{ fontSize: 22 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="h2">Prospek dari iklan</Typography>
        {query.isPending ? <Skeleton width="70%" /> : !query.isError &&
          <Typography color="text.secondary">
            {hasAds && totals ? `${format(totals.leads)} prospek · ${format(totals.customers)} pelanggan baru` : 'Belum ada chat dari iklan'}
          </Typography>}
      </Box>
      {hasAds && <Button aria-label={expanded ? 'Tutup laporan iklan' : 'Lihat laporan iklan'}
        aria-expanded={expanded} aria-controls={expanded ? 'dashboard-ad-report' : undefined} size="small"
        endIcon={<ExpandIcon sx={{ transform: expanded ? 'rotate(180deg)' : undefined }} />}
        sx={{ [narrow]: { minWidth: 40, '& .MuiButton-endIcon': { m: 0 } } }}
        onClick={() => setExpanded(open => !open)}>
        <Box component="span" sx={{ [narrow]: { display: 'none' } }}>Laporan</Box>
      </Button>}
    </Box>
    {query.isError ? <Alert severity="warning" sx={{ mx: pad, mb: pad }} action={<Button color="inherit" onClick={() => query.refetch()}>Coba lagi</Button>}>Laporan iklan belum bisa dimuat.</Alert>
      : hasAds && data && totals && <Collapse in={expanded} id="dashboard-ad-report" unmountOnExit>
        <Stack direction="row" sx={{ mx: pad, pt: 1, borderTop: '1px solid', borderColor: 'divider', alignItems: 'center', justifyContent: 'space-between' }}>
          <Stack direction="row" sx={{ alignItems: 'center', gap: .5 }}>
            <Typography variant="body2">Semua waktu</Typography>
            <Tooltip arrow enterTouchDelay={0} leaveTouchDelay={6500} title="Setiap kontak dihitung sekali pada iklan pertama di riwayat nomor ini. Konversi dihitung dari prospek yang kini berstatus Pelanggan di CRM. Pelanggan lama dihitung terpisah.">
              <IconButton size="small" aria-label="Cara menghitung prospek iklan"><InfoIcon sx={{ fontSize: 18 }} /></IconButton>
            </Tooltip>
          </Stack>
          <Button size="small" aria-label="Lihat kontak" onClick={() => onOpen('all')} endIcon={<ArrowForwardIcon />}
            sx={{ [narrow]: { minWidth: 0, px: .5, textTransform: 'capitalize', '& .MuiButton-endIcon': { display: 'none' } } }}>
            <Box component="span" sx={{ [narrow]: { display: 'none' } }}>Lihat&nbsp;</Box>kontak
          </Button>
        </Stack>
        <Box sx={{ display: 'grid', mx: pad, my: 1.75, gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 1.5,
          bgcolor: 'background.default', p: 1.75, borderRadius: '12px', [wide]: { gridTemplateColumns: '1fr .7fr 1.35fr 1fr' } }}>
          {[
            ['Prospek', format(totals.leads)], ['Hot', format(totals.hot)],
            ['Pelanggan baru', format(totals.customers)], ['Konversi', adConversionRate(totals)],
          ].map(([label, value]) => <Box key={label}>
            <Typography sx={{ color: 'text.secondary', fontSize: 12 }}>{label}</Typography>
            <Typography sx={{ fontSize: value === 'Belum ada' ? 14 : 22, fontVariantNumeric: 'tabular-nums', lineHeight: '30px', mt: .25 }}>{value}</Typography>
          </Box>)}
        </Box>
        <Stack divider={<Divider sx={{ mx: pad }} />}>
          {data.data.map(ad => <AdRow key={adKey(ad)} ad={ad} onOpen={onOpen} />)}
        </Stack>
        <Stack direction="row" sx={{ gap: 1, borderTop: '1px solid', borderColor: 'divider', alignItems: 'center', justifyContent: 'space-between', px: pad, py: 1.5, flexWrap: 'wrap' }}>
          <Typography color="text.secondary" variant="caption">
            {totals.prior_customers ? format(totals.prior_customers) + ' pelanggan lama di luar hitungan prospek' : 'Satu kontak dihitung sekali'}
          </Typography>
          {pages > 1 && <Stack direction="row" sx={{ alignItems: 'center', gap: .75 }}>
            <IconButton size="small" aria-label="Halaman iklan sebelumnya" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}><ChevronLeftIcon /></IconButton>
            <Typography variant="caption">{data.page} dari {pages}</Typography>
            <IconButton size="small" aria-label="Halaman iklan berikutnya" disabled={data.page >= pages} onClick={() => setPage(data.page + 1)}><ChevronRightIcon /></IconButton>
          </Stack>}
        </Stack>
      </Collapse>}
  </Box>;
}
