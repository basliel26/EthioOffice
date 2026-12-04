export interface SystemContext {
  deployment_mode: 'ON_PREMISE' | 'CLOUD_SAAS';
  organization_name?: string;
  organization_slug?: string;
  allow_public_registration: boolean;
  system_name: string;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  tin_number?: string;
  logo_url?: string;
  theme_color: string;
  allowed_ip_ranges?: string;
  mfa_enforced_for_admins?: boolean;
  license_tier?: string;
  license_status?: string;
  days_remaining?: number;
  is_grace_period?: boolean;
  license_warning?: string;
}

export interface OrganizationDetail {
  id: string;
  name: string;
  slug: string;
  tin_number?: string;
  logo_url?: string;
  theme_color: string;
  status: string;
  max_users: number;
  storage_limit_bytes: number;
  used_storage_bytes: number;
  allowed_ip_ranges?: string;
  mfa_enforced_for_admins?: boolean;
  created_at: string;
  updated_at: string;
}

export interface OrganizationUpdatePayload {
  name?: string;
  tin_number?: string;
  logo_url?: string;
  theme_color?: string;
  status?: string;
  allowed_ip_ranges?: string;
  mfa_enforced_for_admins?: boolean;
}

export interface CreateEmployeePayload {
  email: string;
  password: string;
  full_name: string;
  role?: 'STAFF' | 'MANAGER' | 'ADMIN';
}

export interface UserSessionItem {
  id: string;
  client_ip?: string;
  user_agent?: string;
  last_active_at: string;
  created_at: string;
  is_current: boolean;
}

export interface CurrentLicenseInfo {
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  tier: string;
  license_key_masked: string;
  status: string;
  is_usable: boolean;
  max_users: number;
  active_users: number;
  available_seats: number;
  storage_limit_gb: number;
  used_storage_gb: number;
  storage_usage_percent: number;
  issued_at: string;
  expires_at: string;
  days_remaining: number;
  grace_period_days: number;
  grace_days_remaining: number;
  warning?: string;
  machine_fingerprint?: string;
  capabilities: string[];
}

export interface LicenseHistoryItem {
  id: string;
  license_key_masked: string;
  tier: string;
  max_users: number;
  storage_limit_gb: number;
  activated_at: string;
  expires_at: string;
  activated_by_email?: string;
  machine_fingerprint?: string;
}

export interface LicenseGeneratePayload {
  organization_slug: string;
  tier: 'STARTER' | 'BUSINESS' | 'ENTERPRISE' | string;
  max_users: number;
  storage_limit_gb: number;
  valid_days: number;
  grace_period_days: number;
  machine_fingerprint?: string;
  custom_features?: string[];
}

export interface LicenseGeneratedInfo {
  license_key: string;
  organization_slug: string;
  tier: string;
  max_users: number;
  storage_limit_gb: number;
  features: string[];
  issued_at: string;
  expires_at: string;
  grace_period_days: number;
  machine_fingerprint?: string;
}

export interface AdminUserUpdatePayload {
  full_name?: string;
  phone_number?: string;
  is_active?: boolean;
}

export interface MfaStatusInfo {
  mfa_enabled: boolean;
  mfa_enrolled_at?: string;
  backup_codes_remaining: number;
  org_requires_admin_mfa: boolean;
}

export interface MfaSetupInfo {
  secret: string;
  otpauth_uri: string;
  qr_svg_data_uri: string;
}

export interface MfaConfirmResult {
  mfa_enabled: boolean;
  recovery_codes: string[];
}

export interface DirectoryConfigInfo {
  id?: string;
  organization_id: string;
  configured: boolean;
  enabled: boolean;
  server_url: string;
  use_ssl: boolean;
  base_dn: string;
  bind_dn: string;
  has_bind_password: boolean;
  user_search_filter: string;
  email_attribute: string;
  name_attribute: string;
  department_attribute: string;
  default_role: string;
  last_sync_at?: string;
  last_sync_status?: string;
  last_sync_summary?: string;
  licensed: boolean;
}

export interface DirectoryConfigUpsertPayload {
  enabled: boolean;
  server_url: string;
  use_ssl: boolean;
  base_dn: string;
  bind_dn: string;
  bind_password?: string;
  user_search_filter: string;
  email_attribute: string;
  name_attribute: string;
  department_attribute: string;
  default_role: string;
}

export interface DirectorySampleUser {
  dn: string;
  email: string;
  full_name: string;
  department?: string;
}

export interface DirectoryTestResult {
  success: boolean;
  matched_entries: number;
  message: string;
  sample_users: DirectorySampleUser[];
}

export interface DirectorySyncResult {
  dry_run: boolean;
  status: string;
  matched_entries: number;
  created_count: number;
  updated_count: number;
  skipped_count: number;
  department_assignments: number;
  errors: string[];
  synced_at: string;
}

export interface DepartmentCreatePayload {
  name: string;
  code: string;
  description?: string;
  parent_id?: string;
  storage_quota_gb?: number;
}

export interface DepartmentUpdatePayload {
  name?: string;
  code?: string;
  description?: string | null;
  parent_id?: string | null;
  storage_quota_gb?: number | null;
}

export interface DepartmentSummary {
  id: string;
  name: string;
  code: string;
  is_lead: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  phone_number?: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'STAFF';
  is_active: boolean;
  is_locked: boolean;
  mfa_enabled?: boolean;
  avatar_url?: string;
  organization: OrganizationSummary;
  departments: DepartmentSummary[];
  created_at: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface EthiopianDateInfo {
  year: number;
  month: number;
  day: number;
  formatted_amharic: string;
  formatted_english: string;
}

export interface FiscalYearInfo {
  label: string;
  start_date: string;
  end_date: string;
}

export interface CalendarTodayResponse {
  gregorian_date: string;
  ethiopian_date: EthiopianDateInfo;
  fiscal_year: FiscalYearInfo;
}

export interface TagItem {
  id: string;
  organization_id: string;
  name: string;
  color: string;
  file_count: number;
  created_at: string;
}

export interface FileItem {
  id: string;
  name: string;
  is_folder: boolean;
  parent_id?: string;
  drive_type: 'PERSONAL' | 'COMPANY';
  mime_type?: string;
  size_bytes: number;
  owner_id: string;
  owner_name?: string;
  department_id?: string;
  is_deleted: boolean;
  is_locked: boolean;
  is_starred: boolean;
  tags: string[];
  lock_info?: {
    locked_by_name: string;
    locked_by_id: string;
    reason?: string;
    expires_at: string;
  };
  subfolder_count?: number;
  file_count?: number;
  created_at: string;
  updated_at: string;
  ec_created_at?: string;
}

export interface FileVersionSummary {
  id: string;
  version_number: number;
  size_bytes: number;
  checksum_sha256: string;
  change_summary?: string;
  created_by_name?: string;
  created_at: string;
  ec_created_at?: string;
}

export interface RecentFileItem {
  file: FileItem;
  last_action: string;
  last_action_amharic: string;
  last_action_at: string;
  last_action_at_ec?: string;
}

export interface EmptyTrashResponse {
  purged_count: number;
  freed_bytes: number;
  freed_mb: number;
}

export interface NotificationItem {
  id: string;
  event_type: string;
  title: string;
  title_amharic: string;
  message: string;
  message_amharic: string;
  link?: string;
  is_read: boolean;
  read_at?: string;
  actor_name?: string;
  created_at: string;
  ec_created_at?: string;
}

export interface NotificationListResponse {
  total: number;
  unread_count: number;
  items: NotificationItem[];
}

export interface LetterAttachment {
  id: string;
  letter_id: string;
  file_id: string;
  file_name: string;
  mime_type?: string;
  size_bytes: number;
  attachment_type: 'PRIMARY_SIGNED_PDF' | 'SUPPORTING_DOCUMENT' | 'ANNEX';
  notes?: string;
  attached_by_name?: string;
  created_at: string;
  ec_created_at?: string;
}

export interface LetterRoutingItem {
  id: string;
  letter_id: string;
  from_user_id: string;
  from_user_name?: string;
  from_department_id?: string;
  from_department_name?: string;
  to_user_id?: string;
  to_user_name?: string;
  to_department_id: string;
  to_department_name?: string;
  transferred_at: string;
  action_required: 'FOR_ACTION' | 'FOR_INFORMATION' | 'FOR_APPROVAL' | 'FOR_COMMENT' | 'FOR_ARCHIVE';
  priority: 'NORMAL' | 'URGENT' | 'VERY_URGENT';
  instructions?: string;
  status: 'PENDING' | 'ACKNOWLEDGED' | 'COMPLETED';
  acknowledged_at?: string;
  completed_at?: string;
  response_notes?: string;
}

export interface LetterRecord {
  id: string;
  organization_id: string;
  department_id?: string;
  department_name?: string;
  reference_number: string;
  external_reference_number?: string;
  direction: 'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO';
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'DISPATCHED' | 'RECEIVED' | 'REJECTED' | 'ARCHIVED';
  confidentiality: 'NORMAL' | 'CONFIDENTIAL' | 'STRICTLY_CONFIDENTIAL';
  urgency: 'NORMAL' | 'URGENT' | 'VERY_URGENT';
  delivery_method?: 'HAND_DELIVERY' | 'POSTAL' | 'EMAIL' | 'INTERNAL_DISPATCH' | 'FAX' | string;
  subject: string;
  sender_entity: string;
  sender_contact?: string;
  recipient_entity: string;
  recipient_contact?: string;
  cc_entities?: string[];
  date_ec: string;
  date_gc: string;
  ethiopian_year?: number;
  due_date_gc?: string;
  due_date_ec?: string;
  is_overdue: boolean;
  days_remaining?: number;
  approved_at_gc?: string;
  approved_by_id?: string;
  rejected_at_gc?: string;
  rejected_by_id?: string;
  rejection_reason?: string;
  dispatched_at_gc?: string;
  dispatched_at_ec?: string;
  dispatched_by_id?: string;
  attachment_file_id?: string;
  attachment_filename?: string;
  reply_to_letter_id?: string;
  notes?: string;
  created_by_id?: string;
  created_by_name?: string;
  assigned_to_id?: string;
  assigned_to_name?: string;
  approved_by_name?: string;
  rejected_by_name?: string;
  dispatched_by_name?: string;
  reply_to_reference_number?: string;
  created_at: string;
  updated_at: string;
}

export interface LetterReplySummary {
  id: string;
  reference_number: string;
  direction: 'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO';
  status: LetterRecord['status'];
  subject: string;
  date_gc: string;
}

export interface LetterDetail extends LetterRecord {
  routings: LetterRoutingItem[];
  attachments: LetterAttachment[];
  replies?: LetterReplySummary[];
  reply_count: number;
}

export interface LetterSequenceConfig {
  id: string;
  department_id?: string;
  department_name?: string;
  fiscal_year: number;
  counter_type: 'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO' | string;
  current_number: number;
  prefix: string;
  format_pattern: string;
}

export interface LetterScanMetadataSuggestions {
  subject?: string | null;
  external_reference_number?: string | null;
  sender_entity?: string | null;
}

export interface LetterScanPdfResponse {
  file: FileItem;
  attachment?: LetterAttachment | null;
  page_count: number;
  ocr_available: boolean;
  extracted_text: string;
  suggested_metadata: LetterScanMetadataSuggestions;
}

export interface LetterPagedResponse {
  items: LetterRecord[];
  total: number;
}

export interface LetterAnalyticsSummary {
  total_letters: number;
  inward_count: number;
  outward_count: number;
  memo_count: number;
  pending_approval_count: number;
  dispatched_count: number;
  received_count: number;
  archived_count: number;
  urgent_open_count: number;
  overdue_sla_count: number;
  confidential_count: number;
  by_department: Record<string, number>;
  by_urgency: Record<string, number>;
}

export interface DepartmentItem {
  id: string;
  name: string;
  code: string;
  description?: string;
  parent_id?: string;
  member_count: number;
  subdepartment_count: number;
  storage_quota_bytes?: number;
  used_storage_bytes: number;
  storage_quota_gb?: number;
  used_storage_gb?: number;
  percent_used?: number;
  leads?: string[];
  created_at?: string;
}

export interface DepartmentMemberItem {
  user_id: string;
  full_name: string;
  email: string;
  is_lead: boolean;
  joined_at: string;
}

export interface AuditLogItem {
  id: number;
  organization_id?: string;
  user_id?: string;
  user_name?: string;
  user_email?: string;
  action: string;
  action_amharic: string;
  target_type: string;
  target_id?: string;
  target_name: string;
  details?: Record<string, unknown>;
  ip_address?: string;
  user_agent?: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | string;
  status: 'SUCCESS' | 'FAILED' | 'DENIED' | string;
  prev_hash?: string;
  entry_hash?: string;
  created_at: string;
  ec_created_at?: string;
}

export interface AuditLogQueryResponse {
  total: number;
  items: AuditLogItem[];
  limit: number;
  offset: number;
}

export interface AuditLedgerVerification {
  is_valid: boolean;
  organization_id: string;
  total_records_checked: number;
  genesis_hash?: string;
  latest_hash?: string;
  compromised_row_id?: number;
  error_message?: string;
  verified_at: string;
}

export interface AuditAnomalyItem {
  type: string;
  severity: string;
  description: string;
  actor_id?: string;
  actor_name?: string;
  ip_address?: string;
  count: number;
  timestamp: string;
  ec_timestamp?: string;
}

export interface AuditDashboardSummary {
  total_events: number;
  today_events: number;
  critical_events: number;
  failed_events: number;
  action_category_breakdown: Record<string, number>;
  top_active_users: Array<{
    user_id: string;
    name: string;
    email: string;
    action_count: number;
  }>;
  recent_anomalies: AuditAnomalyItem[];
}

export interface SystemHealthResponse {
  status: 'HEALTHY' | 'DEGRADED' | string;
  uptime_seconds: number;
  database_connected: boolean;
  database_pool_size: number;
  database_checked_out: number;
  disk_total_gb: number;
  disk_used_gb: number;
  disk_free_gb: number;
  disk_usage_percent: number;
  memory_process_mb: number;
  cpu_count: number;
  version: string;
}

export interface AuditActionItem {
  action: string;
  name_amharic: string;
  category: string;
}

export interface StorageAnalytics {
  total_used_bytes: number;
  storage_limit_bytes: number;
  percentage_used: number;
  personal_drive_bytes: number;
  company_drive_bytes: number;
  trash_bytes: number;
  total_files: number;
  total_folders: number;
}

export interface PublicShareItem {
  id: string;
  file_id: string;
  file_name: string;
  is_folder: boolean;
  token: string;
  access_type: 'VIEW_ONLY' | 'DOWNLOAD' | 'DROPBOX';
  is_password_protected: boolean;
  expires_at?: string;
  max_downloads?: number;
  download_count: number;
  is_active: boolean;
  created_at: string;
  ec_created_at?: string;
  public_url: string;
}

// -------------------------------------------------------------
// Module 7: Euro-Office / ONLYOFFICE Integration Types
// -------------------------------------------------------------
export interface DocumentPermissions {
  edit: boolean;
  download: boolean;
  print: boolean;
  review: boolean;
  comment: boolean;
}

export interface DocumentUser {
  id: string;
  name: string;
}

export interface DocumentObject {
  fileType: string;
  key: string;
  title: string;
  url: string;
  permissions: DocumentPermissions;
}

export interface EditorCustomization {
  autosave: boolean;
  forcesave: boolean;
  chat: boolean;
  comments: boolean;
  customer?: Record<string, string>;
  defaultFont: string;
  font?: Record<string, unknown>;
  uiTheme: string;
}

export interface EditorConfig {
  mode: 'view' | 'edit';
  lang: string;
  callbackUrl: string;
  user: DocumentUser;
  customization: EditorCustomization;
}

export interface EuroOfficeConfigResponse {
  documentType: 'word' | 'cell' | 'slide';
  document: DocumentObject;
  editorConfig: EditorConfig;
  token: string;
  server_url?: string;
}

export interface CoAuthorItem {
  user_id: string;
  full_name: string;
  email: string;
  role: string;
  is_current_user: boolean;
}

export interface ActiveCoAuthorsResponse {
  file_id: string;
  document_key: string;
  is_editing: boolean;
  coauthor_count: number;
  coauthors: CoAuthorItem[];
}

export interface EuroOfficeSessionItem {
  id: string;
  document_key: string;
  file_id: string;
  active_user_count: number;
  is_editing: boolean;
  last_saved_at?: string;
  created_at: string;
  ec_created_at?: string;
}

export interface EuroOfficeSessionHistoryResponse {
  file_id: string;
  total_sessions: number;
  sessions: EuroOfficeSessionItem[];
}

export interface EuroOfficeHealthResponse {
  status: 'UP' | 'DEGRADED' | 'UNCONFIGURED';
  document_server_url: string;
  jwt_enabled: boolean;
  supported_formats: string[];
  default_ethiopian_font: string;
}

// -------------------------------------------------------------
// Module 6: Internal Shares & Public Links Types
// -------------------------------------------------------------
export interface ShareResponse {
  id: string;
  file_id: string;
  file_name: string;
  is_folder: boolean;
  shared_by_id: string;
  shared_by_name: string;
  target_user_id?: string;
  target_user_name?: string;
  target_department_id?: string;
  target_department_name?: string;
  permission: 'VIEWER' | 'EDITOR';
  expires_at?: string;
  created_at: string;
  ec_created_at?: string;
}

export interface ShareLinkResponse {
  id: string;
  file_id: string;
  file_name: string;
  is_folder: boolean;
  token: string;
  access_type: 'VIEW_ONLY' | 'ALLOW_DOWNLOAD' | 'UPLOAD_DROPBOX';
  is_password_protected: boolean;
  expires_at?: string;
  max_downloads?: number;
  download_count: number;
  is_active: boolean;
  created_at: string;
  ec_created_at?: string;
  public_url?: string;
}

export interface PublicLinkMetadataResponse {
  token: string;
  file_name: string;
  is_folder: boolean;
  size_bytes: number;
  mime_type?: string;
  access_type: 'VIEW_ONLY' | 'ALLOW_DOWNLOAD' | 'UPLOAD_DROPBOX';
  is_password_protected: boolean;
  expires_at?: string;
  created_at: string;
  ec_created_at?: string;
}

export interface PublicLinkAccessSession {
  token: string;
  access_granted: boolean;
  message: string;
}

export interface BreadcrumbItem {
  id: string;
  name: string;
  is_folder: boolean;
}

// -------------------------------------------------------------
// Module 10: Full-Text Search & Metadata Indexing Types
// -------------------------------------------------------------
export interface SearchResultItem {
  file_id: string;
  name: string;
  is_folder: boolean;
  drive_type: 'PERSONAL' | 'COMPANY' | string;
  mime_type?: string;
  size_bytes: number;
  owner_id: string;
  owner_name?: string;
  department_id?: string;
  department_name?: string;
  updated_at: string;
  updated_at_ec?: string;
  relevance_score: number;
  highlight_snippet?: string;
  tags: string[];
}

export interface SearchFacets {
  file_types?: Record<string, number>;
  drive_types?: Record<string, number>;
  departments?: Record<string, number>;
}

export interface SearchResponse {
  query?: string;
  total_hits: number;
  items: SearchResultItem[];
  limit: number;
  offset: number;
  facets: SearchFacets;
}

export interface SearchSuggestionItem {
  text: string;
  type: 'file' | 'tag' | 'department' | 'keyword' | string;
  score: number;
}

export interface SearchStatsResponse {
  total_files: number;
  indexed_files: number;
  pending_files: number;
  failed_files: number;
  total_characters_indexed: number;
  total_words_indexed: number;
}

export interface ReindexResponse {
  status: string;
  message: string;
  indexed_count: number;
  failed_count: number;
  skipped_count: number;
}

export interface UnifiedSearchLetterItem {
  id: string;
  reference_number: string;
  direction: 'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO' | string;
  status: string;
  urgency?: string;
  confidentiality?: string;
  department_name?: string;
  subject: string;
  sender_entity: string;
  recipient_entity: string;
  date_ec: string;
  date_gc: string;
  due_date_gc?: string;
  is_overdue?: boolean;
}

export interface UnifiedSearchResponse {
  query?: string;
  total_hits: number;
  documents: SearchResultItem[];
  letters: UnifiedSearchLetterItem[];
}
