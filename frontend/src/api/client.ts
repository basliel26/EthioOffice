import axios from 'axios';
import type { 
  LoginResponse, 
  UserProfile, 
  CalendarTodayResponse, 
  FileItem, 
  FileVersionSummary,
  RecentFileItem,
  EmptyTrashResponse,
  TagItem,
  NotificationListResponse,
  NotificationItem,
  LetterRecord,
  LetterDetail,
  LetterRoutingItem,
  LetterAttachment,
  LetterAnalyticsSummary,
  LetterSequenceConfig,
  LetterScanPdfResponse,
  LetterPagedResponse,
  DepartmentItem,
  DepartmentMemberItem,
  AuditLogQueryResponse,
  AuditLedgerVerification,
  AuditDashboardSummary,
  SystemHealthResponse,
  AuditActionItem,
  StorageAnalytics,
  EuroOfficeConfigResponse,
  ActiveCoAuthorsResponse,
  EuroOfficeSessionHistoryResponse,
  EuroOfficeHealthResponse,
  ShareResponse,
  ShareLinkResponse,
  PublicLinkMetadataResponse,
  PublicLinkAccessSession,
  SystemContext,
  BreadcrumbItem,
  SearchResponse,
  SearchSuggestionItem,
  SearchStatsResponse,
  ReindexResponse,
  UnifiedSearchResponse,
  OrganizationDetail,
  OrganizationUpdatePayload,
  CreateEmployeePayload,
  UserSessionItem,
  CurrentLicenseInfo,
  LicenseHistoryItem,
  LicenseGeneratePayload,
  LicenseGeneratedInfo,
  AdminUserUpdatePayload,
  DepartmentCreatePayload,
  DepartmentUpdatePayload,
  MfaStatusInfo,
  MfaSetupInfo,
  MfaConfirmResult,
  DirectoryConfigInfo,
  DirectoryConfigUpsertPayload,
  DirectoryTestResult,
  DirectorySyncResult,
} from './types';

export const api = axios.create({
  baseURL: '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach Authorization Bearer token if present
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('ethiooffice_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Intercept 401 Unauthorized to auto-clear session
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config.url.includes('/auth/login')) {
      localStorage.removeItem('ethiooffice_token');
      localStorage.removeItem('ethiooffice_user');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// -------------------------------------------------------------
// 1. Authentication & IAM API
// -------------------------------------------------------------
export const authApi = {
  login: async (email: string, password: string): Promise<LoginResponse> => {
    const res = await api.post<LoginResponse>('/auth/login', { email, password });
    localStorage.setItem('ethiooffice_token', res.data.access_token);
    localStorage.setItem('ethiooffice_user', JSON.stringify(res.data.user));
    return res.data;
  },
  verifyMfaLogin: async (mfa_token: string, code: string): Promise<LoginResponse> => {
    const res = await api.post<LoginResponse>('/auth/mfa/verify', { mfa_token, code });
    localStorage.setItem('ethiooffice_token', res.data.access_token);
    localStorage.setItem('ethiooffice_user', JSON.stringify(res.data.user));
    return res.data;
  },
  getMfaStatus: async (): Promise<MfaStatusInfo> => {
    const res = await api.get<MfaStatusInfo>('/auth/mfa/status');
    return res.data;
  },
  beginMfaSetup: async (): Promise<MfaSetupInfo> => {
    const res = await api.post<MfaSetupInfo>('/auth/mfa/setup');
    return res.data;
  },
  confirmMfaSetup: async (code: string): Promise<MfaConfirmResult> => {
    const res = await api.post<MfaConfirmResult>('/auth/mfa/confirm', { code });
    return res.data;
  },
  disableMfa: async (current_password: string, code: string): Promise<{ message: string }> => {
    const res = await api.post<{ message: string }>('/auth/mfa/disable', { current_password, code });
    return res.data;
  },
  regenerateBackupCodes: async (current_password: string, code: string): Promise<MfaConfirmResult> => {
    const res = await api.post<MfaConfirmResult>('/auth/mfa/recovery-codes/regenerate', {
      current_password,
      code,
    });
    return res.data;
  },
  resetUserMfa: async (userId: string): Promise<{ message: string }> => {
    const res = await api.post<{ message: string }>(`/auth/users/${userId}/reset-mfa`);
    return res.data;
  },
  getMe: async (): Promise<UserProfile> => {
    const res = await api.get<UserProfile>('/auth/me');
    return res.data;
  },
  updateProfile: async (data: { full_name?: string; phone_number?: string; avatar_url?: string }): Promise<UserProfile> => {
    const res = await api.patch<UserProfile>('/auth/profile', data);
    localStorage.setItem('ethiooffice_user', JSON.stringify(res.data));
    return res.data;
  },
  changePassword: async (data: { current_password: string; new_password: string }): Promise<{ message: string }> => {
    const res = await api.post<{ message: string }>('/auth/change-password', data);
    return res.data;
  },
  provisionTenant: async (payload: {
    organization_name: string;
    slug: string;
    tin_number?: string;
    admin_email: string;
    admin_password: string;
    admin_full_name: string;
  }): Promise<unknown> => {
    const res = await api.post('/organizations/provision', payload);
    return res.data;
  },
  listUsers: async (): Promise<UserProfile[]> => {
    const res = await api.get<UserProfile[]>('/auth/users');
    return res.data;
  },
  createUser: async (payload: CreateEmployeePayload): Promise<UserProfile> => {
    const res = await api.post<UserProfile>('/auth/users', payload);
    return res.data;
  },
  updateUserRole: async (userId: string, role: string): Promise<UserProfile> => {
    const res = await api.patch<UserProfile>(`/auth/users/${userId}/role`, { role });
    return res.data;
  },
  updateUser: async (userId: string, payload: AdminUserUpdatePayload): Promise<UserProfile> => {
    const res = await api.patch<UserProfile>(`/auth/users/${userId}`, payload);
    return res.data;
  },
  listUserSessions: async (userId: string): Promise<UserSessionItem[]> => {
    const res = await api.get<UserSessionItem[]>(`/auth/users/${userId}/sessions`);
    return res.data;
  },
  revokeUserSession: async (userId: string, sessionId: string): Promise<{ message: string }> => {
    const res = await api.post<{ message: string }>(`/auth/users/${userId}/sessions/${sessionId}/revoke`);
    return res.data;
  },
  listSessions: async (): Promise<UserSessionItem[]> => {
    const res = await api.get<UserSessionItem[]>('/auth/sessions');
    return res.data;
  },
  revokeSession: async (sessionId: string): Promise<{ message: string }> => {
    const res = await api.post<{ message: string }>(`/auth/sessions/${sessionId}/revoke`);
    return res.data;
  },
  logoutAll: async (): Promise<{ message: string }> => {
    const res = await api.post<{ message: string }>('/auth/logout-all');
    return res.data;
  },
  lockUser: async (userId: string, data?: { lock_duration_hours?: number; reason?: string }): Promise<{ message: string }> => {
    const res = await api.post<{ message: string }>(`/auth/users/${userId}/lock`, data || {});
    return res.data;
  },
  unlockUser: async (userId: string): Promise<{ message: string }> => {
    const res = await api.post<{ message: string }>(`/auth/users/${userId}/unlock`);
    return res.data;
  },
  resetUserPassword: async (userId: string, new_password: string): Promise<{ message: string }> => {
    const res = await api.post<{ message: string }>(`/auth/users/${userId}/reset-password`, { new_password });
    return res.data;
  },
  logout: () => {
    localStorage.removeItem('ethiooffice_token');
    localStorage.removeItem('ethiooffice_user');
  },
};

// -------------------------------------------------------------
// 2. Ethiopian Calendar (ባሕረ ሐሳብ) API
// -------------------------------------------------------------
export const calendarApi = {
  getToday: async (): Promise<CalendarTodayResponse> => {
    const res = await api.get<CalendarTodayResponse>('/calendar/today');
    return res.data;
  },
};

// -------------------------------------------------------------
// 3. Drive & Files API
// -------------------------------------------------------------
export const filesApi = {
  list: async (driveType: 'PERSONAL' | 'COMPANY' | 'TRASH', parentId?: string, search?: string): Promise<FileItem[]> => {
    const params = new URLSearchParams({ drive_type: driveType });
    if (parentId) params.append('parent_id', parentId);
    if (search) params.append('search', search);
    const res = await api.get<FileItem[]>(`/files?${params.toString()}`);
    return res.data;
  },
  get: async (fileId: string): Promise<FileItem> => {
    const res = await api.get<FileItem>(`/files/${fileId}`);
    return res.data;
  },
  upload: async (file: File, driveType: 'PERSONAL' | 'COMPANY' = 'PERSONAL', parentId?: string): Promise<FileItem> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('drive_type', driveType);
    if (parentId) formData.append('parent_id', parentId);
    const res = await api.post<FileItem>('/files/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
  createFolder: async (name: string, driveType: 'PERSONAL' | 'COMPANY', parentId?: string): Promise<FileItem> => {
    const res = await api.post<FileItem>('/files/folder', {
      name,
      drive_type: driveType,
      parent_id: parentId || null,
    });
    return res.data;
  },
  createDocument: async (data: {
    name?: string;
    doc_type: 'docx' | 'xlsx' | 'pptx' | 'txt';
    drive_type?: 'PERSONAL' | 'COMPANY';
    parent_id?: string;
  }): Promise<FileItem> => {
    const res = await api.post<FileItem>('/files/new-document', data);
    return res.data;
  },
  rename: async (fileId: string, new_name: string): Promise<FileItem> => {
    const res = await api.patch<FileItem>(`/files/${fileId}/rename`, { name: new_name, new_name });
    return res.data;
  },
  move: async (fileId: string, new_parent_id: string | null): Promise<FileItem> => {
    const res = await api.patch<FileItem>(`/files/${fileId}/move`, { new_parent_id });
    return res.data;
  },
  delete: async (fileId: string, permanent: boolean = false): Promise<unknown> => {
    const url = permanent ? `/files/${fileId}/purge` : `/files/${fileId}`;
    const res = await api.delete(url);
    return res.data;
  },
  restore: async (fileId: string): Promise<unknown> => {
    const res = await api.post(`/files/${fileId}/restore`);
    return res.data;
  },
  star: async (fileId: string): Promise<{ message: string }> => {
    const res = await api.post<{ message: string }>(`/files/${fileId}/star`);
    return res.data;
  },
  unstar: async (fileId: string): Promise<{ message: string }> => {
    const res = await api.delete<{ message: string }>(`/files/${fileId}/star`);
    return res.data;
  },
  listStarred: async (): Promise<FileItem[]> => {
    const res = await api.get<FileItem[]>('/files/starred');
    return res.data;
  },
  getRecent: async (limit: number = 20): Promise<RecentFileItem[]> => {
    const res = await api.get<RecentFileItem[]>(`/files/recent?limit=${limit}`);
    return res.data;
  },
  emptyTrash: async (): Promise<EmptyTrashResponse> => {
    const res = await api.post<EmptyTrashResponse>('/files/trash/empty');
    return res.data;
  },
  assignTags: async (fileId: string, tagIds: string[]): Promise<unknown> => {
    const res = await api.post(`/files/${fileId}/tags`, { tag_ids: tagIds });
    return res.data;
  },
  removeTag: async (fileId: string, tagId: string): Promise<unknown> => {
    const res = await api.delete(`/files/${fileId}/tags/${tagId}`);
    return res.data;
  },
  getFileTags: async (fileId: string): Promise<TagItem[]> => {
    const res = await api.get<TagItem[]>(`/files/${fileId}/tags`);
    return res.data;
  },
  getAnalytics: async (): Promise<StorageAnalytics> => {
    const res = await api.get<StorageAnalytics>('/files/analytics/summary');
    return res.data;
  },
  acquireLock: async (fileId: string, reason?: string, duration_minutes: number = 120): Promise<unknown> => {
    const res = await api.post(`/files/${fileId}/lock`, { reason, duration_minutes });
    return res.data;
  },
  releaseLock: async (fileId: string, force: boolean = false): Promise<unknown> => {
    const res = await api.post(`/files/${fileId}/unlock`, { force });
    return res.data;
  },
  fetchBlob: async (fileId: string): Promise<Blob> => {
    const res = await api.get(`/files/${fileId}/download`, { responseType: 'blob' });
    return new Blob([res.data], {
      type: (res.headers?.['content-type'] as string | undefined) || undefined,
    });
  },
  downloadFile: async (fileId: string, filename: string): Promise<void> => {
    const res = await api.get(`/files/${fileId}/download`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
  listVersions: async (fileId: string): Promise<FileVersionSummary[]> => {
    const res = await api.get<FileVersionSummary[]>(`/files/${fileId}/versions`);
    return res.data;
  },
  downloadVersion: async (fileId: string, versionNumber: number, filename: string): Promise<void> => {
    const res = await api.get(`/files/${fileId}/versions/${versionNumber}/download`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
  revertVersion: async (fileId: string, versionNumber: number): Promise<FileItem> => {
    const res = await api.post<FileItem>(`/files/${fileId}/versions/${versionNumber}/revert`);
    return res.data;
  },
  uploadNewVersion: async (fileId: string, file: File, changeSummary?: string): Promise<FileItem> => {
    const formData = new FormData();
    formData.append('file', file);
    if (changeSummary) {
      formData.append('change_summary', changeSummary);
    }
    const res = await api.post<FileItem>(`/files/${fileId}/versions`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
  getBreadcrumbs: async (itemId: string): Promise<BreadcrumbItem[]> => {
    const res = await api.get<BreadcrumbItem[]>(`/files/${itemId}/breadcrumbs`);
    return res.data;
  },
};

// -------------------------------------------------------------
// 4. Tags & Taxonomy API
// -------------------------------------------------------------
export const tagsApi = {
  list: async (): Promise<TagItem[]> => {
    const res = await api.get<TagItem[]>('/tags');
    return res.data;
  },
  create: async (name: string, color: string): Promise<TagItem> => {
    const res = await api.post<TagItem>('/tags', { name, color });
    return res.data;
  },
  delete: async (tagId: string): Promise<{ message: string }> => {
    const res = await api.delete<{ message: string }>(`/tags/${tagId}`);
    return res.data;
  },
};

// -------------------------------------------------------------
// 5. In-App Notifications API
// -------------------------------------------------------------
export const notificationsApi = {
  list: async (unreadOnly: boolean = false): Promise<NotificationListResponse> => {
    const res = await api.get<NotificationListResponse>(`/notifications?unread_only=${unreadOnly}`);
    return res.data;
  },
  getUnreadCount: async (): Promise<number> => {
    const res = await api.get<{ unread_count: number }>('/notifications/unread-count');
    return res.data.unread_count;
  },
  markRead: async (id: string): Promise<NotificationItem> => {
    const res = await api.patch<NotificationItem>(`/notifications/${id}/read`);
    return res.data;
  },
  markAllRead: async (): Promise<{ message: string; updated_count: number }> => {
    const res = await api.post<{ message: string; updated_count: number }>('/notifications/mark-all-read');
    return res.data;
  },
};

// -------------------------------------------------------------
// 6. Letter Registry (የደብዳቤ መዝገብ) API
// -------------------------------------------------------------
export interface LetterListParams {
  direction?: string;
  status?: string;
  confidentiality?: string;
  urgency?: string;
  department_id?: string;
  ethiopian_year?: number;
  search?: string;
  is_overdue?: boolean;
  assigned_to_me?: boolean;
  limit?: number;
  offset?: number;
}

function buildLetterQuery(params?: LetterListParams): URLSearchParams {
  const query = new URLSearchParams();
  if (params?.direction) query.append('direction', params.direction);
  if (params?.status) query.append('status', params.status);
  if (params?.confidentiality) query.append('confidentiality', params.confidentiality);
  if (params?.urgency) query.append('urgency', params.urgency);
  if (params?.department_id) query.append('department_id', params.department_id);
  if (params?.ethiopian_year) query.append('ethiopian_year', String(params.ethiopian_year));
  if (params?.search) query.append('search', params.search);
  if (params?.is_overdue !== undefined) query.append('is_overdue', String(params.is_overdue));
  if (params?.assigned_to_me !== undefined) query.append('assigned_to_me', String(params.assigned_to_me));
  if (params?.limit !== undefined) query.append('limit', String(params.limit));
  if (params?.offset !== undefined) query.append('offset', String(params.offset));
  return query;
}

export const lettersApi = {
  getAnalyticsSummary: async (): Promise<LetterAnalyticsSummary> => {
    const res = await api.get<LetterAnalyticsSummary>('/letters/analytics/summary');
    return res.data;
  },
  list: async (params?: LetterListParams): Promise<LetterRecord[]> => {
    const query = buildLetterQuery(params);
    const res = await api.get<LetterRecord[]>(`/letters?${query.toString()}`);
    return res.data;
  },
  listPaged: async (params?: LetterListParams): Promise<LetterPagedResponse> => {
    const query = buildLetterQuery(params);
    const res = await api.get<LetterRecord[]>(`/letters?${query.toString()}`);
    const headerVal = res.headers?.['x-total-count'];
    const parsedTotal = headerVal !== undefined ? Number(headerVal) : Number.NaN;
    return {
      items: res.data,
      total: Number.isFinite(parsedTotal) ? parsedTotal : res.data.length,
    };
  },
  exportLedger: async (params?: Omit<LetterListParams, 'limit' | 'offset'>): Promise<void> => {
    const query = buildLetterQuery(params);
    const res = await api.get(`/letters/export?${query.toString()}`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'EthioOffice_Letter_Registry.xlsx');
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
  getDetail: async (id: string): Promise<LetterDetail> => {
    const res = await api.get<LetterDetail>(`/letters/${id}`);
    return res.data;
  },
  create: async (data: {
    direction: 'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO';
    department_id?: string;
    subject: string;
    sender_entity: string;
    sender_contact?: string;
    recipient_entity: string;
    recipient_contact?: string;
    cc_entities?: string[];
    confidentiality?: string;
    urgency?: string;
    delivery_method?: string;
    reference_number?: string;
    external_reference_number?: string;
    date_gc?: string;
    attachment_file_id?: string;
    reply_to_letter_id?: string;
    notes?: string;
    assigned_to_id?: string;
  }): Promise<LetterRecord> => {
    const res = await api.post<LetterRecord>('/letters', data);
    return res.data;
  },
  update: async (id: string, data: Partial<{
    department_id?: string | null;
    external_reference_number?: string | null;
    subject: string;
    sender_entity: string;
    sender_contact?: string;
    recipient_entity: string;
    recipient_contact?: string;
    cc_entities?: string[];
    confidentiality: string;
    urgency: string;
    delivery_method?: string;
    attachment_file_id?: string;
    notes?: string;
    assigned_to_id?: string;
  }>): Promise<LetterRecord> => {
    const res = await api.patch<LetterRecord>(`/letters/${id}`, data);
    return res.data;
  },
  submit: async (id: string): Promise<LetterDetail> => {
    const res = await api.post<LetterDetail>(`/letters/${id}/submit`);
    return res.data;
  },
  approve: async (id: string): Promise<LetterDetail> => {
    const res = await api.post<LetterDetail>(`/letters/${id}/approve`);
    return res.data;
  },
  reject: async (id: string, reason: string): Promise<LetterDetail> => {
    const res = await api.post<LetterDetail>(`/letters/${id}/reject`, {
      action: 'REJECT',
      rejection_reason: reason,
    });
    return res.data;
  },
  dispatch: async (id: string, data?: {
    delivery_method?: string;
    dispatched_date_gc?: string;
  }): Promise<LetterDetail> => {
    const res = await api.post<LetterDetail>(`/letters/${id}/dispatch`, data || {});
    return res.data;
  },
  route: async (id: string, data: {
    to_department_id: string;
    to_user_id?: string;
    action_required: string;
    priority?: string;
    instructions?: string;
  }): Promise<LetterRoutingItem> => {
    const res = await api.post<LetterRoutingItem>(`/letters/${id}/route`, data);
    return res.data;
  },
  acknowledgeRouting: async (routingId: string): Promise<LetterRoutingItem> => {
    const res = await api.patch<LetterRoutingItem>(`/letters/routings/${routingId}/acknowledge`);
    return res.data;
  },
  completeRouting: async (routingId: string, data: { response_notes: string }): Promise<LetterRoutingItem> => {
    const res = await api.patch<LetterRoutingItem>(`/letters/routings/${routingId}/complete`, data);
    return res.data;
  },
  archive: async (id: string): Promise<LetterDetail> => {
    const res = await api.post<LetterDetail>(`/letters/${id}/archive`);
    return res.data;
  },
  attachFile: async (letterId: string, fileId: string, attachmentType: string = 'SUPPORTING_DOCUMENT', notes?: string): Promise<LetterAttachment> => {
    const res = await api.post<LetterAttachment>(`/letters/${letterId}/attachments`, {
      file_id: fileId,
      attachment_type: attachmentType,
      notes,
    });
    return res.data;
  },
  deleteAttachment: async (letterId: string, attachmentId: string): Promise<{ message: string }> => {
    const res = await api.delete<{ message: string }>(`/letters/${letterId}/attachments/${attachmentId}`);
    return res.data;
  },
  draftDocument: async (letterId: string): Promise<LetterAttachment> => {
    const res = await api.post<LetterAttachment>(`/letters/${letterId}/draft-document`);
    return res.data;
  },
  listSequences: async (): Promise<LetterSequenceConfig[]> => {
    const res = await api.get<LetterSequenceConfig[]>('/letters/sequences');
    return res.data;
  },
  updateSequence: async (data: {
    department_id?: string | null;
    fiscal_year: number;
    counter_type: 'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO';
    prefix?: string;
    format_pattern: string;
  }): Promise<LetterSequenceConfig> => {
    const res = await api.put<LetterSequenceConfig>('/letters/sequences', data);
    return res.data;
  },
  scanToPdf: async (params: {
    files: File[];
    filename?: string;
    drive_type?: 'COMPANY' | 'PERSONAL';
    department_id?: string;
    letter_id?: string;
    attachment_type?: 'PRIMARY_SIGNED_PDF' | 'SUPPORTING_DOCUMENT' | 'ANNEX';
    notes?: string;
    extract_ocr?: boolean;
  }): Promise<LetterScanPdfResponse> => {
    const formData = new FormData();
    params.files.forEach((f) => formData.append('files', f));
    if (params.filename) formData.append('filename', params.filename);
    formData.append('drive_type', params.drive_type || 'COMPANY');
    if (params.department_id) formData.append('department_id', params.department_id);
    if (params.letter_id) formData.append('letter_id', params.letter_id);
    if (params.attachment_type) formData.append('attachment_type', params.attachment_type);
    if (params.notes) formData.append('notes', params.notes);
    formData.append('extract_ocr', String(params.extract_ocr !== false));
    const res = await api.post<LetterScanPdfResponse>('/letters/scan-to-pdf', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
};

// -------------------------------------------------------------
// 7. Full-Text Search API
// -------------------------------------------------------------
export interface SearchFilesParams {
  q?: string;
  file_type?: string;
  department_id?: string;
  drive_type?: 'PERSONAL' | 'COMPANY';
  tag?: string;
  date_from?: string;
  date_to?: string;
  ethiopian_year?: number;
  sort_by?: string;
  limit?: number;
  offset?: number;
}

export const searchApi = {
  search: async (params?: SearchFilesParams): Promise<SearchResponse> => {
    const query = new URLSearchParams();
    if (params?.q) query.append('q', params.q);
    if (params?.file_type) query.append('file_type', params.file_type);
    if (params?.department_id) query.append('department_id', params.department_id);
    if (params?.drive_type) query.append('drive_type', params.drive_type);
    if (params?.tag) query.append('tag', params.tag);
    if (params?.date_from) query.append('date_from', params.date_from);
    if (params?.date_to) query.append('date_to', params.date_to);
    if (params?.ethiopian_year) query.append('ethiopian_year', String(params.ethiopian_year));
    if (params?.sort_by) query.append('sort_by', params.sort_by);
    if (params?.limit !== undefined) query.append('limit', String(params.limit));
    if (params?.offset !== undefined) query.append('offset', String(params.offset));
    const qs = query.toString();
    const res = await api.get<SearchResponse>(qs ? `/search?${qs}` : '/search');
    return res.data;
  },
  unified: async (q: string, folder_id?: string | null, limit: number = 20): Promise<UnifiedSearchResponse> => {
    let url = `/search/unified?q=${encodeURIComponent(q)}&limit=${limit}`;
    if (folder_id) {
      url += `&folder_id=${encodeURIComponent(folder_id)}`;
    }
    const res = await api.get<UnifiedSearchResponse>(url);
    return res.data;
  },
  autocomplete: async (q: string, limit: number = 8): Promise<SearchSuggestionItem[]> => {
    const res = await api.get<{ query: string; suggestions: SearchSuggestionItem[] }>(
      `/search/suggest?q=${encodeURIComponent(q)}&limit=${limit}`
    );
    return res.data.suggestions;
  },
  getStats: async (): Promise<SearchStatsResponse> => {
    const res = await api.get<SearchStatsResponse>('/search/stats');
    return res.data;
  },
  reindexFile: async (
    fileId: string,
    force: boolean = true
  ): Promise<{ status: string; file_id: string; word_count: number; character_count: number }> => {
    const res = await api.post<{ status: string; file_id: string; word_count: number; character_count: number }>(
      `/search/reindex/${fileId}?force=${force}`
    );
    return res.data;
  },
  reindexAll: async (force: boolean = false): Promise<ReindexResponse> => {
    const res = await api.post<ReindexResponse>(`/search/reindex?force=${force}`);
    return res.data;
  },
};

// -------------------------------------------------------------
// 8. Audit & Compliance API
// -------------------------------------------------------------
export interface AuditQueryParams {
  action?: string;
  target_type?: string;
  user_id?: string;
  severity?: string;
  status?: string;
  ip_address?: string;
  date_from?: string;
  date_to?: string;
  ethiopian_year?: number;
  search?: string;
  limit?: number;
  offset?: number;
}

function buildAuditQuery(params?: AuditQueryParams): URLSearchParams {
  const query = new URLSearchParams();
  if (params?.action) query.append('action', params.action);
  if (params?.target_type) query.append('target_type', params.target_type);
  if (params?.user_id) query.append('user_id', params.user_id);
  if (params?.severity) query.append('severity', params.severity);
  if (params?.status) query.append('status', params.status);
  if (params?.ip_address) query.append('ip_address', params.ip_address);
  if (params?.date_from) query.append('date_from', params.date_from);
  if (params?.date_to) query.append('date_to', params.date_to);
  if (params?.ethiopian_year) query.append('ethiopian_year', String(params.ethiopian_year));
  if (params?.search) query.append('search', params.search);
  if (params?.limit !== undefined) query.append('limit', String(params.limit));
  if (params?.offset !== undefined) query.append('offset', String(params.offset));
  return query;
}

async function downloadAuditExport(endpoint: string, fallbackName: string, params?: AuditQueryParams): Promise<void> {
  const query = buildAuditQuery(params);
  const qs = query.toString();
  const res = await api.get(qs ? `${endpoint}?${qs}` : endpoint, { responseType: 'blob' });
  const disp = (res.headers?.['content-disposition'] as string | undefined) || '';
  const match = disp.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackName;
  const url = window.URL.createObjectURL(new Blob([res.data]));
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export const auditApi = {
  listLogs: async (params?: AuditQueryParams): Promise<AuditLogQueryResponse> => {
    const query = buildAuditQuery(params);
    const qs = query.toString();
    const res = await api.get<AuditLogQueryResponse>(qs ? `/audit/logs?${qs}` : '/audit/logs');
    return res.data;
  },
  verifyLedger: async (): Promise<AuditLedgerVerification> => {
    const res = await api.get<AuditLedgerVerification>('/audit/integrity/verify');
    return res.data;
  },
  getSummary: async (): Promise<AuditDashboardSummary> => {
    const res = await api.get<AuditDashboardSummary>('/audit/dashboard/summary');
    return res.data;
  },
  getSystemHealth: async (): Promise<SystemHealthResponse> => {
    const res = await api.get<SystemHealthResponse>('/audit/system/health');
    return res.data;
  },
  getActions: async (): Promise<AuditActionItem[]> => {
    const res = await api.get<AuditActionItem[]>('/audit/actions');
    return res.data;
  },
  exportExcel: async (params?: Omit<AuditQueryParams, 'limit' | 'offset'>): Promise<void> => {
    await downloadAuditExport('/audit/export/excel', 'EthioOffice_Audit_Report.xlsx', params);
  },
  exportCsv: async (params?: Omit<AuditQueryParams, 'limit' | 'offset'>): Promise<void> => {
    await downloadAuditExport('/audit/export/csv', 'EthioOffice_Audit_Report.csv', params);
  },
};

// -------------------------------------------------------------
// 9. Euro-Office / ONLYOFFICE Collaborative Editor API
// -------------------------------------------------------------
export const wopiApi = {
  getEmbedUrl: async (fileId: string): Promise<{ file_id: string; wopi_src: string; access_token: string; iframe_url: string }> => {
    const res = await api.get<{ file_id: string; wopi_src: string; access_token: string; iframe_url: string }>(`/wopi/${fileId}/url`);
    return res.data;
  },
};

export const euroOfficeApi = {
  getHealth: async (): Promise<EuroOfficeHealthResponse> => {
    const res = await api.get<EuroOfficeHealthResponse>('/euro-office/health');
    return res.data;
  },
  getConfig: async (fileId: string, lang: string = 'en'): Promise<EuroOfficeConfigResponse> => {
    const res = await api.get<EuroOfficeConfigResponse>(`/euro-office/config/${fileId}?lang=${lang}`);
    return res.data;
  },
  getCoauthors: async (fileId: string): Promise<ActiveCoAuthorsResponse> => {
    const res = await api.get<ActiveCoAuthorsResponse>(`/euro-office/${fileId}/coauthors`);
    return res.data;
  },
  getSessions: async (fileId: string): Promise<EuroOfficeSessionHistoryResponse> => {
    const res = await api.get<EuroOfficeSessionHistoryResponse>(`/euro-office/${fileId}/sessions`);
    return res.data;
  },
  dispatchCommand: async (fileId: string, command: string, userdata?: string): Promise<{ error: number; message: string }> => {
    const res = await api.post<{ error: number; message: string }>('/euro-office/command', {
      file_id: fileId,
      command,
      userdata,
    });
    return res.data;
  },
  getTextContent: async (fileId: string): Promise<{ content: string; format: string }> => {
    const res = await api.get<{ content: string; format: string }>(`/euro-office/${fileId}/text-content`);
    return res.data;
  },
  saveText: async (fileId: string, content: string, changeSummary?: string, isAutoSave?: boolean): Promise<FileItem> => {
    const res = await api.post<FileItem>(`/euro-office/${fileId}/save-text`, {
      content,
      change_summary: changeSummary,
      is_auto_save: Boolean(isAutoSave),
    });
    return res.data;
  },
};

// -------------------------------------------------------------
// 10. Sharing & Collaboration API (Module 6)
// -------------------------------------------------------------
export const sharesApi = {
  listSharedWithMe: async (): Promise<FileItem[]> => {
    const res = await api.get<FileItem[]>('/shares/with-me');
    return res.data;
  },
  createShare: async (fileId: string, data: {
    target_user_id?: string;
    target_department_id?: string;
    permission: 'VIEWER' | 'EDITOR';
    expires_at?: string;
  }): Promise<ShareResponse> => {
    const res = await api.post<ShareResponse>(`/shares/file/${fileId}`, data);
    return res.data;
  },
  listShares: async (fileId: string): Promise<ShareResponse[]> => {
    const res = await api.get<ShareResponse[]>(`/shares/file/${fileId}`);
    return res.data;
  },
  revokeShare: async (shareId: string): Promise<{ message: string }> => {
    const res = await api.delete<{ message: string }>(`/shares/${shareId}`);
    return res.data;
  },
  createPublicLink: async (fileId: string, data: {
    access_type: 'VIEW_ONLY' | 'ALLOW_DOWNLOAD' | 'UPLOAD_DROPBOX';
    password?: string;
    expires_at?: string;
    max_downloads?: number;
  }): Promise<ShareLinkResponse> => {
    const res = await api.post<ShareLinkResponse>(`/shares/links/file/${fileId}`, data);
    return res.data;
  },
  listPublicLinks: async (fileId: string): Promise<ShareLinkResponse[]> => {
    const res = await api.get<ShareLinkResponse[]>(`/shares/links/file/${fileId}`);
    return res.data;
  },
  revokePublicLink: async (linkId: string): Promise<{ message: string }> => {
    const res = await api.delete<{ message: string }>(`/shares/links/${linkId}`);
    return res.data;
  },
};

// -------------------------------------------------------------
// 11. Public Unauthenticated Access API (Public Portals)
// -------------------------------------------------------------
export const publicApi = {
  getMetadata: async (token: string): Promise<PublicLinkMetadataResponse> => {
    const res = await api.get<PublicLinkMetadataResponse>(`/public/links/${token}`);
    return res.data;
  },
  verifyPassword: async (token: string, password: string): Promise<PublicLinkAccessSession> => {
    const res = await api.post<PublicLinkAccessSession>(`/public/links/${token}/verify`, { password });
    return res.data;
  },
  getDownloadUrl: (token: string, password?: string): string => {
    const base = `/api/v1/public/links/${token}/download`;
    return password ? `${base}?password=${encodeURIComponent(password)}` : base;
  },
  uploadToDropbox: async (token: string, file: File, password?: string): Promise<FileItem> => {
    const formData = new FormData();
    formData.append('file', file);
    if (password) formData.append('password', password);
    const res = await api.post<FileItem>(`/public/links/${token}/upload`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
};

// -------------------------------------------------------------
// 12. System Deployment & Topology Probe (Offline/On-Prem vs Cloud)
// -------------------------------------------------------------
export const systemApi = {
  getContext: async (): Promise<SystemContext> => {
    const res = await api.get<SystemContext>('/system/context');
    return res.data;
  },
};

// -------------------------------------------------------------
// 13. Organizational Departments, Organization & Licensing APIs
// -------------------------------------------------------------
export const departmentsApi = {
  list: async (): Promise<DepartmentItem[]> => {
    const res = await api.get<DepartmentItem[]>('/departments');
    return res.data;
  },
  create: async (payload: DepartmentCreatePayload): Promise<DepartmentItem> => {
    const res = await api.post<DepartmentItem>('/departments', payload);
    return res.data;
  },
  update: async (departmentId: string, payload: DepartmentUpdatePayload): Promise<DepartmentItem> => {
    const res = await api.patch<DepartmentItem>(`/departments/${departmentId}`, payload);
    return res.data;
  },
  listMembers: async (departmentId: string): Promise<DepartmentMemberItem[]> => {
    const res = await api.get<DepartmentMemberItem[]>(`/departments/${departmentId}/members`);
    return res.data;
  },
  assignMember: async (
    departmentId: string,
    payload: { user_id: string; is_lead: boolean }
  ): Promise<{ message: string }> => {
    const res = await api.post<{ message: string }>(`/departments/${departmentId}/members`, payload);
    return res.data;
  },
  removeMember: async (departmentId: string, userId: string): Promise<{ message: string }> => {
    const res = await api.delete<{ message: string }>(`/departments/${departmentId}/members/${userId}`);
    return res.data;
  },
};

export const organizationsApi = {
  getProfile: async (): Promise<OrganizationDetail> => {
    const res = await api.get<OrganizationDetail>('/organizations/profile');
    return res.data;
  },
  updateProfile: async (payload: OrganizationUpdatePayload): Promise<OrganizationDetail> => {
    const res = await api.patch<OrganizationDetail>('/organizations/profile', payload);
    return res.data;
  },
};

export const licensesApi = {
  getCurrent: async (): Promise<CurrentLicenseInfo> => {
    const res = await api.get<CurrentLicenseInfo>('/licenses/current');
    return res.data;
  },
  activate: async (license_key: string): Promise<CurrentLicenseInfo> => {
    const res = await api.post<CurrentLicenseInfo>('/licenses/activate', { license_key });
    return res.data;
  },
  getHistory: async (): Promise<LicenseHistoryItem[]> => {
    const res = await api.get<LicenseHistoryItem[]>('/licenses/history');
    return res.data;
  },
  generate: async (payload: LicenseGeneratePayload): Promise<LicenseGeneratedInfo> => {
    const res = await api.post<LicenseGeneratedInfo>('/licenses/generate', payload);
    return res.data;
  },
};

export const directoryApi = {
  getConfig: async (): Promise<DirectoryConfigInfo> => {
    const res = await api.get<DirectoryConfigInfo>('/directory/config');
    return res.data;
  },
  saveConfig: async (payload: DirectoryConfigUpsertPayload): Promise<DirectoryConfigInfo> => {
    const res = await api.put<DirectoryConfigInfo>('/directory/config', payload);
    return res.data;
  },
  testConnection: async (): Promise<DirectoryTestResult> => {
    const res = await api.post<DirectoryTestResult>('/directory/test-connection');
    return res.data;
  },
  runSync: async (dry_run: boolean = false): Promise<DirectorySyncResult> => {
    const res = await api.post<DirectorySyncResult>('/directory/sync', { dry_run });
    return res.data;
  },
};
