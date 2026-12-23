// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

export const blastDialogPaper = (mobile: boolean) => mobile
  ? { border: 0, borderRadius: 0, overflow: 'hidden' }
  : { border: 0, borderRadius: '28px', m: 2, width: 'calc(100% - 32px)', maxHeight: 'calc(100% - 32px)', overflow: 'hidden' };

export const STATUS_LABEL: Record<string, string> = {
  done: 'Selesai', running: 'Berjalan', pending: 'Antre', failed: 'Gagal', interrupted: 'Terhenti',
  expired: 'Kedaluwarsa', resuming: 'Mencoba lanjut', wa_restricted: 'Dijeda WhatsApp', cancel_requested: 'Membatalkan', cancelled: 'Dibatalkan',
};
