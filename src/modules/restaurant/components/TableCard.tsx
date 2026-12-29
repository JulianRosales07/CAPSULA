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
      {/* Contenedor con siluetas de sillas alrededor (estilo Opción 2 Restobar) */}
      <div className="relative w-full px-2.5 py-2">
        {showChairs && (
          <>
            {/* Silla superior */}
            <span className="pointer-events-none absolute left-1/2 top-0.5 h-1.5 w-10 -translate-x-1/2 rounded-full bg-slate-300/80 dark:bg-slate-700/80" />
            {/* Silla inferior */}
            <span className="pointer-events-none absolute bottom-0.5 left-1/2 h-1.5 w-10 -translate-x-1/2 rounded-full bg-slate-300/80 dark:bg-slate-700/80" />
            {/* Silla izquierda */}
            {table.capacity >= 4 && (
              <span className="pointer-events-none absolute left-1 top-1/2 h-9 w-1.5 -translate-y-1/2 rounded-full bg-slate-300/80 dark:bg-slate-700/80" />
            )}
            {/* Silla derecha */}
            {table.capacity >= 4 && (
              <span className="pointer-events-none absolute right-1 top-1/2 h-9 w-1.5 -translate-y-1/2 rounded-full bg-slate-300/80 dark:bg-slate-700/80" />
            )}
          </>
        )}

        <button
          type="button"
          onClick={onSelect}
          onDoubleClick={onOpen}
          className={`group relative flex min-h-[118px] w-full overflow-hidden rounded-2xl border bg-white text-left transition-all duration-150 dark:bg-[#11192a] ${
            isSelected
              ? 'border-[#2b66ff] ring-2 ring-[#2b66ff]/30 shadow-md -translate-y-0.5'
              : 'border-slate-200/90 shadow-xs hover:border-slate-300 hover:shadow-md dark:border-white/[0.08] dark:hover:border-white/20'
          }`}
        >
          {/* Barra lateral izquierda de estado */}
          <div className={`w-2 shrink-0 ${statusBarClass}`} />

          <div className="flex flex-1 flex-col justify-between p-3 min-w-0">
            {/* Arriba: Nombre y tiempo */}
            <div className="flex items-start justify-between gap-1.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {table.name}
                </p>
                {order?.waiterName && (
                  <p className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                    {order.waiterName}
                  </p>
                )}
              </div>
              {elapsed && (
                <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/[0.06] dark:text-slate-400">
                  {elapsed}
                </span>
              )}
            </div>

            {/* Abajo: Estado + Total acumulado */}
            <div className="mt-3 flex items-end justify-between gap-2">
              <div>
                <p className={`text-xs font-semibold ${statusTextClass}`}>{statusLabel}</p>
                {!isAvailable && itemCount > 0 && (
                  <p className="text-[10px] text-slate-400">
                    {itemCount} {itemCount === 1 ? 'ítem' : 'ítems'}
                  </p>
                )}
              </div>

              {order && order.subtotal > 0 && (
                <span
                  className={`rounded-lg px-2 py-0.5 text-xs font-bold tabular-nums ${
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
