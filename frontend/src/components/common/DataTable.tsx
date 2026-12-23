// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import WorkspaceIllustration from "../common/WorkspaceIllustration";
import { useState, type ReactNode } from 'react';
import { Box, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, Typography } from '@mui/material';

export type DataColumn<T> = {
  id: string;
  label: string;
  render: (row: T) => ReactNode;
  width?: number | string;
  align?: 'left' | 'center' | 'right';
};

/** MUI table with shared spacing, horizontal containment and local pagination. */
export default function DataTable<T>({ rows, columns, rowKey, label, emptyText = 'Tidak ada hasil.' }: {
  rows: T[];
  columns: DataColumn<T>[];
  rowKey: (row: T) => string | number;
  label: string;
  emptyText?: string;
}) {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
  return <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
    <TableContainer sx={{ border: 0, borderRadius: 0 }}>
      <Table aria-label={label} sx={{ tableLayout: 'fixed' }}>
        <TableHead><TableRow>{columns.map(column => <TableCell key={column.id} align={column.align} sx={{ width: column.width }}>{column.label}</TableCell>)}</TableRow></TableHead>
        <TableBody>
          {rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(row => <TableRow hover key={rowKey(row)}>
            {columns.map(column => <TableCell key={column.id} align={column.align} sx={{ verticalAlign: 'top', overflowWrap: 'anywhere' }}>{column.render(row)}</TableCell>)}
          </TableRow>)}
          {!rows.length && <TableRow><TableCell colSpan={columns.length}><Box sx={{ py: 4, textAlign: 'center' }}><WorkspaceIllustration kind="search" size={145} /><Typography color="text.secondary">{emptyText}</Typography></Box></TableCell></TableRow>}
        </TableBody>
      </Table>
    </TableContainer>
    {!!rows.length && <TablePagination component="div" count={rows.length} page={currentPage} rowsPerPage={pageSize} rowsPerPageOptions={[10, 25, 50]}
      onPageChange={(_, next) => setPage(next)} onRowsPerPageChange={event => { setPageSize(Number(event.target.value)); setPage(0); }}
      labelRowsPerPage="Per halaman" labelDisplayedRows={({ from, to, count }) => `${from}–${to} dari ${count}`}
      getItemAriaLabel={type => type === 'next' ? 'Halaman berikutnya' : type === 'previous' ? 'Halaman sebelumnya' : type === 'first' ? 'Halaman pertama' : 'Halaman terakhir'}
      sx={{ borderTop: '1px solid', borderColor: 'divider', '& .MuiTablePagination-toolbar': { px: 1.5, gap: .5 }, '& .MuiTablePagination-selectLabel': { display: { xs: 'none', sm: 'block' } }, '& .MuiTablePagination-actions': { ml: 1 } }} />}
  </Paper>;
}
