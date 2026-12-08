// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Box, Button, CircularProgress, ListItemButton, Paper, Popper, Stack, Typography } from '@mui/material';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import { useTemplates } from '../../hooks';
import { loadTemplateAttachment } from '../../services/templateAttachment';
import { swalToast } from '../../services/swal';
import type { Template } from '../../types';

export type TemplateShortcut = { value: string; start: number; end: number; query: string };

function readShortcut(input: HTMLTextAreaElement): TemplateShortcut | null {
  if (input.selectionStart !== input.selectionEnd) return null;
  const before = input.value.slice(0, input.selectionStart);
  // A slash must begin a word, so URLs and dates keep their usual behavior.
  const match = before.match(/(?:^|\s)\/([^\s/]*)$/);
  if (!match) return null;
  const suffix = input.value.slice(input.selectionStart).match(/^[^\s/]*/)?.[0] || '';
  return {
    value: input.value,
    start: input.selectionStart - match[1].length - 1,
    end: input.selectionStart + suffix.length,
    query: match[1].toLocaleLowerCase(),
  };
}

export function useTemplateShortcuts({ agentId, inputRef, onPick }: {
  agentId: number;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onPick: (body: string, attachment: File | undefined, shortcut: TemplateShortcut) => void;
}) {
  const templates = useTemplates(agentId);
  const [shortcut, setShortcut] = useState<TemplateShortcut | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const request = useRef<AbortController | null>(null);
  const dismissed = useRef<{ value: string; cursor: number } | null>(null);
  const listId = useId();
  const matches = (templates.data || []).filter(template => !shortcut?.query
    || `${template.title}\n${template.body}`.toLocaleLowerCase().includes(shortcut.query));
  const selectedIndex = Math.min(activeIndex, Math.max(0, matches.length - 1));
  const activeId = shortcut && matches.length ? `${listId}-${matches[selectedIndex].id}` : undefined;

  useEffect(() => () => { request.current?.abort(); }, []);
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  const close = () => {
    const input = inputRef.current;
    dismissed.current = input ? { value: input.value, cursor: input.selectionStart } : null;
    request.current?.abort();
    request.current = null;
    setLoadingId(null);
    setShortcut(null);
  };

  const syncInput = (input: HTMLTextAreaElement) => {
    const keepClosed = dismissed.current?.value === input.value && dismissed.current.cursor === input.selectionStart;
    if (!keepClosed) dismissed.current = null;
    const next = keepClosed ? null : readShortcut(input);
    if (next?.value === shortcut?.value && next?.start === shortcut?.start
      && next?.end === shortcut?.end && next?.query === shortcut?.query) return;
    request.current?.abort();
    request.current = null;
    setLoadingId(null);
    setShortcut(next);
    setActiveIndex(0);
  };

  const pick = async (template: Template) => {
    if (!shortcut || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoadingId(template.id);
    try {
      const attachment = await loadTemplateAttachment(agentId, template, controller.signal);
      if (controller.signal.aborted || inputRef.current?.value !== shortcut.value) return;
      close();
      onPick(template.body, attachment, shortcut);
    } catch {
      if (!controller.signal.aborted) swalToast('Lampiran template belum berhasil dimuat. Coba pilih lagi.', 'error');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoadingId(null);
      }
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!shortcut || event.nativeEvent.isComposing) return false;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return true;
    }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !event.shiftKey) {
      event.preventDefault();
      if (matches.length) setActiveIndex((selectedIndex + (event.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length);
      return true;
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey) {
      if (event.key === 'Tab' && !matches.length) { close(); return false; }
      event.preventDefault();
      if (matches[selectedIndex]) void pick(matches[selectedIndex]);
      return true;
    }
    return false;
  };

  const popup = (
    <Popper open={Boolean(shortcut)} anchorEl={() => inputRef.current!} placement="top-start"
      modifiers={[{ name: 'offset', options: { offset: [0, 12] } }, { name: 'preventOverflow', options: { padding: 12 } }]}
      sx={{ zIndex: theme => theme.zIndex.modal + 1, width: { xs: 'calc(100vw - 24px)', sm: 360 }, maxWidth: 'calc(100vw - 24px)' }}>
      <Paper variant="outlined" onMouseDown={event => event.preventDefault()}
        sx={{ borderRadius: 1.5, overflow: 'hidden', boxShadow: 4 }}>
        <Stack direction="row" sx={{ px: 1.5, py: 1, justifyContent: 'space-between', alignItems: 'center', borderBottom: 1, borderColor: 'divider' }}>
          <Typography sx={{ fontSize: 13, fontWeight: 700 }}>Template pesan</Typography>
          <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>↑↓ pilih · Enter · Esc tutup</Typography>
        </Stack>
        <Box id={listId} role="listbox" aria-label="Template pesan" aria-busy={templates.isPending || loadingId !== null}
          sx={{ maxHeight: 'min(300px, 40dvh)', overflowY: 'auto', overscrollBehavior: 'contain', py: 0.5 }}>
          {templates.isPending ? (
            <Stack direction="row" spacing={1} sx={{ p: 1.5, alignItems: 'center' }} role="status">
              <CircularProgress size={16} /><Typography variant="body2">Memuat template…</Typography>
            </Stack>
          ) : templates.isError ? (
            <Box sx={{ px: 1.5, py: 1 }} role="status">
              <Typography variant="body2" color="text.secondary">Template belum berhasil dimuat.</Typography>
              <Button size="small" onClick={() => void templates.refetch()}>Coba lagi</Button>
            </Box>
          ) : !matches.length ? (
            <Typography role="status" sx={{ px: 1.5, py: 1, fontSize: 13, color: 'text.secondary' }}>
              {templates.data?.length ? 'Template tidak ditemukan.' : 'Belum ada template. Buat di menu Template.'}
            </Typography>
          ) : matches.map((template, index) => (
            <ListItemButton key={template.id} id={`${listId}-${template.id}`} role="option" tabIndex={-1}
              aria-selected={selectedIndex === index} selected={selectedIndex === index} disabled={loadingId !== null}
              onClick={() => void pick(template)} sx={{ display: 'block', px: 1.5, py: 1 }}>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600 }}>{template.title}</Typography>
                {template.file_name && <AttachFileIcon sx={{ fontSize: 16, color: 'text.secondary' }} titleAccess="Ada lampiran" />}
                {loadingId === template.id && <CircularProgress size={14} />}
              </Stack>
              <Typography sx={{ fontSize: 12, color: 'text.secondary', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>
                {template.body || template.file_name}
              </Typography>
            </ListItemButton>
          ))}
        </Box>
      </Paper>
    </Popper>
  );

  return {
    popup, close, syncInput, handleKeyDown,
    inputProps: {
      'aria-autocomplete': 'list' as const,
      'aria-controls': shortcut ? listId : undefined,
      'aria-expanded': Boolean(shortcut),
      'aria-activedescendant': activeId,
    },
  };
}
