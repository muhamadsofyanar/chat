// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { swalConfirm, swalToast } from '../../services/swal';

export async function copyValue(value: string, message = 'Kode disalin.') {
  try {
    await navigator.clipboard.writeText(value);
    swalToast(message);
  } catch {
    swalToast('Pilih teks untuk menyalin secara manual.', 'info');
  }
}

export function confirmAction(title: string, message: string, action: string) {
  return swalConfirm(title, message, action, 'workspace');
}
