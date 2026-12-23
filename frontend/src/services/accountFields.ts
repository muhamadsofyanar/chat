// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

export function newPasswordIssue(value: string) {
  if (value.length < 8) return 'Gunakan minimal 8 karakter.';
  if (new TextEncoder().encode(value).length > 72) return 'Password terlalu panjang. Pendekkan lalu coba lagi.';
  return '';
}

export function usernameIssue(value: string) {
  if (!value.trim()) return 'Isi username CS.';
  return /^[A-Za-z0-9._-]{3,64}$/.test(value.trim()) ? '' : 'Gunakan 3–64 karakter berupa huruf, angka, titik, garis bawah, atau strip.';
}
