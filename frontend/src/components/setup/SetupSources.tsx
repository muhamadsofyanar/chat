// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState, type ComponentProps } from 'react';
import { Alert, Box, Button, ButtonBase, LinearProgress, Stack, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import NextIcon from '@mui/icons-material/ArrowForwardRounded';
import EditIcon from '@mui/icons-material/EditOutlined';
import BookIcon from '@mui/icons-material/MenuBookOutlined';
import { useProducts } from '../../hooks';
import type { Product } from '../../types';
import { knowledgeAvailable, knowledgeStatus } from '../../services/knowledgeList';
import SetupKnowledge from '../knowledge/SetupKnowledge';
import ProductChoices from '../products/ProductChoices';
import ProductEditor from '../products/ProductEditor';
import { emptySetupProduct, productAcceptsOrders, productHasInformation, productTypes, type SetupKind } from '../products/productConfig';
import SetupProduct from './SetupProduct';

type Props = ComponentProps<typeof SetupKnowledge> & {
  aiEnabled: boolean;
  onProfile: () => void;
  profileReady: boolean;
};

export default function SetupSources(props: Props) {
  const catalog = useProducts(props.agentId);
  const products = Array.isArray(catalog.data) ? catalog.data : [];
  const [selection, select] = useState<SetupKind | 'knowledge' | 'choose'>();
  const [review, setReview] = useState(false);
  const [edit, setEdit] = useState<Product>();
  const [drafts, setDrafts] = useState(() => ({ physical: emptySetupProduct(), digital: emptySetupProduct(), service: emptySetupProduct() }));
  const [expanded, setExpanded] = useState(false);
  const available = props.items.filter(item => knowledgeAvailable(item)).length;
  const pending = props.items.filter(item => knowledgeStatus(item) === 'draft').length;
  const published = props.items.filter(item => knowledgeStatus(item) === 'published').length;
  const saved = !!(products.length || pending || published);
  const usable = available > 0 || products.some(productHasInformation);
  const summary = saved && !selection;
  const openKnowledge = () => { setReview(false); select('knowledge'); };
  const back = () => select(undefined);

  const finishProduct = () => {
    if (selection && selection !== 'choose' && selection !== 'knowledge') {
      setDrafts(previous => ({ ...previous, [selection]: emptySetupProduct() }));
    }
    back();
  };

  if (selection === 'knowledge') return <SetupKnowledge {...props} initialReview={review ? (pending ? 'draft' : 'published') : null} onBack={back} />;
  return <Stack className="workspace-enter" sx={{ minWidth: 0, mt: { xs: 2, sm: 3 }, gap: 2.5 }}>
    {props.aiEnabled && <Alert severity="info">AI aktif. Produk yang disimpan dan pengetahuan yang diterbitkan langsung digunakan.</Alert>}
    {selection && selection !== 'choose' ? <SetupProduct key={selection} agentId={props.agentId} products={products} kind={selection}
      onEdit={setEdit} draft={drafts[selection]} onChange={draft => setDrafts(previous => ({ ...previous, [selection]: draft }))}
      onBack={() => select('choose')} onSaved={finishProduct} /> : <>
      <Box>
        <Typography component="h2" sx={{ fontWeight: 500, fontSize: { xs: 19, sm: 22 }, lineHeight: 1.4 }}>
          {summary ? 'Sumber jawaban' : saved ? 'Apa yang ingin ditambahkan?' : 'Apa yang perlu AI pelajari?'}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>
          {summary ? 'Periksa informasi yang akan dipakai AI.' : 'Mulai dari satu jenis. Anda bisa menambah yang lain nanti.'}
        </Typography>
      </Box>
      {(catalog.isLoading || props.loading) && <LinearProgress aria-label="Memuat sumber" />}
      {catalog.isError && <Alert severity="warning" action={<Button onClick={() => void catalog.refetch()}>Coba lagi</Button>}>Katalog belum bisa dimuat.</Alert>}
      {props.error && <Alert severity="warning" action={<Button onClick={props.onRetry}>Coba lagi</Button>}>Pengetahuan belum bisa dimuat.</Alert>}
      {summary ? <>
        <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '18px', overflow: 'hidden' }}>
          {products.slice(0, expanded ? products.length : 3).map((product, index) =>
            <ButtonBase key={product.id} aria-label={'Edit ' + product.name} onClick={() => setEdit(product)}
              sx={{ width: '100%', p: 2, gap: 1.5, textAlign: 'left', borderTop: index ? '1px solid' : 0, borderColor: 'divider',
                '&:hover, &.Mui-focusVisible': { bgcolor: 'action.hover' } }}>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography variant="subtitle2" sx={{ overflowWrap: 'anywhere' }}>{product.name}</Typography>
                <Typography variant="body2" color={productHasInformation(product) ? 'text.secondary' : 'warning.main'} sx={{ overflowWrap: 'anywhere' }}>
                  {productTypes.find(type => type.value === (product.product_type || 'physical'))?.label}
                  {product.price && ' · ' + product.price}
                  {productHasInformation(product) ? (productAcceptsOrders(product) ? ' · Terima pesanan' : ' · Tanya jawab saja') : ' · Lengkapi harga atau detail'}
                </Typography>
              </Box>
              <EditIcon color="primary" fontSize="small" />
            </ButtonBase>)}
          {products.length > 3 && <Button sx={{ m: 1 }} onClick={() => setExpanded(!expanded)}>{expanded ? 'Tampilkan lebih sedikit' : 'Lihat ' + products.length + ' produk'}</Button>}
          {!!(published || pending) && <Stack direction="row" sx={{ py: 1.5, px: 2, alignItems: 'center', gap: 1, flexWrap: 'wrap',
            borderTop: products.length ? '1px solid' : 0, borderColor: 'divider' }}>
            <Box sx={{ flex: 1, minWidth: 128 }}>
              <Typography variant="subtitle2">Pengetahuan</Typography>
              <Typography variant="body2" color="text.secondary">{[available + ' aktif', published > available && (published - available) + ' di luar masa berlaku', pending > 0 && pending + ' draf'].filter(Boolean).join(' · ')}</Typography>
            </Box>
            <Button onClick={() => { setReview(true); select('knowledge'); }}>{pending ? 'Tinjau draf' : 'Kelola'}</Button>
          </Stack>}
        </Box>
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
          <Button startIcon={<AddIcon />} onClick={() => select('choose')}>Tambah produk</Button>
          <Button startIcon={<BookIcon />} onClick={openKnowledge}>Tambah pengetahuan</Button>
        </Stack>
        {!props.profileReady && <Alert severity="warning" action={<Button onClick={props.onProfile}>Atur profil</Button>}>Lengkapi profil asisten sebelum mencoba chat.</Alert>}
      </> : <ProductChoices onChange={select} onKnowledge={openKnowledge} />}
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={selection === 'choose' && saved ? back : props.onBack}>Kembali</Button>
        {summary && usable && <Button variant="contained" disabled={!props.profileReady || catalog.isFetching || props.loading}
          endIcon={<NextIcon />} onClick={props.onContinue}>Lanjut coba chat</Button>}
      </Stack>
    </>}
    {edit && <ProductEditor agentId={props.agentId} product={edit} onSaved={finishProduct} onClose={() => setEdit(undefined)} />}
  </Stack>;
}
