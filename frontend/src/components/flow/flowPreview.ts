// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { FlowOption } from '../../types';
import { flowUsesButtons, type FlowDraft } from './flowDraft.ts';

export interface FlowBubble {
  text: string;
  customer?: boolean;
  image_url?: string;
  buttons?: { id: string; label: string }[];
  numbered?: { index: number; line: string }[];
}

// Match renderFlowNodeResult and flowDeliveryParts even for an unfinished draft.
// The interactive test uses the server's own messages and opaque button IDs.
function menu(draft: FlowDraft, id: string, prefix = ''): FlowBubble {
  const node = draft.nodes[id];
  const buttons = flowUsesButtons(draft.displayMode, node);
  const body = [prefix.trim(), node.message.trim()].filter(Boolean).join('\n\n');
  const navigation = id === draft.root ? 'Ketik *keluar* untuk menutup menu.' : 'Ketik *0* untuk kembali · *keluar* untuk menutup menu.';
  const options = node.options.map((item, index) => ({
    index, key: item.key.trim(), label: item.label?.trim() || '',
  })).filter(item => item.label);
  const numbered = buttons ? [] : options.map(({ index, key, label }) => ({ index, line: key + '. ' + label }));
  return {
    text: [body, numbered.map(item => item.line).join('\n'), navigation].filter(Boolean).join('\n\n'),
    buttons: buttons ? options.map(({ index, label }) => ({ id: String(index), label })) : [],
    numbered,
  };
}

function inputFor(option: FlowOption, buttons: boolean) {
  return (buttons ? option.label : option.key)?.trim() || '';
}

export function draftMessages(draft: FlowDraft, id: string, selected: number | null, imageBaseURL: string): FlowBubble[] {
  const node = draft.nodes[id];
  const messages: FlowBubble[] = [];
  let prompt = draft.trigger.trim();
  if (id !== draft.root) {
    const parent = Object.values(draft.nodes).find(n => n.options.some(o => o.action === 'goto' && o.target === id));
    const link = parent?.options.find(o => o.action === 'goto' && o.target === id);
    prompt = parent && link ? inputFor(link, flowUsesButtons(draft.displayMode, parent)) : '';
  }
  if (prompt) messages.push({ customer: true, text: prompt });
  const current = menu(draft, id);
  if (node.message.trim() || node.options.length || id !== draft.root) messages.push(current);

  const option = selected === null ? undefined : node.options[selected];
  if (!option?.label?.trim()) return messages;
  const input = inputFor(option, !!current.buttons?.length);
  if (input) messages.push({ customer: true, text: input });
  if (option.action === 'goto') {
    if (option.target && draft.nodes[option.target]) messages.push(menu(draft, option.target));
    return messages;
  }
  const reply = option.reply?.trim() || '';
  if (option.image) {
    const split = Array.from(reply).length > 1000;
    messages.push({ text: split ? '' : reply, image_url: imageBaseURL + option.image });
    if (split) messages.push({ text: reply });
  } else if (reply && option.action !== 'reply_menu') {
    messages.push({ text: reply });
  }
  if (option.action === 'reply_menu') messages.push(menu(draft, id, option.image ? '' : reply));
  return messages;
}
