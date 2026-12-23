// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// Tipe data (internal company — tanpa langganan/paket).

export interface Tenant {
  id: number;
  name: string;
  created_at: string;
}

export interface Usage {
  tenant: Tenant;
  period: string;
  numbers_used: number;
  max_numbers: number;
  ai_replies_used: number;
  ai_replies_max: number;
  broadcast_used: number;
  broadcast_max: number;
}

export interface TenantRow extends Tenant {
  numbers_used: number;
  owner_name?: string;
  owner_email?: string;
  owner_phone?: string;
}

export interface AdminStats {
  total_tenants: number;
  total_agents: number;
  total_chats: number;
}

export interface AIPreset {
  key: string;
  label: string;
  model: string;
  available: boolean; // API key sudah diisi di .env
}

export interface AIModelConfig {
  active: string;
  presets: AIPreset[];
}

export interface MetaTrackingEventStatus {
  id: number;
  event_id: string;
  event_name: string;
  status: 'pending' | 'sending' | 'sent' | 'failed';
  attempts: number;
  last_error?: string;
  sent_at?: string;
  created_at: string;
}

export interface MetaTrackingAdminConfig {
  enabled: boolean;
  pixel_id: string;
  graph_version: string;
  test_event_code: string;
  token_configured: boolean;
  stats: {
    pending: number;
    sent: number;
    failed: number;
    last_event?: MetaTrackingEventStatus;
  };
}

export type InboxPollVoter = { number?: string; name?: string; mine?: boolean; at: number; options: number[] };
export type InboxPoll = { question: string; options: string[]; multiple: boolean; counts?: number[]; voters?: InboxPollVoter[] };
export type InboxLocation = { name: string; latitude: number; longitude: number };
export type InboxExtra = { poll: InboxPoll } | { location: InboxLocation };

export interface ChatMsg {
  audio_played_at?: string;
  audio_seconds?: number;
  audio_waveform?: string;
  voice_note?: boolean;
  link_preview_disabled?: boolean;
  edited_at?: string;
  forwarded?: boolean;
  poll_json?: string;
  ad_referral?: WhatsAppAd;
  call?: { kind: 'voice' | 'video'; status: string; incoming: boolean; duration_seconds?: number };
  participant_jid?: string;
  participant_phone?: string;
  mention_names?: Record<string, string>;
  participant_name?: string;
  id: number;
  sender: string;
  message: string;
  reply: string;
  from_human: boolean;
  starred?: boolean;
  media_type: string; // "", image, document, audio, video, sticker, view_once
  file_name: string;
  media_size?: number;
  mimetype: string;
  media_available?: boolean;
  media_downloadable?: boolean;
  media_recoverable?: boolean;
  media_fetch_status?: 'pending' | 'available' | 'failed' | string;
  image_analysis?: string;
  image_analysis_status?: 'completed' | 'failed' | string;
  image_analysis_model?: string;
  image_analysis_confidence?: number;
  image_analysis_answer?: string;
  image_analysis_product_id?: number;
  image_analysis_needs_human?: boolean;
  media_read_status?: 'completed' | 'failed' | string;
  media_read_summary?: string;
  media_read_note?: string;
  media_read_model?: string;
  wa_msg_id?: string;
  reactions?: { emoji: string; reactor_name?: string; mine?: boolean }[];
  delivery_status?: 'sent' | 'delivered' | 'read' | 'read_inferred' | 'played' | 'uncertain' | 'pending_retry' | 'failed_send' | string;
  reply_to?: string;
  reply_text?: string;
  revoked?: boolean;
  created_at: string;
}

export interface InboxSendResult {
  ok: boolean;
  recorded?: boolean;
  wa_msg_id?: string;
  warning?: string;
  message?: ChatMsg;
  manual_pause_until?: string | null;
}

export interface InboxRealtimeEvent {
  created_at?: string;
  actor?: string;
  remaining_ms?: number;
  typing?: InboxRealtimeEvent[];
  member?: string;
  recording?: boolean;
  agent_id?: number;
  id?: number;
  sender?: string;
  number?: string;
  chat?: string;
  kind?: string;
  message_id?: string;
  active?: boolean;
  revision?: number;
}

export interface Contact {
  inbox_name?: string;
  sender: string;
  profileToken?: string;
  photoVersion?: number;
  pinned?: boolean;
  archived?: boolean;
  pinned_at?: string | null;
  is_group?: boolean;
  read_only?: boolean;
  last_at: string;
  last_msg?: string;
  preview_truncated?: boolean;
  /** true bila pesan terakhir dari kita (AI/CS) — pratinjau menampilkan centang status. */
  last_from_me?: boolean;
  last_delivery_status?: string;
  /** true bila last_msg_at WA lebih baru dari pesan lokal (preview bisa basi). */
  preview_stale?: boolean;
  last_reaction?: boolean;
  needs_human: boolean;
  manual_pause_until?: string | null;
  name?: string;
  /** Nama WhatsApp tersimpan, terpisah dari nama kontak yang diisi admin. */
  profile_name?: string;
  unread_count?: number;
  unread_known?: boolean;
  read_sync_pending?: boolean;
  labels?: Array<{
    label_id: string;
    name: string;
    color: number;
  }>;
}

export interface HistorySyncStatus {
  diagnostics?: {
    received_at: string;
    matched_request: boolean;
    messages: number;
    pin_events?: number;
    pin_updates?: number;
    pin_rejected?: number;
    pin_stubs?: number;
  };
  state: 'idle' | 'syncing' | 'completed' | 'failed';
  mode?: string;
  sender?: string;
  progress: number;
  imported: number;
  skipped: number;
  error?: string;
  /** true bila setelah sync, last_msg_at WA masih lebih baru dari pesan lokal */
  still_stale?: boolean;
  /** teks jujur dari server (utamakan ini di UI) */
  message?: string;
  started_at?: string;
  finished_at?: string;
}

/** Ringkasan operasional percakapan untuk CS di inbox (bukan dikirim ke pelanggan). */
export interface ConversationBrief {
  work_status?: 'open' | 'resolved' | '';
  fact_evidence?: { text: string; role: 'customer' | 'cs'; message_id: number; created_at?: string }[];
  limitations?: string[];
  version?: number;
  contact_hint: string;
  intent: string;
  current_state?: string;
  waiting_for?: 'cs' | 'customer' | 'none' | string;
  products: string[];
  key_facts: string[];
  open_items: string[];
  risk_flags: string[];
  stage: string;
  summary: string;
  source: string;
  enhancement?: 'local' | 'ai' | string;
  enhancement_note?: string;
  message_count: number;
  last_chat_id: number;
  updated_at: string;
  needs_human: boolean;
  stale: boolean;
  confidence: number;
}

export interface Analytics {
  total_incoming: number;
  ai_replies: number;
  human_replies: number;
  contacts: number;
  open_handoffs: number;
  ai_handled_pct: number;
  trend: { day: string; count: number }[];
}

export interface AIMetrics {
  total_incoming: number;
  ai_replies: number;
  escalated: number;
  escalation_rate: number;
  tool_shipping_success: number;
  tool_shipping_error: number;
  closing_detected: number;
  closing_exported: number;
  ai_errors: number;
  knowledge_hits?: number;
  knowledge_hit_rate?: number;
  avg_answer_overlap?: number;
  avg_top_similarity?: number;
  grounding_retried?: number;
  grounding_fallback?: number;
  response_retried?: number;
  avg_response_chars?: number;
  product_hits?: number;
  trend: { date: string; total: number; escalated: number }[];
}

export interface NumberCheck {
  input: string;
  number: string;
  registered: boolean;
  warm?: boolean; // pernah chat dengan agent ini
}

export interface CheckResult {
  data: NumberCheck[];
  summary: { sent_today: number; daily_cap: number };
}

export type BroadcastConsentCategory = 'marketing' | 'order_update' | 'reminder' | 'service_info';

export interface BroadcastSafetyForm {
  consent_category: BroadcastConsentCategory;
  consent_confirmed: boolean;
  consent_source: '' | 'form' | 'checkout' | 'customer_request' | 'event' | 'other';
  consent_granted_at: string;
  consent_note: string;
  risk_acknowledged: boolean;
  override_phrase: string;
  override_reason: string;
}

export interface BroadcastGuardFinding {
  code: string;
  severity: 'info' | 'warning' | 'danger' | 'blocked';
  message: string;
  recommendation?: string;
}

export interface BroadcastAssessment {
  level: 'low' | 'medium' | 'high' | 'blocked';
  title: string;
  can_proceed: boolean;
  can_override: boolean;
  requires_acknowledgement: boolean;
  requires_override: boolean;
  total_recipients: number;
  eligible_recipients: number;
  sendable_today: number;
  existing_consent: number;
  consent_to_record: number;
  missing_consent: number;
  opted_out: number;
  engaged_recipients: number;
  no_interaction: number;
  sent_today: number;
  daily_limit: number;
  findings: BroadcastGuardFinding[];
  override_phrase?: string;
}

export interface BroadcastConsentSummary {
  active_consent: number;
  marketing_consent: number;
  interacted: number;
  opted_out: number;
}

export interface BroadcastPreflightBody extends BroadcastSafetyForm {
  message: string;
  recipients: { number: string; name: string }[];
  run_at?: string;
}

export interface Broadcast {
  target_type?: 'number' | 'group';
  id: number;
  message: string;
  status: string; // pending, running, resuming, wa_restricted, done, failed, interrupted
  pause_reason?: string;
  pause_code?: number;
  paused_at?: string;
  agent_ids?: string;
  quarantine_json?: string;
  total: number;
  sent: number;
  failed: number;
  uncertain?: number;
  skipped: number;
  media_type: string;
  file_name: string;
  consent_category?: BroadcastConsentCategory;
  consent_source?: string;
  risk_level?: BroadcastAssessment['level'];
  risk_acknowledged?: boolean;
  override_reason?: string;
  created_at: string;
}

export interface BroadcastRecipient {
  id: number;
  number: string;
  name: string;
  variables?: Record<string, string>;
  agent_id?: number;
  status: string; // pending, sending, uncertain, sent, failed, skipped
  message_id?: string;
  delivery_status?: string;
  attempted_at?: string;
  error: string;
  sent_at: string | null;
}

/** Status karantina satu nomor CS dalam rotasi Blast. */
export interface BroadcastQuarantineEntry {
  agent_id: number;
  name: string;
  number: string;
  role: 'primary' | 'backup' | string;
  reason: 'hard' | 'soft' | 'disconnect' | string;
  reason_label: string;
  code?: number;
  at?: string;
  until?: string | null;
  active: boolean;
  advice: string;
  pending_count?: number;
  sending_count?: number;
  uncertain_count?: number;
  sent_count?: number;
}

export interface BroadcastRotationAgent {
  id: number;
  name: string;
  number: string;
  role: 'primary' | 'backup' | string;
  connected: boolean;
  pending_count: number;
  sending_count?: number;
  uncertain_count?: number;
  sent_count: number;
  failed_count: number;
  skipped_count: number;
  quarantine?: Omit<BroadcastQuarantineEntry, 'agent_id' | 'name' | 'number' | 'role' | 'pending_count' | 'sending_count' | 'uncertain_count' | 'sent_count'> & {
    reason: string;
    reason_label: string;
    active: boolean;
    advice: string;
  };
}

export interface BroadcastRotationSummary {
  enabled: boolean;
  pool_size: number;
  agents: BroadcastRotationAgent[];
  quarantine: BroadcastQuarantineEntry[];
  quarantine_active: number;
  pause_code?: number;
  pause_reason?: string;
}

export interface BroadcastDetailData {
  broadcast: Broadcast;
  recipients: BroadcastRecipient[];
  rotation?: BroadcastRotationSummary;
}

export interface AutoReply {
  id: number;
  keywords: string;
  match_type: string; // contains, exact, prefix
  reply: string;
  enabled: boolean;
  sort_order: number;
}

export interface Template {
  id: number;
  title: string;
  body: string;
  sort_order: number;
  media_type?: 'image' | 'video' | 'audio' | 'document' | string;
  file_name?: string;
  mimetype?: string;
}

/** Hasil OpenGraph/fallback satu URL untuk preview link otomatis di Inbox. */
export interface LinkPreview {
  kind?: 'location';
  url: string;
  title: string;
  description?: string;
  image?: string;
  site_name?: string;
  favicon?: string;
}

export type LeadStage = 'new' | 'cold' | 'warm' | 'hot' | 'customer' | 'unqualified';
export type CrmSegment = '' | 'due' | 'unplanned' | 'inactive';
export type CrmSort = 'name' | 'recent' | 'oldest' | 'follow_up';

export interface WhatsAppAd {
  source_app: 'facebook' | 'instagram' | 'whatsapp' | 'unknown';
  source_id?: string;
  ad_title?: string;
  thumbnail?: string;
}

export interface AdReferral extends WhatsAppAd {
  received_at: string;
  prior_customer: boolean;
}

export interface AdLeadCounts {
  leads: number;
  hot: number;
  customers: number;
  prior_customers: number;
}

export interface AdLeadReport {
  data: (WhatsAppAd & AdLeadCounts)[];
  summary: AdLeadCounts & { total: number };
  page: number;
  limit: number;
}

export interface SavedContact {
  id: number;
  number: string;
  name: string;
  notes: string;
  tags: string; // dipisah koma
  lead_stage: LeadStage;
  lead_stage_source: 'system' | 'ai' | 'activity' | 'manual' | string;
  lead_stage_reason: string;
  lead_stage_confidence: number;
  lead_stage_locked: boolean;
  lead_stage_updated_at: string | null;
  ad_referral?: AdReferral;
  last_at: string | null;
  next_follow_up?: {
    id: number;
    due_at: string;
    reason: string;
    status: 'pending' | 'sending' | 'uncertain';
  } | null;
}

export interface SavedContactsResp {
  data: SavedContact[];
  ad_source?: string;
  total: number;
  page: number;
  limit: number;
  all_tags: string[];
  stage_counts: Record<LeadStage, number>;
  segment_counts?: Record<Exclude<CrmSegment, ''>, number>;
  server_now?: string;
  media_token: string;
}

export interface FollowUpStep {
  id?: number;
  step_order?: number;
  delay_hours: number;
  message: string;
  ai_generated?: boolean;
  ai_instruction?: string;
}

export interface FollowUp {
  id: number;
  name: string;
  enabled: boolean;
  stop_on_reply: boolean;
  steps: FollowUpStep[];
  counts: { active: number; completed: number; stopped: number; due?: number };
  next_send_at?: string | null;
  last_sent_at?: string | null;
}

export interface Product {
  id: number;
  updated_at?: string;
  agent_id: number;
  name: string;
  product_type?: ProductType;
  price: string;
  description: string;
  details_json?: string;
  knowledge?: string;
  ai_sales_guidance?: string;
  image_path: string;
  image_mime: string;
  image_url?: string;
  buttons_json?: string;
  checkout_steps_json?: string;
  checkout_handoff?: boolean;
  checkout_success_message?: string;
}

export type ProductType = 'physical' | 'digital' | 'service' | 'subscription' | 'event' | 'donation' | 'other';

export interface ProductDetailItem {
  label: string;
  value: string;
}

export type ProductButtonAction = 'checkout' | 'ai' | 'reply' | 'handoff';

export interface ProductButtonConfig {
  key: string;
  label: string;
  icon?: string;
  action: ProductButtonAction;
  response?: string;
}

export type CheckoutStepType = 'text' | 'number' | 'select';

export interface CheckoutStepConfig {
  key: string;
  label: string;
  type: CheckoutStepType;
  required: boolean;
  options?: string[];
}

export interface ProductOrder {
  id: number;
  product_id: number;
  sender: string;
  order_code: string;
  status: string;
  data_json: string;
  summary: string;
  created_at: string;
  product?: Product;
}

export type AIFormStepType = 'text' | 'number' | 'select';

export interface AIFormStepConfig {
  key: string;
  label: string;
  summary_label?: string;
  type: AIFormStepType;
  required: boolean;
  options?: string[];
}

export interface AIForm {
  id: number;
  agent_id: number;
  name: string;
  goal: string;
  intent_hints_json: string;
  steps_json: string;
  enabled: boolean;
  handoff: boolean;
  success_message: string;
  created_at: string;
}

export interface AIFormSubmission {
  id: number;
  form_id: number;
  sender: string;
  code: string;
  status: string;
  data_json: string;
  summary: string;
  created_at: string;
  form?: AIForm;
}

export interface WAGroup {
  jid: string;
  name: string;
  participants: number;
  bot_is_admin: boolean;
  guard_enabled?: boolean;
}

export interface GroupGuardConfig {
  id?: number;
  group_jid: string;
  group_name: string;
  enabled: boolean;
  delete_spam: boolean;
  flag_for_kick: boolean;
  auto_kick: boolean;
  block_links: boolean;
  block_phones: boolean;
  block_words: string;
  flood_count: number;
  flood_window_sec: number;
  allow_numbers: string;
}

export interface GroupModerationLog {
  id: number;
  group_jid: string;
  group_name: string;
  sender: string;
  sender_name: string;
  action: string;
  reason: string;
  excerpt: string;
  status: string;
  created_at: string;
}

export interface LabelInfo {
  label_id: string;
  name: string;
  color: number;
  count: number;
}

export interface ScheduledMessage {
  id: number;
  run_at: string;
  start_by?: string;
  send_until?: string;
  error?: string;
  message: string;
  product_id?: number;
  product_buttons_json?: string;
  target_type?: 'number' | 'group'; // "group" = pesan diposting ke dalam grup
  recipient_count: number;
  media_type: string;
  file_name: string;
  status: string; // scheduled, running, done, failed, cancelled, interrupted
  consent_category?: BroadcastConsentCategory;
  consent_source?: string;
  risk_level?: BroadcastAssessment['level'];
  risk_acknowledged?: boolean;
  override_reason?: string;
  broadcast_id?: number | null;
}

export { normalizePhone } from './services/phone';

export interface User {
  id: number;
  name: string;
  username: string;
  email: string;
  role: string;
  is_super_admin: boolean;
  tenant_id: number | null;
}

export function currentUser(): User | null {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

export interface Agent {
  inbox_owner_number?: string;
  permissions?: { connect: boolean; manage_ai: boolean };
  response_length?: 'short' | 'balanced' | 'detailed';
  agentic_enabled?: boolean;
  id: number;
  name?: string;
  number?: string;
  system_prompt?: string;
  tone?: string;
  ai_enabled?: boolean;
  onboarding_step?: number;
  onboarding_completed?: boolean;
  handoff_triggers?: string;
  handoff_message?: string;
  handoff_answer_first?: boolean;
  handoff_pause_minutes?: number;
  auto_read?: boolean;
  ai_reply_delay_min?: number;
  ai_reply_delay_max?: number;
  greeting_enabled?: boolean;
  greeting_message?: string;
  business_hours_enabled?: boolean;
  business_start?: string;
  business_end?: string;
  away_message?: string;
  spreadsheet_url?: string;
  spreadsheet_sheet_name?: string;
  sheet_sync_enabled?: boolean;
  origin_city_id?: number;
  origin_city_name?: string;
  default_weight_gram?: number;
  enabled_couriers?: string;
}

export interface TeamUser {
  id: number;
  name: string;
  username: string;
  role: string;
  active: boolean;
  agent_ids: number[];
  can_connect?: boolean;
  can_manage_ai?: boolean;
}

export interface CSActivity {
  id: number;
  user_id: number;
  user_name: string;
  agent_id: number;
  agent_name: string;
  sender: string;
  action: 'read' | 'reply' | 'reply_media' | string;
  detail: string;
  created_at: string;
}

export interface CSActivityResp {
  data: CSActivity[];
  total: number;
  page: number;
  limit: number;
}

export interface AgentUnreadItem {
  agent_id: number;
  name: string;
  number: string;
  status: string;
  unread_count: number;
  handoff_count: number;
  last_activity_at?: string | null;
}

export interface AgentUnreadSummary {
  data: AgentUnreadItem[];
  total_unread: number;
}

export interface KnowledgeItem {
  review_status?: 'draft' | 'published' | 'archived';
  scope?: string;
  supersedes_id?: number;
  source_excerpt?: string;
  source_name?: string;
  source_page?: number;
  source_part?: number;
  id: number;
  question: string;
  answer: string;
  tags?: string;
  image_path?: string;
  image_mime?: string;
  image_url?: string;
  source?: string;
  source_url?: string;
  active?: boolean;
  priority?: number;
  verified_at?: string | null;
  effective_from?: string | null;
  effective_until?: string | null;
  updated_at?: string;
}

export interface CrawlJob {
  id: number;
  root_url: string;
  domain: string;
  status: 'pending' | 'crawling' | 'training' | 'stopping' | 'done' | 'failed';
  pages_found: number;
  draft_count?: number;
  error?: string;
  persona_updated?: boolean;
  persona_error?: string;
}

export interface CrawlPage {
  id: number;
  url: string;
  title: string;
  status: 'found' | 'crawled' | 'queued' | 'training' | 'trained' | 'skipped' | 'failed';
  char_count: number;
  can_train?: boolean;
  content_issue?: string;
  content_preview?: string;
  recommended: boolean;
  /** 0–100 skor multi-sinyal kelayakan knowledge CS */
  recommend_score?: number;
  /** skip | weak | good | strong */
  recommend_tier?: string;
  /** Alasan singkat dipisah " · " */
  recommend_reason?: string;
  error?: string;
}

export interface KnowledgeUsage {
  used_chars: number;
  max_chars: number;
  max_pages: number;
  total_knowledge: number;
  semantic_search?: boolean;
  embedded_knowledge?: number;
	available_knowledge?: number;
	embedding_configured?: boolean;
	search_status?: 'unconfigured' | 'empty' | 'partial' | 'ready';
	indexing?: boolean;
	index_error?: string;
}

export interface Handoff {
  status?: 'waiting' | 'handling';
  reason?: string;
  summary?: string;
  assigned_user_id?: number;
  id: number;
  sender: string;
  last_msg: string;
  created_at?: string;
}

export function rupiah(n: number): string {
  return 'Rp ' + (n || 0).toLocaleString('id-ID');
}

export interface FlowOption {
  key: string;
  label?: string;
  action: 'reply' | 'reply_menu' | 'goto' | 'handoff';
  reply?: string;
  target?: string;
  image?: string;
}
export interface FlowNode {
  message: string;
  options: FlowOption[];
}
export interface Flow {
  image_base_url?: string;
  agent_id?: number;
  enabled: boolean;
  trigger: string;
  match_type: string;
  display_mode: 'auto' | 'text' | 'buttons';
  structure: string;
  delay_min: number;
  delay_max: number;
}

export interface ApiSettings {
  allowed: boolean;
  connected: boolean;
  has_key: boolean;
  key_hint: string;
  webhook_url: string;
  webhook_events?: string[];
  has_webhook_secret: boolean;
  webhook_secret_hint: string;
}

export interface ScheduledStatus {
  id: number;
  run_at: string;
  start_by?: string;
  text: string;
  media_type: string;
  status: string;
  error?: string;
  created_at: string;
  updated_at?: string;
}
