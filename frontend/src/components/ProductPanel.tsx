// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useMemo, useState } from 'react';
import { isAxiosError } from 'axios';
import { Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Grid, IconButton, InputAdornment, MenuItem, Paper, Stack, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, Tabs, TextField, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import InventoryIcon from '@mui/icons-material/Inventory2Outlined';
import SendIcon from '@mui/icons-material/Send';
import SearchIcon from '@mui/icons-material/Search';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import { useProducts, useDeleteProduct, useSendProduct, useProductOrders } from '../hooks';
import type { Product, ProductOrder, ProductType } from '../types';
import { swalConfirm, swalToast } from '../services/swal';
import { normalizePhone, isValidPhone } from '../services/phone';
import PageHeader from './PageHeader';
import EmptyState from './common/EmptyState';
import DataTable from './common/DataTable';
import InteractiveReplies from './products/InteractiveReplies';
import ProductEditor from './products/ProductEditor';
import { productTypes } from './products/productConfig';

function orderStatusLabel(status: string) {
  if (status === 'confirmed') return 'Dicatat';
  if (status === 'pending_cs') return 'Menunggu CS';
  if (status === 'cancelled') return 'Dibatalkan';
  return status || 'Baru';
}

function orderStatusColor(status: string): 'success' | 'warning' | 'default' {
  if (status === 'confirmed') return 'success';
  if (status === 'pending_cs') return 'warning';
  return 'default';
}

function formatOrderDate(value: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function orderDetailRows(order: ProductOrder) {
  const summary = (order.summary || '').replace(/\*/g, '');
  return summary
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !line.toLowerCase().startsWith('ringkasan pesanan'))
    .map(line => {
      const separator = line.indexOf(':');
      if (separator === -1) return { label: 'Info', value: line };
      return {
        label: line.slice(0, separator).trim(),
        value: line.slice(separator + 1).trim(),
      };
    })
    .filter(row => row.value && row.label.toLowerCase() !== 'produk');
}



export default function ProductPanel({ agentId }: { agentId: number }) {
  const catalog = useProducts(agentId);
  const orderQuery = useProductOrders(agentId);
  const products = catalog.data || [];
  const orders = orderQuery.data || [];
  const removeProduct = useDeleteProduct(agentId);
  const send = useSendProduct(agentId);
  const [editing, setEditing] = useState<Product | null | undefined>(undefined);
  const [view, setView] = useState<'catalog' | 'orders' | 'interactive'>('catalog');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<ProductType | 'all'>('all');
  const [selectedOrder, setSelectedOrder] = useState<ProductOrder | null>(null);
  const [orderPage, setOrderPage] = useState(0);
  const [orderRowsPerPage, setOrderRowsPerPage] = useState(5);
  const visibleOrderPage = Math.min(orderPage, Math.max(0, Math.ceil(orders.length / orderRowsPerPage) - 1));
  const [sending, setSending] = useState<Product | null>(null);
  const [sendTo, setSendTo] = useState('');
  const [sendError, setSendError] = useState('');
  const filtered = useMemo(() => (catalog.data || []).filter(p => (kind === 'all' || (p.product_type || 'physical') === kind) && `${p.name} ${p.description}`.toLowerCase().includes(query.toLowerCase())), [catalog.data, kind, query]);
  const remove = async (product: Product) => {
    if (!await swalConfirm(`Hapus "${product.name}"?`)) return;
    try { await removeProduct.mutateAsync(product.id); swalToast('Produk dihapus', 'success'); }
    catch { swalToast('Gagal menghapus produk', 'error'); }
  };
  const sendProduct = async () => {
    const to = normalizePhone(sendTo);
    if (!sending || !isValidPhone(to)) { setSendError('Masukkan nomor dengan kode negara yang benar.'); return; }
    try { await send.mutateAsync({ pid: sending.id, to }); setSending(null); setSendTo(''); swalToast('Produk terkirim', 'success'); }
    catch (e) { setSendError(isAxiosError<{ error?: string }>(e) ? e.response?.data?.error || 'Gagal mengirim produk' : 'Gagal mengirim produk'); }
  };
  const identity = (p: Product) => <Stack direction="row" spacing={2} sx={{ alignItems: 'center', minWidth: 0 }}>
    <Box sx={{ width: 56, height: 56, flexShrink: 0, borderRadius: 1, bgcolor: 'action.hover', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
      {p.image_url ? <Box component="img" src={p.image_url} alt="" loading="lazy" sx={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <InventoryIcon color="disabled" />}
    </Box>
    <Box sx={{ minWidth: 0 }}><Button variant="text" color="inherit" onClick={() => setEditing(p)} sx={{ p: 0, minWidth: 0, textAlign: 'left', fontWeight: 650, justifyContent: 'flex-start' }}>{p.name}</Button><Typography variant="body2" color="text.secondary" noWrap sx={{ mt: .5 }}>{p.description || 'Belum ada deskripsi'}</Typography></Box>
  </Stack>;
  const typeBadge = (p: Product) => <Chip variant="outlined" size="small" color={p.product_type === 'digital' ? 'primary' : 'default'} label={productTypes.find(t => t.value === (p.product_type || 'physical'))?.label || 'Lainnya'} />;
  const actions = (p: Product) => <Stack direction="row" spacing={.5} sx={{ justifyContent: 'flex-end', alignItems: 'center' }}>
    <Button size="small" startIcon={<EditIcon />} sx={{ whiteSpace: 'nowrap', flexShrink: 0 }} onClick={() => setEditing(p)}>Edit</Button>
    <Tooltip title="Kirim produk"><IconButton size="small" aria-label={`Kirim ${p.name}`} onClick={() => { setSending(p); setSendTo(''); setSendError(''); }}><SendIcon fontSize="small" /></IconButton></Tooltip>
    <Tooltip title="Hapus produk"><IconButton size="small" aria-label={`Hapus ${p.name}`} disabled={removeProduct.isPending} onClick={() => void remove(p)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
  </Stack>;
  return <Box>
    <PageHeader title="Produk" subtitle="Katalog dan pesanan pelanggan." action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(null)}>Tambah produk</Button>} />
    <Tabs variant="scrollable" scrollButtons="auto" value={view} onChange={(_, value) => setView(value)} aria-label="Katalog dan pesanan" sx={{ mb: 3, borderBottom: '1px solid', borderColor: 'divider' }}><Tab value="catalog" label={`Katalog (${products.length})`} /><Tab value="orders" label={`Pesanan (${orders.length})`} /><Tab value="interactive" label="Balasan interaktif" /></Tabs>
    {view === 'interactive' && <InteractiveReplies key={agentId} agentId={agentId} products={products} />}
    {view === 'catalog' && <Stack spacing={2.5}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <TextField size="small" label="Cari produk" value={query} onChange={e => setQuery(e.target.value)} slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }} sx={{ flex: 1, maxWidth: { sm: 420 } }} />
        <TextField select size="small" label="Jenis produk" value={kind} onChange={e => setKind(e.target.value as ProductType | 'all')} sx={{ minWidth: 190 }}><MenuItem value="all">Semua jenis</MenuItem>{productTypes.map(t => <MenuItem value={t.value} key={t.value}>{t.label}</MenuItem>)}</TextField>
      </Stack>
      {catalog.isError ? <Alert severity="error" action={<Button onClick={() => void catalog.refetch()}>Coba lagi</Button>}>Produk belum bisa dimuat.</Alert> : catalog.isLoading ? <Box sx={{ py: 6, textAlign: 'center' }}><CircularProgress size={28} /></Box> : !products.length ? <EmptyState illustration="package" title="Belum ada produk" description="Tambahkan produk fisik atau digital pertama Anda." /> : <>
        <Box sx={{ display: { xs: 'none', md: 'block' } }}><DataTable rows={filtered} rowKey={p => p.id} label="Katalog produk" emptyText="Tidak ada produk yang cocok." columns={[
          { id: 'product', label: 'Produk', render: identity },
          { id: 'type', label: 'Jenis', width: 170, render: typeBadge },
          { id: 'price', label: 'Harga', width: 145, render: p => <Typography variant="body2" sx={{ fontWeight: 600 }}>{p.price || 'Sesuai kebutuhan'}</Typography> },
          { id: 'actions', label: '', width: 180, align: 'right', render: actions },
        ]} /></Box>
        <Stack spacing={1.5} sx={{ display: { xs: 'flex', md: 'none' } }}>
          {!filtered.length && <Typography color="text.secondary">Tidak ada produk yang cocok.</Typography>}
          {filtered.map(p => <Paper key={p.id} variant="outlined" sx={{ p: 2 }}>{identity(p)}<Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mt: 2, gap: 1 }}>{typeBadge(p)}<Typography variant="body2" sx={{ fontWeight: 600 }}>{p.price || 'Sesuai kebutuhan'}</Typography></Stack><Divider sx={{ mt: 2, mb: 1 }} />{actions(p)}</Paper>)}
        </Stack>
      </>}
    </Stack>}
    {view === 'orders' && (orderQuery.isError ? <Alert severity="error">Pesanan belum bisa dimuat.</Alert> : orderQuery.isLoading ? <CircularProgress size={28} /> : !orders.length ? <EmptyState illustration="package" title="Belum ada pesanan" description="Pesanan muncul setelah pelanggan mengonfirmasi datanya." /> : null)}
      {view === 'orders' && !!orders?.length && (
        <Paper variant="outlined" sx={{ mt: 2, borderRadius: 1, overflow: 'hidden' }}>
          <Stack direction="row" spacing={1} sx={{ px: 1.5, py: 1.1, justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 800, lineHeight: 1.2 }}>Pesanan</Typography>
              <Typography variant="caption" color="text.secondary">Pesanan yang dikonfirmasi pelanggan.</Typography>
            </Box>
            <Chip size="small" color="primary" variant="outlined" label={orders.length} />
          </Stack>

          <TableContainer sx={{ display: { xs: 'none', md: 'block' } }}>
            <Table size="small" aria-label="Pesanan">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 800 }}>Kode</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Produk</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Pelanggan</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Waktu</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, width: 64 }}>Detail</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {orders.slice(visibleOrderPage * orderRowsPerPage, visibleOrderPage * orderRowsPerPage + orderRowsPerPage).map(order => (
                  <TableRow key={order.id} hover>
                    <TableCell><Typography variant="body2" sx={{ fontWeight: 750 }}>{order.order_code}</Typography></TableCell>
                    <TableCell sx={{ maxWidth: 220 }}>
                      <Typography variant="body2" noWrap title={order.product?.name || 'Produk'}>{order.product?.name || 'Produk'}</Typography>
                    </TableCell>
                    <TableCell><Typography variant="body2">+{order.sender}</Typography></TableCell>
                    <TableCell><Typography variant="caption" color="text.secondary">{formatOrderDate(order.created_at) || '—'}</Typography></TableCell>
                    <TableCell><Chip size="small" color={orderStatusColor(order.status)} label={orderStatusLabel(order.status)} sx={{ height: 22 }} /></TableCell>
                    <TableCell align="right">
                      <Tooltip title="Lihat detail"><IconButton size="small" onClick={() => setSelectedOrder(order)}><VisibilityIcon fontSize="small" /></IconButton></Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <Stack divider={<Divider flexItem />} sx={{ display: { xs: 'flex', md: 'none' } }}>
            {orders.slice(visibleOrderPage * orderRowsPerPage, visibleOrderPage * orderRowsPerPage + orderRowsPerPage).map(order => (
              <Button key={order.id} color="inherit" onClick={() => setSelectedOrder(order)}
                sx={{ px: 1.25, py: 1, justifyContent: 'flex-start', textAlign: 'left', textTransform: 'none', borderRadius: 0 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography variant="body2" sx={{ fontWeight: 800 }}>{order.order_code}</Typography>
                    <Chip size="small" color={orderStatusColor(order.status)} label={orderStatusLabel(order.status)} sx={{ height: 20, fontSize: 10.5 }} />
                  </Stack>
                  <Typography variant="body2" noWrap sx={{ mt: 0.25 }}>{order.product?.name || 'Produk'}</Typography>
                  <Typography variant="caption" color="text.secondary">+{order.sender} · {formatOrderDate(order.created_at) || 'Waktu tidak terbaca'}</Typography>
                </Box>
                <VisibilityIcon sx={{ ml: 1, fontSize: 18, color: 'text.secondary', flexShrink: 0 }} />
              </Button>
            ))}
          </Stack>

          <TablePagination
            component="div"
            count={orders.length}
            page={visibleOrderPage}
            onPageChange={(_event, nextPage) => setOrderPage(nextPage)}
            rowsPerPage={orderRowsPerPage}
            onRowsPerPageChange={event => { setOrderRowsPerPage(Number(event.target.value)); setOrderPage(0); }}
            rowsPerPageOptions={[5, 10, 20]}
            labelRowsPerPage="Baris"
            labelDisplayedRows={({ from, to, count }) => `${from}–${to} dari ${count}`}
            sx={{ borderTop: '1px solid', borderColor: 'divider', '& .MuiTablePagination-toolbar': { minHeight: 44 }, '& .MuiTablePagination-selectLabel': { display: { xs: 'none', sm: 'block' } } }}
          />
        </Paper>
      )}

      <Dialog open={!!selectedOrder} onClose={() => setSelectedOrder(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 850 }}>Detail pesanan</Typography>
              <Typography variant="caption" color="text.secondary">{selectedOrder?.order_code}</Typography>
            </Box>
            {selectedOrder && <Chip size="small" color={orderStatusColor(selectedOrder.status)} label={orderStatusLabel(selectedOrder.status)} />}
          </Stack>
        </DialogTitle>
        <DialogContent dividers>
          {selectedOrder && (
            <Stack spacing={1.25}>
              <Grid container spacing={1}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="caption" color="text.secondary">Produk</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>{selectedOrder.product?.name || 'Produk'}</Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="caption" color="text.secondary">Pelanggan</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>+{selectedOrder.sender}</Typography>
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <Typography variant="caption" color="text.secondary">Dibuat</Typography>
                  <Typography variant="body2">{formatOrderDate(selectedOrder.created_at) || 'Waktu tidak terbaca'}</Typography>
                </Grid>
              </Grid>
              <Divider />
              <Grid container spacing={1}>
                {orderDetailRows(selectedOrder).length ? orderDetailRows(selectedOrder).map((row, index) => (
                  <Grid key={`${row.label}-${index}`} size={{ xs: 12, sm: 6 }}>
                    <Box sx={{ bgcolor: 'action.hover', borderRadius: 1, px: 1, py: 0.75, height: '100%' }}>
                      <Typography variant="caption" color="text.secondary">{row.label}</Typography>
                      <Typography variant="body2" sx={{ mt: 0.2, wordBreak: 'break-word' }}>{row.value}</Typography>
                    </Box>
                  </Grid>
                )) : <Grid size={{ xs: 12 }}><Typography variant="body2" color="text.secondary">Belum ada detail tambahan.</Typography></Grid>}
              </Grid>
            </Stack>
          )}
        </DialogContent>
        <DialogActions><Button onClick={() => setSelectedOrder(null)}>Tutup</Button></DialogActions>
      </Dialog>


    {editing !== undefined && <ProductEditor key={`${agentId}-${editing?.id || 'new'}`} agentId={agentId} product={editing} onClose={() => setEditing(undefined)} />}
    <Dialog open={!!sending} onClose={() => !send.isPending && setSending(null)} maxWidth="xs" fullWidth>
      <DialogTitle>Kirim produk</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{ pt: 1 }}><Typography variant="body2" color="text.secondary">{sending?.name}</Typography><TextField autoFocus fullWidth label="Nomor WhatsApp" value={sendTo} onChange={e => { setSendTo(e.target.value); setSendError(''); }} placeholder="+65 8123 4567" error={!!sendError} helperText={sendError || 'Gunakan kode negara. Indonesia bisa memakai 08….'} /></Stack></DialogContent>
      <DialogActions><Button disabled={send.isPending} onClick={() => setSending(null)}>Batal</Button><Button variant="contained" startIcon={<SendIcon />} disabled={send.isPending} onClick={() => void sendProduct()}>{send.isPending ? 'Mengirim…' : 'Kirim'}</Button></DialogActions>
    </Dialog>
  </Box>;
}
