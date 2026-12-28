import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  getAuditLogs,
  getAuditStoreUsers,
  type AuditLogItem,
  type AuditSeverity,
} from '../../../services/api/audit'
import { useAuditNotifications } from '../../../hooks/useAuditNotifications'
import {
  formatCurrencyCOP,
  formatDateTime,
  formatRelativeTime,
  getActionLabel,
  getEntityLabel,
  SEVERITY_META,
} from '../utils/auditFormatting'
import { SearchIcon, ShieldIcon } from '../../../components/icons'

const ENTITY_OPTIONS = [
  { value: '', label: 'Todos los módulos' },
  { value: 'sale', label: 'Ventas' },
  { value: 'sale_return', label: 'Devoluciones' },
  { value: 'cash_register', label: 'Caja' },
  { value: 'product', label: 'Inventario / Productos' },
  { value: 'purchase', label: 'Compras' },
  { value: 'court_reservation', label: 'Reservas' },
  { value: 'customer', label: 'Clientes' },
  { value: 'supplier', label: 'Proveedores' },
  { value: 'user', label: 'Usuarios' },
]

const SEVERITY_OPTIONS: Array<{ value: '' | AuditSeverity; label: string }> = [
  { value: '', label: 'Todas las prioridades' },
  { value: 'critical', label: '🚨 Crítico' },
  { value: 'warning', label: '⚠️ Alerta' },
  { value: 'info', label: 'ℹ️ Info' },
]

function resolveActorName(item: AuditLogItem): string {
  return item.users?.full_name || item.users?.username || 'Sistema'
}

function resolveActorRole(item: AuditLogItem): string {
  if (item.actor_role) return item.actor_role
  const roles = item.users?.roles
  if (!roles) return 'Usuario'
  return Array.isArray(roles) ? (roles[0]?.name ?? 'Usuario') : roles.name
}

function formatMetadataEntries(metadata: Record<string, unknown> | null): Array<{ label: string; value: string }> {
  if (!metadata || typeof metadata !== 'object') return []

  const labels: Record<string, string> = {
    total: 'Total',
    totalRefund: 'Total devuelto',
    openingAmount: 'Monto de apertura',
    closingAmount: 'Monto de cierre',
    expectedAmount: 'Monto esperado',
    difference: 'Diferencia en caja',
    salesTotal: 'Ventas del turno',
    salesCount: 'Cantidad de ventas',
    itemsCount: 'Productos afectados',
    isPending: 'Venta fiada (pendiente)',
    previousMethod: 'Método anterior',
    newMethod: 'Nuevo método',
    saleId: 'ID de venta',
    customerId: 'ID de cliente',
  }

  const currencyKeys = new Set([
    'total',
    'totalRefund',
    'openingAmount',
    'closingAmount',
    'expectedAmount',
    'difference',
    'salesTotal',
    'cogsTotal',
    'profitTotal',
  ])

  const entries: Array<{ label: string; value: string }> = []
  for (const [key, rawVal] of Object.entries(metadata)) {
    if (rawVal === null || rawVal === undefined || typeof rawVal === 'object') continue
    const label = labels[key] ?? key
    let value = String(rawVal)
    if (typeof rawVal === 'boolean') {
      value = rawVal ? 'Sí' : 'No'
    } else if (typeof rawVal === 'number' && currencyKeys.has(key)) {
      value = formatCurrencyCOP(rawVal)
    }
    entries.push({ label, value })
  }
  return entries
}

export function AuditPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const highlightedId = searchParams.get('highlight')

  const [onlyOperators, setOnlyOperators] = useState(true)
  const [userId, setUserId] = useState('')
  const [entityType, setEntityType] = useState('')
  const [severity, setSeverity] = useState<'' | AuditSeverity>('')
  const [search, setSearch] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [page, setPage] = useState(1)
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null)
  const [showRawJson, setShowRawJson] = useState(false)

  const { unreadCount, markAllAsRead, isMarkingAll } = useAuditNotifications()

  const { data: storeUsers = [] } = useQuery({
    queryKey: ['audit-store-users'],
    queryFn: getAuditStoreUsers,
  })

  const queryFilters = useMemo(
    () => ({
      onlyOperators,
      userId: userId || undefined,
      entityType: entityType || undefined,
      severity: severity || undefined,
      search: search.trim() || undefined,
      from: fromDate ? new Date(`${fromDate}T00:00:00`).toISOString() : undefined,
      to: toDate ? new Date(`${toDate}T23:59:59`).toISOString() : undefined,
      page,
      limit: 30,
    }),
    [onlyOperators, userId, entityType, severity, search, fromDate, toDate, page],
  )

  const {
    data: auditData,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['audit-logs', queryFilters],
    queryFn: () => getAuditLogs(queryFilters),
  })

  const items = auditData?.items ?? []
  const summary = auditData?.summary ?? {
    todayTotal: 0,
    todayOperators: 0,
    todayCritical: 0,
    todayWarning: 0,
  }
  const totalPages = auditData?.totalPages ?? 1
  const totalRecords = auditData?.total ?? 0

  const resetFilters = () => {
    setOnlyOperators(true)
    setUserId('')
    setEntityType('')
    setSeverity('')
    setSearch('')
    setFromDate('')
    setToDate('')
    setPage(1)
    if (highlightedId) {
      setSearchParams({})
    }
  }

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
            <ShieldIcon className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Auditoría y Actividad del Equipo
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Supervisa en tiempo real las acciones de tus cajeros y vendedores en el establecimiento.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={isMarkingAll}
              onClick={() => markAllAsRead()}
              className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300 transition disabled:opacity-50"
            >
              Marcar {unreadCount} notificaciones como leídas
            </button>
          )}
          <button
            type="button"
            onClick={() => refetch()}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition"
          >
            {isFetching ? 'Actualizando...' : 'Actualizar'}
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Acciones de cajeros hoy</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">{summary.todayOperators}</p>
          <p className="mt-1 text-[11px] text-slate-400">Total tienda hoy: {summary.todayTotal}</p>
        </div>

        <div className="rounded-2xl border border-rose-200/70 bg-rose-50/40 p-4 shadow-xs dark:border-rose-500/20 dark:bg-rose-500/5">
          <p className="text-xs font-medium text-rose-700 dark:text-rose-300">Eventos críticos hoy</p>
          <p className="mt-1.5 text-2xl font-bold text-rose-700 dark:text-rose-300">{summary.todayCritical}</p>
          <p className="mt-1 text-[11px] text-rose-600/80 dark:text-rose-400/80">
            Devoluciones, descuadres, eliminaciones
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200/70 bg-amber-50/40 p-4 shadow-xs dark:border-amber-500/20 dark:bg-amber-500/5">
          <p className="text-xs font-medium text-amber-800 dark:text-amber-300">Alertas hoy</p>
          <p className="mt-1.5 text-2xl font-bold text-amber-800 dark:text-amber-300">{summary.todayWarning}</p>
          <p className="mt-1 text-[11px] text-amber-700/80 dark:text-amber-400/80">
            Cierres de caja, ajustes, fiados
          </p>
        </div>

        <div className="rounded-2xl border border-blue-200/70 bg-blue-50/40 p-4 shadow-xs dark:border-blue-500/20 dark:bg-blue-500/5">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-300">Notificaciones sin leer</p>
          <p className="mt-1.5 text-2xl font-bold text-blue-700 dark:text-blue-300">{unreadCount}</p>
          <p className="mt-1 text-[11px] text-blue-600/80 dark:text-blue-400/80">
            Actualización en tiempo real activa
          </p>
        </div>
      </div>

      {/* Barra de filtros */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/70 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Switch rápido: Solo cajeros vs Toda la tienda */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setOnlyOperators(true)
                setPage(1)
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                onlyOperators
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
              }`}
            >
              Solo cajeros / vendedores
            </button>
            <button
              type="button"
              onClick={() => {
                setOnlyOperators(false)
                setPage(1)
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                !onlyOperators
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
              }`}
            >
              Toda la tienda
            </button>
          </div>

          <button
            type="button"
            onClick={resetFilters}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            Limpiar filtros
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          {/* Búsqueda */}
          <div className="relative lg:col-span-2">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Buscar por descripción o acción..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:focus:bg-slate-800"
            />
          </div>

          {/* Usuario */}
          <select
            value={userId}
            onChange={(e) => {
              setUserId(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:focus:bg-slate-800"
          >
            <option value="">Todos los usuarios</option>
            {storeUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName} ({u.role})
              </option>
            ))}
          </select>

          {/* Módulo */}
          <select
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:focus:bg-slate-800"
          >
            {ENTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {/* Prioridad */}
          <select
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value as '' | AuditSeverity)
              setPage(1)
            }}
            className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:focus:bg-slate-800"
          >
            {SEVERITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {/* Fecha desde / hasta */}
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value)
                setPage(1)
              }}
              title="Desde"
              className="w-1/2 rounded-xl border border-slate-200 bg-slate-50/60 px-2 py-2 text-[11px] text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:focus:bg-slate-800"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value)
                setPage(1)
              }}
              title="Hasta"
              className="w-1/2 rounded-xl border border-slate-200 bg-slate-50/60 px-2 py-2 text-[11px] text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:focus:bg-slate-800"
            />
          </div>
        </div>
      </div>

      {/* Tabla de registros */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Encargado</th>
                <th className="px-4 py-3">Prioridad</th>
                <th className="px-4 py-3">Módulo</th>
                <th className="px-4 py-3">Acción y Detalle</th>
                <th className="px-4 py-3 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                    Cargando registros de auditoría...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-slate-500 dark:text-slate-400">
                    No se encontraron registros con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const sev = SEVERITY_META[item.severity] ?? SEVERITY_META.info
                  const isHighlighted = highlightedId === item.id

                  return (
                    <tr
                      key={item.id}
                      className={`transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                        isHighlighted ? 'bg-blue-50/70 dark:bg-blue-500/10' : ''
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {formatRelativeTime(item.created_at)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {formatDateTime(item.created_at)}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800 dark:text-white">
                          {resolveActorName(item)}
                        </div>
                        <span className="mt-0.5 inline-block rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {resolveActorRole(item)}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${sev.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${sev.dotClass}`} />
                          {sev.label}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {getEntityLabel(item.entity_type)}
                        </span>
                      </td>

                      <td className="px-4 py-3 max-w-md">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">
                          {getActionLabel(item.action)}
                        </div>
                        {item.description && (
                          <p className="mt-0.5 line-clamp-2 text-slate-500 dark:text-slate-400">
                            {item.description}
                          </p>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedLog(item)
                            setShowRawJson(false)
                          }}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 transition"
                        >
                          Ver
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>
            Mostrando <strong>{items.length}</strong> de <strong>{totalRecords}</strong> registros
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              Anterior
            </button>
            <span>
              Página {page} de {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              Siguiente
            </button>
          </div>
        </div>
      </div>

      {/* Modal de detalle */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setSelectedLog(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      (SEVERITY_META[selectedLog.severity] ?? SEVERITY_META.info).badgeClass
                    }`}
                  >
                    {(SEVERITY_META[selectedLog.severity] ?? SEVERITY_META.info).label}
                  </span>
                  <span className="text-xs text-slate-400">
                    {formatDateTime(selectedLog.created_at)}
                  </span>
                </div>
                <h2 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                  {getActionLabel(selectedLog.action)}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded-lg px-2 py-1 text-sm font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            {selectedLog.description && (
              <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                {selectedLog.description}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[11px] text-slate-400">Responsable</span>
                <p className="font-semibold text-slate-800 dark:text-white">
                  {resolveActorName(selectedLog)}
                </p>
                <p className="text-[11px] text-slate-500">{resolveActorRole(selectedLog)}</p>
              </div>
              <div>
                <span className="text-[11px] text-slate-400">Módulo / Entidad</span>
                <p className="font-semibold text-slate-800 dark:text-white">
                  {getEntityLabel(selectedLog.entity_type)}
                </p>
                <p className="truncate font-mono text-[11px] text-slate-500">
                  ID: {selectedLog.entity_id}
                </p>
              </div>
              {selectedLog.ip_address && (
                <div className="col-span-2">
                  <span className="text-[11px] text-slate-400">Dirección IP</span>
                  <p className="font-mono text-xs text-slate-700 dark:text-slate-300">
                    {selectedLog.ip_address}
                  </p>
                </div>
              )}
            </div>

            {selectedLog.metadata && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Datos adicionales
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowRawJson((v) => !v)}
                    className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {showRawJson ? 'Ver resumen' : 'Ver JSON técnico'}
                  </button>
                </div>

                {showRawJson ? (
                  <pre className="max-h-52 overflow-auto rounded-xl bg-slate-950 p-3 text-[11px] text-slate-200">
                    {JSON.stringify(selectedLog.metadata, null, 2)}
                  </pre>
                ) : (
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                    {formatMetadataEntries(selectedLog.metadata).length > 0 ? (
                      formatMetadataEntries(selectedLog.metadata).map((entry) => (
                        <div key={entry.label} className="text-xs">
                          <span className="text-[10px] text-slate-400">{entry.label}</span>
                          <p className="font-semibold text-slate-800 dark:text-slate-100">
                            {entry.value}
                          </p>
                        </div>
                      ))
                    ) : (
                      <p className="col-span-2 text-xs text-slate-400">
                        Sin campos simples adicionales (usa "Ver JSON técnico").
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
