// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

export const MAX_AUDIO_BYTES = 16 * 1024 * 1024;
export const AUDIO_FILE_ACCEPT = '.mp3,.m4a,.ogg,.opus,.aac,.amr,audio/mpeg,audio/mp4,audio/ogg,audio/aac,audio/amr';
const AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'ogg', 'opus', 'aac', 'amr']);

export function isAudioAttachment(file: File | null): boolean {
  if (!file) return false;
  return AUDIO_EXTENSIONS.has(file.name.split('.').pop()?.toLowerCase() || '') || file.type.startsWith('audio/');
}

export function attachmentError(file: File): string {
  if (!file.size) return 'File kosong tidak dapat dikirim.';
  if (isAudioAttachment(file) && !AUDIO_EXTENSIONS.has(file.name.split('.').pop()?.toLowerCase() || '')
    && !['audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/aac', 'audio/amr'].includes(file.type)) {
    return 'Format audio belum didukung. Gunakan MP3, M4A, OGG/Opus, AAC, atau AMR.';
  }
  if (isAudioAttachment(file) && file.size > MAX_AUDIO_BYTES) return 'Ukuran audio maksimal 16 MB.';
  if (file.size > 64 * 1024 * 1024) return 'Ukuran lampiran maksimal 64 MB.';
  return '';
}
