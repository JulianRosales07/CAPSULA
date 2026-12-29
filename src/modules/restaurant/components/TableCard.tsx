import type { RestaurantTableRecord } from '../../../services/api/restaurant'

function money(value: number) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value)
}

function elapsedMinutes(openedAt?: string | null): string | null {
  if (!openedAt) return null
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(openedAt).getTime()) / 60000))
  if (diffMin < 60) return `${diffMin} min`
  const hrs = Math.floor(diffMin / 60)
  const rem = diffMin % 60
  return `${hrs}h ${rem}m`
}

interface TableCardProps {
  table: RestaurantTableRecord
  isSelected: boolean
  onSelect: () => void
  onOpen: () => void
}

export function TableCard({ table, isSelected, onSelect, onOpen }: TableCardProps) {
  const order = table.activeOrder
  const isOccupied = table.status === 'OCCUPIED'
  const isBillRequested = table.status === 'BILL_REQUESTED'
  const isAvailable = table.status === 'AVAILABLE'

  const statusBarClass = isBillRequested
    ? 'bg-amber-500'
    : isOccupied
      ? 'bg-rose-500'
      : 'bg-emerald-500'

  const statusTextClass = isBillRequested
    ? 'text-amber-600 dark:text-amber-400'
    : isOccupied
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-emerald-600 dark:text-emerald-400'

  const statusLabel = isBillRequested
    ? 'Cuenta pedida'
    : isOccupied
      ? 'Ocupada'
      : 'Disponible'

  const elapsed = elapsedMinutes(order?.openedAt)
  const itemCount = order?.items.reduce((sum, it) => sum + it.quantity, 0) ?? 0
  const showChairs = table.zone !== 'Domicilios y Canales'

  return (
    <div className="relative flex flex-col items-center">
      {/* Contenedor compacto con siluetas de sillas alrededor */}
      <div className="relative w-full px-1.5 py-1.5">
        {showChairs && (
          <>
            {/* Silla superior */}
            <span className="pointer-events-none absolute left-1/2 top-0 h-1 w-7 -translate-x-1/2 rounded-full bg-slate-300/80 dark:bg-slate-700/80" />
            {/* Silla inferior */}
            <span className="pointer-events-none absolute bottom-0 left-1/2 h-1 w-7 -translate-x-1/2 rounded-full bg-slate-300/80 dark:bg-slate-700/80" />
            {/* Silla izquierda */}
            {table.capacity >= 4 && (
              <span className="pointer-events-none absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-full bg-slate-300/80 dark:bg-slate-700/80" />
            )}
            {/* Silla derecha */}
            {table.capacity >= 4 && (
              <span className="pointer-events-none absolute right-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-full bg-slate-300/80 dark:bg-slate-700/80" />
            )}
          </>
        )}

        <button
          type="button"
          onClick={onSelect}
          onDoubleClick={onOpen}
          className={`group relative flex min-h-[78px] w-full overflow-hidden rounded-xl border bg-white text-left transition-all duration-150 dark:bg-[#11192a] ${
            isSelected
              ? 'border-[#2b66ff] ring-2 ring-[#2b66ff]/30 shadow-md -translate-y-0.5'
              : 'border-slate-200/90 shadow-xs hover:border-slate-300 hover:shadow-sm dark:border-white/[0.08] dark:hover:border-white/20'
          }`}
        >
          {/* Barra lateral izquierda de estado */}
          <div className={`w-1.5 shrink-0 ${statusBarClass}`} />

          <div className="flex flex-1 flex-col justify-between px-2.5 py-2 min-w-0">
            {/* Arriba: Nombre y tiempo */}
            <div className="flex items-start justify-between gap-1">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold leading-tight text-slate-900 dark:text-white">
                  {table.name}
                </p>
                {order?.waiterName && (
                  <p className="truncate text-[10px] leading-tight text-slate-400 dark:text-slate-500 mt-0.5">
                    {order.waiterName}
                  </p>
                )}
              </div>
              {elapsed && (
                <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[9px] font-semibold text-slate-500 dark:bg-white/[0.06] dark:text-slate-400">
                  {elapsed}
                </span>
              )}
            </div>

            {/* Abajo: Estado + Total acumulado */}
            <div className="mt-1.5 flex items-end justify-between gap-1">
              <div className="min-w-0">
                <p className={`truncate text-[11px] font-semibold leading-tight ${statusTextClass}`}>
                  {statusLabel}
                </p>
                {!isAvailable && itemCount > 0 && (
                  <p className="text-[9px] leading-tight text-slate-400">
                    {itemCount} {itemCount === 1 ? 'ítem' : 'ítems'}
                  </p>
                )}
              </div>

              {order && order.subtotal > 0 && (
                <span
                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                    isBillRequested
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                  }`}
                >
                  {money(order.subtotal)}
                </span>
              )}
            </div>
          </div>
        </button>
      </div>
    </div>
  )
}
