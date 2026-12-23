// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Avatar, Box, Button, ButtonBase, LinearProgress, Paper, Popper, Typography, alpha } from '@mui/material';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useInboxInfo } from './useInboxTools';
import { avatarColor, contactInitial, displayNumber } from './contactDirectory';
import { insertMention, mentionAt, mentionName, type MentionDraft } from './groupMentions';
import type { Person } from './groupTools';
import { swalToast } from '../../services/swal';

export function useGroupMentions(agentId: number, group: string, inputRef: RefObject<HTMLTextAreaElement | null>,
  drafts: Map<string, MentionDraft>, write: (text: string) => void) {
  const listId = useId();
  const scroll = useRef<HTMLDivElement>(null);
  const [token, setToken] = useState<ReturnType<typeof mentionAt>>(null);
  const [position, setPosition] = useState(0);
  const members = useInboxInfo<Person[]>(agentId, 'group-members', { group }, !!token);
  const term = token?.query || '';
  const choices = useMemo(() => {
    if (!Array.isArray(members.data)) return [];
    const phone = term.replace(/^\+/, '').replace(/^0/, '62');
    return members.data.filter(row => !row.self && (mentionName(row).toLowerCase().includes(term) ||
      (!!phone && row.number?.includes(phone)))).sort((a, b) => mentionName(a).localeCompare(mentionName(b), 'id'));
  }, [members.data, term]);
  const active = Math.min(position, choices.length - 1);
  // eslint-disable-next-line react-hooks/incompatible-library
  const list = useVirtualizer({ count: choices.length, getScrollElement: () => scroll.current,
    estimateSize: () => 52, overscan: 4, getItemKey: i => choices[i].id, enabled: !!token });
  const close = () => setToken(null);
  function syncInput(input: HTMLTextAreaElement) {
    if (!group.endsWith('@g.us')) return;
    const next = input.selectionStart === input.selectionEnd ? mentionAt(input.value, input.selectionStart) : null;
    if (next && drafts.get(group)?.tags.some(tag => tag.start === next.start)) return close();
    if (next?.value === token?.value && next?.start === token?.start && next?.query === token?.query) return;
    setToken(next);
    setPosition(0);
    scroll.current?.scrollTo({ top: 0 });
  }
  function pick(person: Person) {
    const input = inputRef.current;
    if (!input || !token || input.value !== token.value) return close();
    const { draft, cursor } = insertMention(drafts.get(group), token, person);
    if (draft.value.length > input.maxLength) return swalToast('Pesan terlalu panjang.', 'warning');
    write(draft.value);
    drafts.set(group, draft);
    close();
    input.focus({ preventScroll: true });
    input.setSelectionRange(cursor, cursor);
  }
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!token || event.nativeEvent.isComposing || event.shiftKey) return false;
    if (event.key === 'Escape') {
      close();
      event.stopPropagation();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (choices.length) {
        const index = (active + (event.key === 'ArrowUp' ? -1 : 1) + choices.length) % choices.length;
        setPosition(index);
        list.scrollToIndex(index, { align: 'auto' });
      }
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      if (choices[active] && !members.isError) pick(choices[active]);
      else close();
    } else return false;
    event.preventDefault();
    return true;
  }

  const popup = token && <Popper open anchorEl={() => inputRef.current!} placement="top-start"
    modifiers={[{ name: 'offset', options: { offset: [0, 10] } }, { name: 'preventOverflow', options: { padding: 12 } }]}
    sx={{ zIndex: theme => theme.zIndex.modal + 1, width: 'min(360px, calc(100vw - 24px))' }}>
    <Paper onMouseDown={e => e.preventDefault()} elevation={5} sx={{ overflow: 'hidden', borderRadius: '18px', p: .75 }}>
      <Typography sx={{ fontSize: 13, fontWeight: 600, px: 1.25, py: 1 }}>Sebut anggota</Typography>
      {members.isFetching && <LinearProgress />}
      <Box ref={scroll} id={listId} role="listbox" aria-label="Anggota grup" aria-busy={members.isFetching}
        sx={{ maxHeight: 'min(260px, 40dvh)', overflowY: 'auto', overscrollBehavior: 'contain', scrollbarWidth: 'thin' }}>
        {members.isError ? <Button onClick={() => void members.refetch()}>Muat ulang anggota</Button> : !choices.length ?
          <Typography sx={{ p: 1.25, fontSize: 13, color: 'text.secondary' }}>{members.isPending ? 'Memuat anggota…' : 'Anggota tidak ditemukan.'}</Typography> :
          <Box sx={{ height: list.getTotalSize(), position: 'relative' }}>
            {list.getVirtualItems().map(item => {
              const row = choices[item.index];
              const color = avatarColor(row.id);
              const name = mentionName(row);
              return <ButtonBase key={row.id} id={listId + '-' + item.index} role="option" aria-selected={active === item.index}
                tabIndex={-1} onClick={() => pick(row)} sx={{ position: 'absolute', top: item.start, left: 0, width: '100%',
                  height: item.size, px: 1, textAlign: 'left', borderRadius: '12px', justifyContent: 'flex-start', gap: 1.25,
                  bgcolor: active === item.index ? 'action.selected' : undefined, '&:hover': { bgcolor: 'action.hover' } }}>
                <Avatar aria-hidden sx={{ width: 36, height: 36, fontSize: 16, bgcolor: alpha(color, .25), color: 'text.primary' }}>{contactInitial(name) || '#'}</Avatar>
                <Box sx={{ minWidth: 0 }}>
                  <Typography noWrap sx={{ fontSize: 14 }}>{name}</Typography>
                  {row.name && row.number && <Typography noWrap sx={{ color: 'text.secondary', fontSize: 12 }}>{displayNumber(row.number)}</Typography>}
                </Box>
              </ButtonBase>;
            })}
          </Box>}
      </Box>
    </Paper>
  </Popper>;
  return { syncInput, close, handleKeyDown, popup, inputProps: token && { 'aria-expanded': true, 'aria-controls': listId,
    'aria-activedescendant': active >= 0 ? listId + '-' + active : undefined } };
}
