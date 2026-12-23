// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { Flow, FlowNode, FlowOption } from '../../types';

export interface FlowDraft {
  enabled: boolean;
  trigger: string;
  matchType: string;
  displayMode: Flow['display_mode'];
  delayMin: number;
  delayMax: number;
  root: string;
  nodes: Record<string, FlowNode>;
}
export interface FlowIssue { message: string; nodeId?: string; optionIndex?: number; field?: string }
export const FLOW_ACTIONS = [
  { value: 'reply', label: 'Kirim balasan' },
  { value: 'reply_menu', label: 'Balasan + menu' },
  { value: 'goto', label: 'Buka submenu' },
  { value: 'handoff', label: 'Teruskan ke CS' },
] as const;
export const FLOW_DELAYS = [{ value: '0-0', label: 'Langsung' }, { value: '1-2', label: '1–2 detik' }, { value: '2-4', label: '2–4 detik' }, { value: '4-7', label: '4–7 detik' }, { value: '8-12', label: '8–12 detik' }];
const reserved = new Set(['0', 'kembali', 'back', 'keluar', 'batal', 'exit']);
const normalize = (s: string) => s.trim().toLowerCase();
const length = (s: string) => Array.from(s).length;
const graphemes = new Intl.Segmenter('id', { granularity: 'grapheme' });
const emojiCharacter = /\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3/u;
export const cloneDraft = (draft: FlowDraft): FlowDraft => JSON.parse(JSON.stringify(draft));
export const draftKey = (draft: FlowDraft) => JSON.stringify({ ...draft, trigger: draft.trigger.trim() });

export function flowOptionLabelParts(label = '') {
  const text = label.trimStart();
  const first = graphemes.segment(text)[Symbol.iterator]().next().value?.segment || '';
  const emoji = emojiCharacter.test(first) ? first : '';
  return { emoji, name: emoji ? text.slice(emoji.length).trimStart() : text };
}

export function flowOptionLabel(emoji: string, name: string) {
  return emoji ? `${emoji}${name ? ` ${name.trimStart()}` : ''}` : name;
}

// Existing button-only menus use the same transport. Keep their labels and
// actions while allowing automatic text fallback as choices grow.
const displayMode = (mode: Flow['display_mode'] | undefined): FlowDraft['displayMode'] => mode === 'text' ? 'text' : 'auto';

export function flowUsesButtons(mode: FlowDraft['displayMode'], node: FlowNode) {
  return mode !== 'text' && node.options.length > 0 && node.options.length <= 3
    && node.options.every(option => option.label?.trim() && length(option.label.trim()) <= 24);
}

export function flowDisplayHint(mode: FlowDraft['displayMode'], node: FlowNode) {
  if (mode === 'text') return 'Pelanggan membalas kode atau nama pilihan.';
  if (node.options.length > 3) return 'Menu dengan lebih dari 3 pilihan tampil sebagai teks bernomor.';
  if (node.options.some(option => length(option.label?.trim() || '') > 24)) return 'Nama melebihi 24 karakter. Menu tampil sebagai teks bernomor.';
  return 'Pelanggan mengetuk tombol. Maksimal 3 pilihan, masing-masing 24 karakter.';
}

function checkedNodes(value: unknown): Record<string, FlowNode> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Struktur menu tidak dapat dibaca. Data tersimpan tidak diganti.');
  const nodes = value as Record<string, FlowNode>;
  for (const node of Object.values(nodes)) {
    if (node && node.options == null) node.options = [];
    if (!node || typeof node.message !== 'string' || !Array.isArray(node.options)) throw new Error('Isi menu tersimpan tidak lengkap. Data tersimpan tidak diganti.');
    for (const option of node.options) {
      if (!option || typeof option.key !== 'string' || !FLOW_ACTIONS.some(a => a.value === option.action)
        || (option.label !== undefined && typeof option.label !== 'string') || (option.reply !== undefined && typeof option.reply !== 'string')
        || (option.target !== undefined && typeof option.target !== 'string')
        || (option.image !== undefined && typeof option.image !== 'string')) throw new Error('Ada pilihan yang tidak dapat dibaca. Data tersimpan tidak diganti.');
    }
  }
  return nodes;
}

export function draftFromFlow(flow: Flow): FlowDraft {
  let root = 'start', nodes: Record<string, FlowNode> = { start: { message: 'Halo, ada yang bisa kami bantu?', options: [] } };
  if (flow.structure?.trim()) {
    let value;
    try { value = JSON.parse(flow.structure); } catch { throw new Error('Struktur alur tidak dapat dibaca. Data tersimpan tidak diganti.'); }
    nodes = checkedNodes(value?.nodes);
    if (typeof value?.root !== 'string' || !nodes[value.root]) throw new Error('Menu utama tidak ditemukan. Data tersimpan tidak diganti.');
    root = value.root;
  }
  return { enabled: !!flow.enabled, trigger: flow.trigger || 'menu', matchType: flow.match_type || 'exact', displayMode: displayMode(flow.display_mode), delayMin: flow.delay_min ?? 2, delayMax: flow.delay_max ?? 4, root, nodes };
}

export function restoreDraft(raw: string | null, saved: FlowDraft): FlowDraft {
  if (!raw) return cloneDraft(saved);
  const value = JSON.parse(raw);
  const nodes = checkedNodes(value?.nodes);
  const root = value.root ?? saved.root; // Support local drafts saved by the previous editor.
  if (typeof root !== 'string' || !nodes[root]) throw new Error('Draf lama tidak memiliki menu utama.');
  return { enabled: !!value.enabled, trigger: typeof value.trigger === 'string' ? value.trigger : saved.trigger,
    matchType: typeof value.matchType === 'string' ? value.matchType : saved.matchType,
    displayMode: ['auto', 'text', 'buttons'].includes(value.displayMode) ? displayMode(value.displayMode) : saved.displayMode,
    delayMin: Number.isFinite(value.delayMin) ? value.delayMin : saved.delayMin,
    delayMax: Number.isFinite(value.delayMax) ? value.delayMax : saved.delayMax, root, nodes };
}

export function flowPayload(draft: FlowDraft): Flow {
  return { enabled: draft.enabled, trigger: draft.trigger.trim(), match_type: draft.matchType, display_mode: draft.displayMode,
    delay_min: draft.delayMin, delay_max: draft.delayMax, structure: JSON.stringify({ root: draft.root, nodes: draft.nodes }) };
}

function reachable(nodes: Record<string, FlowNode>, seeds: string[]) {
  const seen = new Set<string>(), queue = [...seeds];
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id) || !nodes[id]) continue;
    seen.add(id);
    for (const option of nodes[id].options) if (option.action === 'goto' && option.target) queue.push(option.target);
  }
  return seen;
}

// Remove only descendants belonging to this detached branch. Shared targets or
// unrelated legacy menus remain available for review instead of being erased.
export function pruneFlowBranch(before: FlowDraft, next: FlowDraft, target?: string): FlowDraft {
  if (!target || target === before.root) return next;
  const branch = reachable(before.nodes, [target]);
  const retained = reachable(next.nodes, [next.root, ...Object.keys(next.nodes).filter(id => !branch.has(id))]);
  const nodes = { ...next.nodes };
  for (const id of branch) if (!retained.has(id)) delete nodes[id];
  return { ...next, nodes };
}

export function removeFlowOption(draft: FlowDraft, id: string, index: number): FlowDraft {
  const option = draft.nodes[id].options[index];
  const node = { ...draft.nodes[id], options: draft.nodes[id].options.filter((_, i) => i !== index) };
  return pruneFlowBranch(draft, { ...draft, nodes: { ...draft.nodes, [id]: node } }, option.action === 'goto' ? option.target : undefined);
}

export function nextFlowKey(options: FlowOption[]) {
  const used = new Set(options.map(option => normalize(option.key)));
  let key = 1;
  while (used.has(String(key))) key++;
  return String(key);
}

export function flowMenuEntries(draft: FlowDraft) {
  const result: { id: string; title: string; depth: number; connected: boolean }[] = [];
  const visited = new Set<string>();
  const visit = (id: string, title: string, depth: number, connected: boolean) => {
    if (!draft.nodes[id] || visited.has(id)) return;
    visited.add(id); result.push({ id, title, depth, connected });
    for (const option of draft.nodes[id].options) if (option.action === 'goto' && option.target) visit(option.target, option.label?.trim() || 'Submenu tanpa nama', depth + 1, connected);
  };
  visit(draft.root, 'Menu utama', 0, true);
  for (const id of Object.keys(draft.nodes)) if (!visited.has(id)) visit(id, draft.nodes[id].message.split('\n')[0].slice(0, 50) || 'Menu tanpa nama', 0, false);
  return result;
}

export function flowIssues(draft: FlowDraft): FlowIssue[] {
  const issues: FlowIssue[] = [];
  if (!draft.trigger.trim() || length(draft.trigger) > 64 || reserved.has(normalize(draft.trigger))) issues.push({ field: 'trigger', message: 'Isi pemicu maksimal 64 karakter. Jangan gunakan perintah kembali atau keluar.' });
  if (![draft.delayMin, draft.delayMax].every(n => Number.isInteger(n) && n >= 0 && n <= 30) || draft.delayMin > draft.delayMax) issues.push({ field: 'delay', message: 'Pilih jeda antara 0 dan 30 detik.' });
  if (Object.keys(draft.nodes).length > 30) issues.push({ message: 'Maksimal 30 menu dalam satu alur.' });
  const parents = new Map<string, number>();
  for (const [nodeId, node] of Object.entries(draft.nodes)) {
    const add = (message: string, field: string, optionIndex?: number) => issues.push({ message, field, nodeId, optionIndex });
    if (!node.message.trim() || length(node.message) > 4000) add('Isi pesan pembuka, maksimal 4.000 karakter.', 'message');
    if (nodeId === draft.root && !node.options.length) add('Tambahkan minimal satu pilihan pada menu utama.', 'options');
    if (node.options.length > 20) add('Maksimal 20 pilihan dalam satu menu.', 'options');
    if (draft.displayMode === 'buttons' && node.options.length > 3) add('Mode tombol maksimal 3 pilihan. Gunakan mode otomatis untuk pilihan lebih banyak.', 'options');
    const keys = new Set<string>(), labels = new Set<string>();
    node.options.forEach((option, index) => {
      const key = normalize(option.key), label = normalize(option.label || '');
      if (!key) add('Isi kode pilihan.', 'key', index);
      else if (reserved.has(key)) add('Kode ini dipakai untuk navigasi. Gunakan kode lain.', 'key', index);
      else if (keys.has(key)) add('Kode sudah dipakai pilihan lain.', 'key', index);
      else if (length(option.key) > 32) add('Kode maksimal 32 karakter.', 'key', index);
      if (!flowOptionLabelParts(option.label).name.trim() || labels.has(label) || length(option.label || '') > (draft.displayMode === 'buttons' ? 24 : 120)) add(`Isi nama pilihan yang berbeda, maksimal ${draft.displayMode === 'buttons' ? 24 : 120} karakter termasuk emoji.`, 'label', index);
      keys.add(key); labels.add(label);
      if (option.action === 'goto') {
        if (!option.target || !draft.nodes[option.target] || option.target === nodeId || option.target === draft.root) add('Pilih submenu yang valid. Perintah kembali sudah tersedia otomatis.', 'target', index);
        if (option.target) {
          const count = (parents.get(option.target) || 0) + 1; parents.set(option.target, count);
          if (count > 1) add('Submenu ini sudah digunakan pilihan lain. Buat submenu terpisah.', 'target', index);
        }
      } else if ((!option.reply?.trim() && (!option.image || option.action === 'handoff')) || length(option.reply || '') > 4000) add(option.action === 'handoff' ? 'Isi pesan untuk pelanggan sebelum diteruskan ke CS. Maksimal 4.000 karakter.' : 'Isi balasan atau tambahkan gambar. Teks maksimal 4.000 karakter.', 'reply', index);
      if (option.image && (!/^[a-f0-9]{64}\.(jpg|png|webp)$/.test(option.image) || option.action === 'goto')) add('Unggah ulang gambar balasan.', 'image', index);
    });
  }
  for (const entry of flowMenuEntries(draft)) if (!entry.connected) issues.push({ nodeId: entry.id, message: 'Menu ini tidak terhubung. Hapus jika tidak digunakan.' });
  return issues;
}
