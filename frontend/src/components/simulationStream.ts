// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import type { SimulationLog } from './simulationLog';

// Parse incrementally: UTF-8 characters and SSE frames may span fetch chunks.
// The bearer token stays in a header, never a query string or a log export.
export async function readSimulationStream(response: Response, onProgress: (log: SimulationLog) => void) {
  if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream') || !response.body) {
    throw new Error('Sambungan progres belum tersedia.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');
      if (buffer.length > 1024 * 1024) throw new Error('Progres melebihi batas.');
      let boundary: number;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const lines = frame.split('\n');
        if (!lines.some(line => line === 'event: progress')) continue;
        const data = JSON.parse(lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')) as SimulationLog;
        if (!Array.isArray(data.events) || !data.turn_id || !data.agent_id) throw new Error('Format progres tidak valid.');
        onProgress(data);
        if (data.status !== 'running') return;
      }
    }
    throw new Error('Sambungan progres terputus.');
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function streamSimulationLog(agentId: number, turnId: string, signal: AbortSignal, onProgress: (log: SimulationLog) => void) {
  const token = localStorage.getItem('token');
  const response = await fetch(`/api/agents/${agentId}/test-chat/logs/${turnId}/events`, {
    headers: { Accept: 'text/event-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    cache: 'no-store', signal,
  });
  await readSimulationStream(response, data => {
    if (data.agent_id !== agentId || data.turn_id !== turnId) throw new Error('Progres tidak sesuai pengujian.');
    onProgress(data);
  });
}
