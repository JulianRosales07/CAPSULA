import type { AuditSeverity } from '../../../services/api/audit'

export const ENTITY_LABELS: Record<string, string> = {
  sale: 'Ventas',
  sale_return: 'Devoluciones',
  cash_register: 'Caja',
  product: 'Inventario',
  inventory: 'Inventario',
  purchase: 'Compras',
  customer: 'Clientes',
  supplier: 'Proveedores',
  user: 'Usuarios',
  court_reservation: 'Reservas',
  reservation: 'Reservas',
  reservation_advance: 'Abonos de Reserva',
}

export const ACTION_LABELS: Record<string, string> = {
  'sale.created': 'Venta registrada',
  'sale.paid': 'Pago de fiado',
  'sale_return.created': 'Devolución de venta',
  'cash_register.opened': 'Apertura de caja',
  'cash_register.closed': 'Cierre de caja',
  'product.created': 'Producto creado',
  'product.updated': 'Producto modificado',
  'product.stock_adjusted': 'Ajuste de stock',
  'product.deleted': 'Producto eliminado',
  'inventory.wiped': 'Reinicio de inventario',
  'purchase.created': 'Compra registrada',
  'purchase.updated': 'Compra modificada',
  'purchase.payment_registered': 'Pago a proveedor',
  'customer.created': 'Cliente creado',
  'customer.updated': 'Cliente actualizado',
  'supplier.created': 'Proveedor creado',
  'supplier.updated': 'Proveedor actualizado',
  'user.created': 'Usuario creado',
  'user.updated': 'Usuario actualizado',
  'user.deleted': 'Usuario eliminado',
  CREATE: 'Creación',
  UPDATE: 'Actualización',
  CANCEL: 'Cancelación',
  DELETE: 'Eliminación',
}

export const SEVERITY_META: Record<
  AuditSeverity,
  {
    label: string
    badgeClass: string
    dotClass: string
    borderClass: string
    emoji: string
  }
> = {
  critical: {
    label: 'Crítico',
    badgeClass: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
    dotClass: 'bg-rose-500',
    borderClass: 'border-l-rose-500',
    emoji: '🚨',
  },
  warning: {
    label: 'Alerta',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    dotClass: 'bg-amber-500',
    borderClass: 'border-l-amber-500',
    emoji: '⚠️',
  },
  info: {
    label: 'Info',
    badgeClass: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
    dotClass: 'bg-blue-500',
    borderClass: 'border-l-blue-500',
    emoji: 'ℹ️',
  },
}

export function getEntityLabel(entityType: string): string {
  return ENTITY_LABELS[entityType] ?? entityType
}

export function getActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action
}

export function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate)
  const diffMs = Date.now() - date.getTime()
  const diffSec = Math.max(0, Math.floor(diffMs / 1000))

  if (diffSec < 60) return 'Hace un momento'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `Hace ${diffMin} min`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `Hace ${diffHr} h`
  const diffDays = Math.floor(diffHr / 24)
  if (diffDays === 1) return 'Ayer'
  if (diffDays < 7) return `Hace ${diffDays} días`

  return date.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function formatDateTime(isoDate: string): string {
  return new Date(isoDate).toLocaleString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatCurrencyCOP(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value)
}
