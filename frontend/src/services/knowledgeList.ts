// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { KnowledgeItem } from '../types';

export const sources = {
  manual: 'Teks & gambar', text: 'Teks dengan AI', web: 'Website', pdf: 'PDF',
  wizard: 'Profil bisnis', correction: 'Koreksi simulasi', import: 'Impor', other: 'Lainnya',
};

export type KnowledgeSource = keyof typeof sources;
export type ReviewFilter = 'published' | 'draft' | 'archived';
export type KnowledgeSort = 'default' | 'updated' | 'title';

// A repeated import can return the existing published item. Show the tab
// containing these results and prefer drafts for a mixed batch.
export function importReview(items?: KnowledgeItem[]): { filter: ReviewFilter; notice: string } {
  if (!items?.length) return { filter: 'draft', notice: 'Bahan jawaban siap ditinjau.' };
  const states = new Map(items.map(item => [item.id, knowledgeStatus(item)]));
  const values = [...states.values()];
  const drafts = values.filter(value => value === 'draft').length;
  if (drafts) return { filter: 'draft', notice: drafts + ' draf siap ditinjau.' };
  if (values.includes('published')) return { filter: 'published', notice: 'Bahan ini sudah ada di tab Aktif.' };
  return { filter: 'archived', notice: 'Bahan ini sudah ada di Arsip.' };
}

export function knowledgeStatus(item: KnowledgeItem): ReviewFilter {
  if (item.review_status === 'draft') return 'draft';
  return item.active === false || item.review_status === 'archived' ? 'archived' : 'published';
}

export function knowledgeSource(item: KnowledgeItem): KnowledgeSource {
  if (!item.source) return 'manual';
  return Object.hasOwn(sources, item.source) ? item.source as KnowledgeSource : 'other';
}

const byTitle = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });
const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
const timestamp = (item: KnowledgeItem) => Date.parse(item.updated_at || '') || 0;

export function knowledgeDate(item: KnowledgeItem) {
  const value = timestamp(item);
  return value > 0 ? dateFormat.format(value) : '—';
}

export function filterKnowledge(items: KnowledgeItem[], status: ReviewFilter, source: KnowledgeSource | '', query: string, sort: KnowledgeSort) {
  const term = query.trim().toLocaleLowerCase('id-ID');
  const result = items.filter(item => {
    if (knowledgeStatus(item) !== status || (source && knowledgeSource(item) !== source)) return false;
    if (!term) return true;
    return [item.question, item.answer, item.tags, item.scope, item.source_name, item.source_url, sources[knowledgeSource(item)]]
      .some(value => value?.toLocaleLowerCase('id-ID').includes(term));
  });
  if (sort === 'updated') result.sort((a, b) => timestamp(b) - timestamp(a) || b.id - a.id);
  if (sort === 'title') result.sort((a, b) => byTitle.compare(a.question, b.question));
  return result;
}

export function knowledgeAvailable(item: KnowledgeItem, now = Date.now()) {
  return knowledgeStatus(item) === 'published'
    && (!item.effective_from || Date.parse(item.effective_from) <= now)
    && (!item.effective_until || Date.parse(item.effective_until) > now);
}
