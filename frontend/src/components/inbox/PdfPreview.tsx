// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useRef, useState } from 'react';
import { Box, CircularProgress, IconButton, Stack, Typography } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist';
import ZoomViewport from './ZoomViewport';
import { useInboxPalette } from './palette';

// Load PDF.js and its same-origin worker only when a PDF is selected. Draw
// one page into an inert canvas, without HTML, forms or document actions.
export default function PdfPreview({ file, zoom }: { file: Blob; zoom: number }) {
  const WA = useInboxPalette();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [rendered, setRendered] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let loader: PDFDocumentLoadingTask | undefined;
    void (async () => {
      const [library, worker, data] = await Promise.all([
        import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'), file.arrayBuffer(),
      ]);
      if (!active) return;
      library.GlobalWorkerOptions.workerSrc = worker.default;
      loader = library.getDocument({
        data, useWorkerFetch: false, useWasm: false, maxImageSize: 24_000_000,
        enableXfa: false, useSystemFonts: true,
      });
      const document = await loader.promise;
      if (active) setPdf(document);
    })().catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      void loader?.destroy().catch(() => {});
    };
  }, [file]);

  useEffect(() => {
    const target = canvas.current;
    if (!pdf || !target) return;
    let active = true;
    let task: RenderTask | undefined;
    void (async () => {
      const sheet = await pdf.getPage(page);
      if (!active) return;
      const { width, height } = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({ scale: 1920 / Math.max(width, height) });
      target.width = Math.max(1, Math.floor(viewport.width));
      target.height = Math.max(1, Math.floor(viewport.height));
      task = sheet.render({ canvas: target, viewport, background: 'white' });
      await task.promise;
      if (active) setRendered(page);
    })().catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      task?.cancel();
    };
  }, [page, pdf]);

  if (failed) return (
    <Stack role="status" sx={{ alignItems: 'center', gap: 1, color: WA.meta }}>
      <Box sx={{ borderRadius: '7px', bgcolor: '#cf434f', color: 'white', px: 1.5, py: 1, fontWeight: 700 }}>PDF</Box>
      <Typography sx={{ fontSize: 14 }}>Pratinjau PDF tidak tersedia</Typography>
    </Stack>
  );
  return (
    <Stack sx={{ width: '100%', height: '100%', alignItems: 'center', gap: 1 }}>
      <Box sx={{ flex: 1, minHeight: 0, width: '100%', position: 'relative' }}>
        {page !== rendered && <CircularProgress aria-label="Memuat PDF" size={26} sx={{ position: 'absolute', top: '48%', left: '48%', color: WA.green }} />}
        <ZoomViewport zoom={zoom}>
          <Box component="canvas" role="img" ref={canvas} aria-label={`Halaman ${page} PDF`}
            sx={{ display: 'block', width: '100%', height: '100%', minWidth: 0, minHeight: 0, objectFit: 'contain',
              visibility: rendered === page ? 'visible' : 'hidden', filter: 'drop-shadow(0 1px 3px #0003)' }} />
        </ZoomViewport>
      </Box>
      {pdf && pdf.numPages > 1 &&
        <Stack direction="row" sx={{ alignItems: 'center', borderRadius: '24px', bgcolor: WA.panel, px: .25, gap: 1 }}>
          <IconButton aria-label="Halaman sebelumnya" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeftIcon /></IconButton>
          <Typography aria-live="polite" sx={{ color: WA.text, fontSize: 13 }}>{page} / {pdf.numPages}</Typography>
          <IconButton aria-label="Halaman berikutnya" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}><ChevronRightIcon /></IconButton>
        </Stack>}
    </Stack>
  );
}
