// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

export type GroupShortcut = 'add' | 'invite' | 'topic' | 'photo';
export type GroupIntro = {
  group: string; name: string; topic?: string; count: number; contacts?: number;
  created_at?: string; creator?: string; added_by?: string; admin: boolean;
  left?: boolean; send_blocked?: string; can_edit_info?: boolean; can_add_members?: boolean;
};

export function groupCreationLabel(info: GroupIntro, today = new Date()) {
  const date = info.created_at ? new Date(info.created_at) : undefined;
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const when = !date || !Number.isFinite(date.getTime()) ? '' :
    date.toDateString() === today.toDateString() ? 'hari ini' :
    date.toDateString() === yesterday.toDateString() ? 'kemarin' :
    date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  if (!when && !info.creator) return '';
  return ['Dibuat', when, info.creator && 'oleh ' + info.creator].filter(Boolean).join(' ');
}

export type Person = {
  id: string; name?: string; number?: string; self?: boolean; owner?: boolean; admin?: boolean; requested?: string;
};
export type GroupDetails = {
  group: string; name: string; topic: string; locked: boolean; announce: boolean; approval: boolean;
  members: Person[]; requests: Person[]; requests_unavailable?: boolean;
};

export function memberCSV(members: Person[]) {
  const cell = (value: string) => {
    const text = value.replace(/[\r\n\t]/g, ' ').trim();
    const safe = /^[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  const rows = [['Nama', 'Nomor WhatsApp', 'Peran'], ...members.map(p => [
    p.name || '', p.number ? '+' + p.number : '', p.owner ? 'Pemilik' : p.admin ? 'Admin' : 'Anggota',
  ])];
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n');
}

export function exportMembers(members: Person[]) {
  const url = URL.createObjectURL(new Blob([memberCSV(members)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'anggota-grup.csv';
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

export async function groupPhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw new Error('Foto tidak valid');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 640;
    const side = Math.min(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context || side === 0) throw new Error('Foto tidak terbaca');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 640, 640);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 640, 640);
    return canvas.toDataURL('image/jpeg', 0.88).split(',')[1];
  } finally {
    bitmap.close();
  }
}
