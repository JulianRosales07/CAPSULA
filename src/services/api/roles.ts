import { apiClient } from './client'

export interface PermissionActionDef {
  action: string
  label: string
  sensitive?: boolean
}

export interface PermissionModuleDef {
  module: string
  label: string
  description: string
  actions: PermissionActionDef[]
}

export interface RoleWithPermissions {
  id: string
  name: string
  code: string | null
  description: string | null
  storeId: string | null
  isSystem: boolean
  permissions: Record<string, boolean>
}

export async function getPermissionsCatalog(): Promise<PermissionModuleDef[]> {
  const { data } = await apiClient.get<{ success: boolean; data: PermissionModuleDef[] }>(
    '/roles/catalog',
  )
  return data.data ?? []
}

export async function getMyPermissions(): Promise<Record<string, boolean>> {
  const { data } = await apiClient.get<{ success: boolean; data: Record<string, boolean> }>(
    '/roles/my-permissions',
  )
  return data.data ?? {}
}

export async function listRolesWithPermissions(): Promise<RoleWithPermissions[]> {
  const { data } = await apiClient.get<{ success: boolean; data: RoleWithPermissions[] }>('/roles')
  return data.data ?? []
}

export async function createCustomRole(payload: {
  name: string
  description?: string
  permissions: Record<string, boolean>
  reason?: string
}): Promise<RoleWithPermissions> {
  const { data } = await apiClient.post<{ success: boolean; data: RoleWithPermissions }>(
    '/roles',
    payload,
  )
  return data.data
}

export async function updateRolePermissions(
  id: string,
  payload: {
    name?: string
    description?: string
    permissions: Record<string, boolean>
    reason?: string
  },
): Promise<void> {
  await apiClient.put(`/roles/${id}`, payload)
}

export async function deleteCustomRole(id: string): Promise<void> {
  await apiClient.delete(`/roles/${id}`)
}
