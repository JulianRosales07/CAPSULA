import { apiClient } from './client'

export type AuditSeverity = 'info' | 'warning' | 'critical'

export interface AuditLogUser {
  id?: string
  full_name?: string
  username?: string
  roles?: { name: string } | { name: string }[] | null
}

export interface AuditLogItem {
  id: string
  store_id: string | null
  entity_type: string
  entity_id: string
  action: string
  description: string | null
  metadata: Record<string, unknown> | null
  ip_address: string | null
  user_id: string | null
  actor_role: string | null
  severity: AuditSeverity
  created_at: string
  users?: AuditLogUser | null
}

export interface AuditSummary {
  todayTotal: number
  todayOperators: number
  todayCritical: number
  todayWarning: number
}

export interface AuditListResponse {
  items: AuditLogItem[]
  total: number
  page: number
  limit: number
  totalPages: number
  summary: AuditSummary
}

export interface AuditNotification {
  id: string
  store_id: string
  recipient_user_id: string
  audit_log_id: string
  actor_user_id: string | null
  actor_name: string
  actor_role: string
  entity_type: string
  entity_id: string
  action: string
  title: string
  message: string
  severity: AuditSeverity
  metadata: Record<string, unknown> | null
  is_read: boolean
  read_at: string | null
  created_at: string
}

export interface AuditNotificationsResponse {
  items: AuditNotification[]
  unreadCount: number
}

export interface AuditStoreUser {
  id: string
  fullName: string
  username: string
  isActive: boolean
  role: string
  isOperator: boolean
}

export interface AuditListFilters {
  entityType?: string
  action?: string
  userId?: string
  severity?: AuditSeverity | ''
  onlyOperators?: boolean
  search?: string
  from?: string
  to?: string
  page?: number
  limit?: number
}

export async function getAuditLogs(filters: AuditListFilters = {}): Promise<AuditListResponse> {
  const params: Record<string, string | number | boolean> = {}
  if (filters.entityType) params.entityType = filters.entityType
  if (filters.action) params.action = filters.action
  if (filters.userId) params.userId = filters.userId
  if (filters.severity) params.severity = filters.severity
  if (filters.onlyOperators) params.onlyOperators = 'true'
  if (filters.search?.trim()) params.search = filters.search.trim()
  if (filters.from) params.from = filters.from
  if (filters.to) params.to = filters.to
  if (filters.page) params.page = filters.page
  if (filters.limit) params.limit = filters.limit

  const { data } = await apiClient.get<{ success: boolean; data: AuditListResponse }>('/audit', {
    params,
  })
  return data.data
}

export async function getAuditStoreUsers(): Promise<AuditStoreUser[]> {
  const { data } = await apiClient.get<{ success: boolean; data: AuditStoreUser[] }>('/audit/users')
  return data.data ?? []
}

export async function getAuditNotifications(params?: {
  unreadOnly?: boolean
  severity?: AuditSeverity
  limit?: number
}): Promise<AuditNotificationsResponse> {
  const query: Record<string, string | number> = {}
  if (params?.unreadOnly) query.unreadOnly = 'true'
  if (params?.severity) query.severity = params.severity
  if (params?.limit) query.limit = params.limit

  const { data } = await apiClient.get<{ success: boolean; data: AuditNotificationsResponse }>(
    '/audit/notifications',
    { params: query },
  )
  return data.data
}

export async function getUnreadNotificationsCount(): Promise<number> {
  const { data } = await apiClient.get<{ success: boolean; data: { unreadCount: number } }>(
    '/audit/notifications/unread-count',
  )
  return data.data?.unreadCount ?? 0
}

export async function markNotificationAsRead(id: string): Promise<void> {
  await apiClient.patch(`/audit/notifications/${id}/read`, {})
}

export async function markAllNotificationsAsRead(): Promise<void> {
  await apiClient.patch('/audit/notifications/read-all', {})
}
