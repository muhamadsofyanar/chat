// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { ChatMsg } from '../../types';

const labels: Record<string, string> = {
  image: 'gambar', video: 'video', audio: 'audio', sticker: 'stiker', document: 'dokumen',
};
const defaults: Record<string, string> = { video: 'mp4', audio: 'ogg', image: 'jpg', sticker: 'webp' };
const extensions: Record<string, string> = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'image/heic': 'heic', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/wav': 'wav', 'audio/webm': 'webm', 'audio/aac': 'aac',
};

export function canDownload(message: ChatMsg) {
  return !message.revoked && Object.hasOwn(labels, message.media_type) &&
    (!!message.media_downloadable || (message.media_type === 'document' && !!message.media_recoverable));
}

// WhatsApp's private participant ID (LID) is not a profile phone number.
export function participantPhoneFor(message: Pick<ChatMsg, 'participant_phone' | 'participant_jid'>) {
  return message.participant_phone || /^(\d+)(?::\d+)?@s\.whatsapp\.net$/.exec(message.participant_jid || '')?.[1];
}

export function profilePictureURL(agentId: number, sender: string, token: string, version?: number) {
  if (!agentId || !sender || !token) return undefined;
  return `/api/agents/${agentId}/profile-picture?sender=${encodeURIComponent(sender)}&token=${encodeURIComponent(token)}` + (version ? '&v=' + version : '');
}

export function mediaURL(agentId: number, id: number, token: string) {
  return '/api/agents/' + agentId + '/media/' + id + '?token=' + encodeURIComponent(token);
}

export function mediaLabel(message: ChatMsg) {
  return labels[message.media_type] || 'media';
}

// Keep the archive flat even for filenames supplied by other devices. Windows
// and macOS may treat case-only differences as the same file on extraction.
export function fileName(message: ChatMsg, mime: string, used = new Set<string>()) {
  const type = (mime || '').split(';')[0].toLowerCase();
  const expected = message.media_type === 'sticker' ? 'image' : message.media_type;
  const fallback = 'WhatsApp-' + mediaLabel(message) + '-' + message.id;
  const original = (message.file_name || '').split(/[\\/]/).pop()!.normalize()
    .replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu, '_').replace(/^[. ]+|[. ]+$/g, '');
  const suffix = original.match(/\.[a-z0-9]{1,12}$/i)?.[0] || '';
  const base = (suffix ? original.slice(0, -suffix.length) : original) || fallback;
  // Leave byte space for an extension and a duplicate number without
  // splitting multi-byte characters or truncating normal long filenames.
  const { read } = new TextEncoder().encodeInto(base, new Uint8Array(220));
  const stem = base.slice(0, read).trimEnd().replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, '_$1');
  const namedType = suffix.slice(1).toLowerCase().replace(/^jpeg$/, 'jpg');
  const matchingName = Object.entries(extensions).some(([key, value]) => key.startsWith(expected + '/') && value === namedType);
  const ext = (type.startsWith(expected + '/') && extensions[type]) || extensions[message.mimetype?.split(';')[0]]
    || (matchingName && namedType) || extensions[type] || defaults[message.media_type];
  const extension = ext && (!suffix || (expected !== 'document' && namedType !== ext)) ? '.' + ext : suffix;
  let name = stem + extension;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = stem + ' (' + n + ')' + extension;
  used.add(name.toLowerCase());
  return name;
}

class SessionError extends Error {}

export async function fetchMedia(url: string, signal: AbortSignal) {
  const response = await fetch(url + '&download=1', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
    cache: 'no-store', redirect: 'error',
  });
  if (response.status === 401 || response.status === 403) throw new SessionError('Buka ulang chat untuk memperbarui akses media.');
  if (!response.ok) {
    const data = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(data?.error || 'Media belum bisa diunduh. Silakan coba lagi.');
  }
  const blob = await response.blob();
  if (!blob.size) throw new Error('Berkas kosong. Silakan coba lagi.');
  return blob;
}

export function saveMedia(source: Blob | string, name: string) {
  const href = typeof source === 'string' ? source : URL.createObjectURL(source);
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  if (typeof source !== 'string') window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

export async function prepareDownload(messages: ChatMsg[], agentId: number, token: string, signal: AbortSignal,
  progress: (completed: number) => void) {
  const files = [...new Map(messages.filter(canDownload).map(m => [m.id, m])).values()];
  if (!files.length || !token || !agentId || files.some(m => m.sender !== files[0].sender)) {
    throw new Error('Pilih media yang tersedia di chat ini.');
  }
  const fetchFile = (message: ChatMsg) => fetchMedia(mediaURL(agentId, message.id, token), signal);
  signal.throwIfAborted();
  if (files.length === 1) {
    const blob = await fetchFile(files[0]);
    return { blob, name: fileName(files[0], blob.type), failed: [] as number[] };
  }

  // Photos and videos are already compressed. Read one complete response at a
  // time, so a failed request never leaves a partial file in the ZIP.
  const { Zip, ZipPassThrough } = await import('fflate');
  const chunks: Blob[] = [];
  const used = new Set<string>();
  const failed: number[] = [];
  const tooLarge = 'ZIP terlalu besar. Pilih lebih sedikit berkas.';
  if (files.length >= 65535) throw new Error(tooLarge);
  let size = 0;
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    size += chunk.byteLength;
    if (size >= 0xffffffff) throw new Error(tooLarge);
    if (chunk.byteLength) chunks.push(new Blob([Uint8Array.from(chunk)]));
  });
  for (const [index, file] of files.entries()) {
    signal.throwIfAborted();
    let blob: Blob;
    try {
      blob = await fetchFile(file);
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof SessionError) throw error;
      failed.push(file.id);
      progress(index + 1);
      continue;
    }
    const entry = new ZipPassThrough(fileName(file, blob.type, used));
    zip.add(entry);
    const reader = blob.stream().getReader();
    try {
      while (true) {
        const { value, done } = await reader.read();
        signal.throwIfAborted();
        if (done) break;
        entry.push(value);
      }
      entry.push(new Uint8Array(), true);
    } finally {
      reader.releaseLock();
    }
    progress(index + 1);
  }
  if (failed.length === files.length) throw new Error('Media belum bisa diunduh. Silakan coba lagi.');
  zip.end();
  return { blob: new Blob(chunks, { type: 'application/zip' }),
    name: 'ChatLoop-media-' + new Date().toISOString().slice(0, 10) + '.zip', failed };
}
