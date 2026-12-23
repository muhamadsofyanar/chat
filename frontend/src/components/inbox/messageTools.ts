// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { createContext } from 'react';
import type { ChatMsg } from '../../types';
import { isOutgoingHistoryMessage, messageActions } from './messagePresentation';

export type MessageChange = { action: 'pin' | 'unpin' | 'edit'; message: ChatMsg };

export function canForward(message: ChatMsg, outgoing: boolean) {
  if (message.media_type === 'document' && !message.media_downloadable && !message.media_available) return false;
  return outgoing === isOutgoingHistoryMessage(message) && messageActions(message, outgoing ? 'right' : 'left').canReact
    && ['', 'image', 'video', 'audio', 'document', 'sticker'].includes(message.media_type || '');
}

export type ForwardText = { id: number; text: string; outgoing: boolean };

export type SelectedMessage = ForwardText & { key: string };
export const MessageTools = createContext<{
  canVote: boolean;
  info?: (message: ChatMsg) => void;
  openInvite?: (code: string) => void;
  rememberSticker: (file: File) => void;
  updateOlderPoll: (message: ChatMsg, poll_json: string) => void;
  pinned: ReadonlySet<string>;
  forget?: (message: ChatMsg) => void;
  change?: (request: MessageChange) => void;
  relay: (messages: ChatMsg[]) => void;
  stars: ReadonlySet<string>;
  toggle: (key: string) => void;
  selection: ReadonlyMap<string, SelectedMessage> | null;
  select: (message: SelectedMessage) => void;
  forward: (message: ForwardText) => void;
} | null>(null);
