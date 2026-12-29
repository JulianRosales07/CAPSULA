import { apiClient } from './client'

export type TableStatus = 'AVAILABLE' | 'OCCUPIED' | 'BILL_REQUESTED'

export interface RestaurantOrderItem {
  productId: string
  sku: string
  name: string
  price: number
  originalPrice?: number
  quantity: number
  stock: number
  unitFactor: number
  unitLabel: string
  productUnitId: string | null
  note?: string
}

export interface RestaurantOrderRecord {
  id: string
  storeId: string
  tableId: string
  waiterUserId: string | null
  waiterName: string | null
  customerId: string | null
  customerName: string | null
  notes: string | null
  status: 'OPEN' | 'BILL_REQUESTED' | 'PAID' | 'CANCELLED'
  items: RestaurantOrderItem[]
  subtotal: number
  saleId: string | null
  openedAt: string
  closedAt: string | null
}

export interface RestaurantTableRecord {
  id: string
  storeId: string
  name: string
  zone: string
  capacity: number
  sortOrder: number
  status: TableStatus
  isActive: boolean
  activeOrder: RestaurantOrderRecord | null
}

export async function listRestaurantTables(): Promise<RestaurantTableRecord[]> {
  const { data } = await apiClient.get<{ success: boolean; data: RestaurantTableRecord[] }>(
    '/restaurant/tables',
  )
  return data.data ?? []
}

export async function createRestaurantTable(payload: {
  name: string
  zone: string
  capacity?: number
  sortOrder?: number
}): Promise<RestaurantTableRecord> {
  const { data } = await apiClient.post<{ success: boolean; data: RestaurantTableRecord }>(
    '/restaurant/tables',
    payload,
  )
  return data.data
}

export async function updateRestaurantTable(
  id: string,
  payload: { name?: string; zone?: string; capacity?: number; sortOrder?: number },
): Promise<RestaurantTableRecord> {
  const { data } = await apiClient.put<{ success: boolean; data: RestaurantTableRecord }>(
    `/restaurant/tables/${id}`,
    payload,
  )
  return data.data
}

export async function deleteRestaurantTable(id: string): Promise<void> {
  await apiClient.delete(`/restaurant/tables/${id}`)
}

export async function upsertTableOrder(
  tableId: string,
  payload: {
    items: RestaurantOrderItem[]
    customerId?: string | null
    customerName?: string | null
    notes?: string | null
    status?: 'OPEN' | 'BILL_REQUESTED'
  },
): Promise<{ tableId: string; status: TableStatus; order: RestaurantOrderRecord | null }> {
  const { data } = await apiClient.put<{
    success: boolean
    data: { tableId: string; status: TableStatus; order: RestaurantOrderRecord | null }
  }>(`/restaurant/tables/${tableId}/order`, payload)
  return data.data
}

export async function closeTableOrder(
  tableId: string,
  payload: { saleId?: string | null; cancel?: boolean },
): Promise<void> {
  await apiClient.post(`/restaurant/tables/${tableId}/close`, payload)
}
