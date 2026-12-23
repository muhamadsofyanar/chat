// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { ChatMsg } from '../../types';

// Old incoming voice notes were stored without a PTT flag or a filename.
// Keep ordinary file attachments and music distinct from a voice note.
export function isVoiceNote(m: Pick<ChatMsg, 'media_type' | 'file_name' | 'mimetype' | 'voice_note' | 'audio_waveform'>) {
  return m.media_type === 'audio' && (!!m.voice_note || !!m.audio_waveform ||
    (!m.file_name && (!m.mimetype || /ogg|opus/i.test(m.mimetype))));
}

export function audioClock(value: number) {
  const seconds = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  const mins = Math.floor(seconds / 60);
  return (mins >= 60 ? Math.floor(mins / 60) + ':' + String(mins % 60).padStart(2, '0') : mins) +
    ':' + String(seconds % 60).padStart(2, '0');
}

// Resample actual amplitudes to fit the bubble. Keep quiet intervals as dots.
export function voiceBars(samples: ArrayLike<number>, count = 45) {
  if (!samples.length || count < 1) return [];
  const bars = Array.from({ length: count }, (_, i) => {
    const start = Math.floor(i * samples.length / count);
    const end = Math.max(start + 1, Math.floor((i + 1) * samples.length / count));
    let peak = 0;
    for (let j = start; j < end; j++) peak = Math.max(peak, Math.abs(samples[j]));
    return peak;
  });
  const amplitude = Math.max(...bars);
  return bars.map(level => amplitude ? Math.max(3, Math.round(26 * level / amplitude)) : 3);
}

export function whatsappBars(data?: string) {
  if (!data || data.length > 344) return [];
  try {
    const samples = Uint8Array.from(atob(data), byte => byte.charCodeAt(0));
    return voiceBars(samples);
  } catch { return []; }
}

// Some recordings sent from this browser have no WhatsApp envelope. Decode
// only short audio that is already stored locally or has begun playing.
export async function localVoiceBars(url: string, signal: AbortSignal) {
  if (typeof OfflineAudioContext === 'undefined') return [];
  const response = await fetch(url, { signal, cache: 'force-cache', redirect: 'error' });
  const limit = 2 * 1024 * 1024;
  if (!response.ok || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    return [];
  }
  const data = await response.arrayBuffer();
  signal.throwIfAborted();
  if (!data.byteLength || data.byteLength > limit) return [];
  const context = new OfflineAudioContext(1, 1, 8000);
  const decoded = await context.decodeAudioData(data);
  signal.throwIfAborted();
  return voiceBars(decoded.getChannelData(0));
}
