// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { AdLeadCounts, WhatsAppAd } from '../types';

const platforms: Record<WhatsAppAd['source_app'], string> = {
  facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp', unknown: '',
};

export function adPlatform(ad: WhatsAppAd) {
  const platform = platforms[ad.source_app];
  return platform ? 'Iklan ' + platform : 'Iklan · Platform tidak diketahui';
}

export function adKey(ad: WhatsAppAd) {
  return ad.source_app + ':' + (ad.source_id || '');
}

export function adFilterLabel(key: string) {
  if (key === 'all') return 'Semua kontak dari iklan';
  const [app, id] = key.split(':');
  return adPlatform({ source_app: app as WhatsAppAd['source_app'] }) + ' · ' + (id ? 'ID ' + id : 'Tanpa ID');
}

export function adConversionRate({ leads, customers }: AdLeadCounts) {
  return leads > 0 ? (customers / leads).toLocaleString('id-ID', { style: 'percent', maximumFractionDigits: 1 }) : 'Belum ada';
}

export function adReceivedAt(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('id-ID', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
  }) : '';
}
