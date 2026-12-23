// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useRef, useState } from 'react';
import { useTestChat, type ChatImageReference, type ServiceSimulation, type TestChatResponse } from '../hooks';
import { newSimulationID } from './simulationLog';

export type Msg = {
  role: 'user' | 'bot';
  text: string;
  image_url?: string;
  image?: ChatImageReference;
  escalate?: boolean;
  model?: string;
  tool_names?: string;
  tool_calls?: number;
  handoff_reason?: string;
  error?: boolean;
  diagnostics?: TestChatResponse;
  turnId?: string;
  logSaved?: boolean;
  question?: string;
};

// Both the full simulator and first-time setup carry the same session, images and
// collection state. A preset can start a separate conversation after handoff.
export function useSimulationChat(agentId: number, guided = false) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [serviceSession, setServiceSession] = useState<ServiceSimulation | null>(null);
  const [handoffPaused, setHandoffPaused] = useState(false);
  const [sessionId, setSessionId] = useState(newSimulationID);
  const [pendingTurnId, setPendingTurnId] = useState<string>();
  const [learningNotice, setLearningNotice] = useState('');
  const [retestQuestion, setRetestQuestion] = useState('');
  const testChat = useTestChat(agentId);
  const messagesBoxRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const messagesBox = messagesBoxRef.current;
    if (!messagesBox) return;
    messagesBox.scrollTo({
      top: messagesBox.scrollHeight,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [msgs, testChat.isPending]);

  const send = async (preset?: string, fresh = false) => {
    const text = (preset ?? input).trim();
    if (!text || testChat.isPending || (handoffPaused && !fresh)) return;

    const history = fresh ? [] : msgs.filter(message => !message.error).map(message => ({ role: message.role, text: message.text, image: message.image }));
    const nextSessionId = fresh ? newSimulationID() : sessionId;
    if (fresh) { setSessionId(nextSessionId); setServiceSession(null); setHandoffPaused(false); setLearningNotice(''); setRetestQuestion(''); }
    const turnId = newSimulationID();
    setPendingTurnId(turnId);
    setMsgs(current => [...(fresh ? [] : current), { role: 'user', text }]);
    setInput('');

    try {
      const response = await testChat.mutateAsync({ turn_id: turnId, session_id: nextSessionId, message: text, history, service_session: fresh ? null : serviceSession });
      setHandoffPaused(response.escalate);
      setServiceSession(response.service_session || null);
      setMsgs(current => [...current, {
        role: 'bot',
        question: text,
        text: response.reply,
        image_url: response.image_url,
        image: response.image,
        escalate: response.escalate,
        model: response.model,
        diagnostics: response,
        turnId: response.turn_id || turnId, logSaved: response.log_saved,
        tool_names: response.tool_names, tool_calls: response.tool_calls, handoff_reason: response.handoff_reason,
      }]);
    } catch (error) {
      const detail = (error as { response?: { data?: { error?: string; turn_id?: string; log_saved?: boolean } } }).response?.data;
      setMsgs(current => [...current, {
        role: 'bot',
        text: detail?.error || 'Simulasi belum berhasil dijalankan. Periksa konfigurasi AI, lalu coba lagi.',
        turnId: detail?.turn_id || turnId, logSaved: detail?.log_saved,
        error: true,
      }]);
    } finally {
      setPendingTurnId(undefined);
      if (!guided) window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const reset = () => {
    setMsgs([]);
    setServiceSession(null);
    setHandoffPaused(false);
    setInput('');
    setSessionId(newSimulationID());
    if (!guided) window.setTimeout(() => inputRef.current?.focus(), 0);
  };


  return { msgs, input, setInput, handoffPaused, setHandoffPaused, pendingTurnId,
    learningNotice, setLearningNotice, retestQuestion, setRetestQuestion,
    testChat, messagesBoxRef, inputRef, send, reset };
}
