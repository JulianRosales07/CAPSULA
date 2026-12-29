import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useReactToPrint } from 'react-to-print'
import toast from 'react-hot-toast'
import {
  closeTableOrder,
  listRestaurantTables,
  upsertTableOrder,
  type RestaurantTableRecord,
} from '../../../services/api/restaurant'
import { getCurrentCashRegister } from '../../../services/api/cash-registers'
import { useReceiptConfig } from '../../../hooks/useReceiptConfig'
import { useUiStore } from '../../../store/ui-store'
import { isAdminUser } from '../../../shared/utils/permissions'
import { TableCard } from '../components/TableCard'
import { TableManagerModal } from '../components/TableManagerModal'
import { TableOrderView } from '../components/TableOrderView'
import { KitchenTicket } from '../components/KitchenTicket'

function money(value: number) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value)
}

export function RestaurantPosPage() {
  const queryClient = useQueryClient()
  const user = useUiStore((s) => s.user)
  const isAdmin = isAdminUser(user)
  const receiptConfig = useReceiptConfig()
  const floorComandaRef = useRef<HTMLDivElement>(null)
  const [comandaTable, setComandaTable] = useState<RestaurantTableRecord | null>(null)

  const handlePrintFloorComanda = useReactToPrint({
    contentRef: floorComandaRef,
    documentTitle: `Comanda-${comandaTable?.name || 'Cocina'}`,
  })

  const [selectedZone, setSelectedZone] = useState<string>('ALL')
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null)
  const [activeOrderMode, setActiveOrderMode] = useState<
    { type: 'TABLE'; table: RestaurantTableRecord } | { type: 'QUICK' } | null
  >(null)
  const [showTableManager, setShowTableManager] = useState(false)

  const tablesQuery = useQuery({
    queryKey: ['restaurant-tables'],
    queryFn: listRestaurantTables,
    refetchInterval: 15000,
  })

  const cashRegisterQuery = useQuery({
    queryKey: ['cash-register-current'],
    queryFn: getCurrentCashRegister,
    refetchInterval: 30000,
  })
  const isRegisterOpen = Boolean(cashRegisterQuery.data)

  const tables = tablesQuery.data ?? []

  const zones = useMemo(() => {
    const ordered: string[] = []
    for (const t of tables) {
      if (!ordered.includes(t.zone)) ordered.push(t.zone)
    }
    return ordered
  }, [tables])

  const groupedByZone = useMemo(() => {
    const filtered = selectedZone === 'ALL' ? tables : tables.filter((t) => t.zone === selectedZone)
    const map = new Map<string, RestaurantTableRecord[]>()
    for (const t of filtered) {
      const list = map.get(t.zone) ?? []
      list.push(t)
      map.set(t.zone, list)
    }
    return Array.from(map.entries())
  }, [tables, selectedZone])

  const stats = useMemo(() => {
    const occupied = tables.filter((t) => t.status !== 'AVAILABLE').length
    const activeTotal = tables.reduce((sum, t) => sum + (t.activeOrder?.subtotal ?? 0), 0)
    return { occupied, total: tables.length, activeTotal }
  }, [tables])

  const selectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) ?? null,
    [tables, selectedTableId],
  )

  const markBillMutation = useMutation({
    mutationFn: (table: RestaurantTableRecord) =>
      upsertTableOrder(table.id, {
        items: table.activeOrder?.items ?? [],
        customerId: table.activeOrder?.customerId ?? null,
        customerName: table.activeOrder?.customerName ?? null,
        status: 'BILL_REQUESTED',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['restaurant-tables'] })
      toast.success('Mesa marcada como "Cuenta pedida"')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error actualizando mesa'),
  })

  const cancelOrderMutation = useMutation({
    mutationFn: (tableId: string) => closeTableOrder(tableId, { cancel: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['restaurant-tables'] })
      toast.success('Pedido cancelado y mesa liberada')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error liberando mesa'),
  })

  // Si estamos editando/cobrando una mesa o venta rápida, mostrar TableOrderView
  if (activeOrderMode) {
    return (
      <TableOrderView
        table={activeOrderMode.type === 'TABLE' ? activeOrderMode.table : null}
        isRegisterOpen={isRegisterOpen}
        onBack={() => setActiveOrderMode(null)}
      />
    )
  }

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-slate-50/70 text-slate-900 dark:bg-[#080c14] dark:text-white">
      {/* ===== Cabecera Salón y Mesas (Opción 2) ===== */}
      <div className="shrink-0 border-b border-slate-200/80 bg-white px-4 py-3 dark:border-white/[0.08] dark:bg-[#101726]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Salón y Mesas
            </h1>

            {/* Pestañas de zonas */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/[0.05]">
              <button
                type="button"
                onClick={() => setSelectedZone('ALL')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  selectedZone === 'ALL'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2b66ff] dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Todas
              </button>
              {zones.map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setSelectedZone(z)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    selectedZone === z
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2b66ff] dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {z}
                </button>
              ))}
            </div>
          </div>

          {/* KPIs + Acciones */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              {stats.occupied}/{stats.total} Ocupadas
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold tabular-nums text-[#2b66ff] dark:bg-blue-500/15 dark:text-blue-300">
              En curso: {money(stats.activeTotal)}
            </span>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowTableManager(true)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-white/10"
              >
                ⚙️ Mesas
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveOrderMode({ type: 'QUICK' })}
              className="rounded-xl bg-[#2b66ff] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
            >
              + Venta rápida
            </button>
          </div>
        </div>
      </div>

      {/* Alerta si caja está cerrada */}
      {!cashRegisterQuery.isLoading && !isRegisterOpen && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs sm:text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          <span>⚠️ La caja está cerrada. Puedes tomar pedidos, pero debes abrirla para cobrar.</span>
          <Link
            to="/caja"
            className="shrink-0 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Abrir caja
          </Link>
        </div>
      )}

      {/* ===== Mapa de Salón Completo por Zonas ===== */}
      <div className="flex-1 overflow-y-auto px-4 py-3.5 pb-24 space-y-4">
        {tablesQuery.isLoading ? (
          <div className="py-16 text-center text-sm text-slate-400">Cargando mapa de mesas...</div>
        ) : groupedByZone.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-400">
            No hay mesas configuradas en esta zona.
          </div>
        ) : (
          groupedByZone.map(([zoneName, zoneTables]) => (
            <section key={zoneName} className="space-y-1.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {zoneName}
                </h2>
                <span className="text-[11px] text-slate-400">
                  {zoneTables.filter((t) => t.status === 'AVAILABLE').length} disponibles de {zoneTables.length}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8">
                {zoneTables.map((table) => (
                  <TableCard
                    key={table.id}
                    table={table}
                    isSelected={selectedTableId === table.id}
                    onSelect={() => setSelectedTableId(table.id)}
                    onOpen={() => setActiveOrderMode({ type: 'TABLE', table })}
                  />
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      {/* ===== Barra inferior flotante de acciones sobre mesa seleccionada (Opción 2) ===== */}
      {selectedTable && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
          <div className="pointer-events-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/95 px-4 py-3 shadow-2xl backdrop-blur-md dark:border-white/10 dark:bg-[#101726]/95">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`h-3 w-3 shrink-0 rounded-full ${
                  selectedTable.status === 'BILL_REQUESTED'
                    ? 'bg-amber-500'
                    : selectedTable.status === 'OCCUPIED'
                      ? 'bg-rose-500'
                      : 'bg-emerald-500'
                }`}
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {selectedTable.name}
                  {selectedTable.activeOrder && (
                    <span className="ml-2 text-[#2b66ff] dark:text-blue-400 tabular-nums">
                      {money(selectedTable.activeOrder.subtotal)}
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedTable.activeOrder
                    ? `${selectedTable.activeOrder.items.reduce((s, i) => s + i.quantity, 0)} productos · ${selectedTable.activeOrder.waiterName || 'Pedido activo'}`
                    : `${selectedTable.zone} · Disponible para abrir pedido`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveOrderMode({ type: 'TABLE', table: selectedTable })}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.06] dark:text-white dark:hover:bg-white/10"
              >
                {selectedTable.activeOrder ? 'Ver / Editar Pedido' : '+ Abrir Pedido'}
              </button>

              {selectedTable.activeOrder && (
                <>
                  <button
                    type="button"
                    onClick={() => setComandaTable(selectedTable)}
                    className="rounded-xl border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-800 transition hover:bg-orange-100 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300"
                  >
                    🍳 Comanda
                  </button>
                  <button
                    type="button"
                    disabled={markBillMutation.isPending}
                    onClick={() => markBillMutation.mutate(selectedTable)}
                    className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
                  >
                    Pedir Cuenta
                  </button>
                  <button
                    type="button"
                    disabled={cancelOrderMutation.isPending}
                    onClick={() => {
                      if (window.confirm(`¿Cancelar el pedido de ${selectedTable.name} y liberar la mesa?`)) {
                        cancelOrderMutation.mutate(selectedTable.id)
                      }
                    }}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400"
                  >
                    Liberar
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveOrderMode({ type: 'TABLE', table: selectedTable })}
                    className="rounded-xl bg-[#2b66ff] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700"
                  >
                    Cobrar Mesa
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal rápido de Comanda desde el mapa de mesas */}
      {comandaTable && comandaTable.activeOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setComandaTable(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  🍳 Comanda · {comandaTable.name}
                </h2>
                <p className="text-xs text-slate-400">Ticket de cocina sin precios</p>
              </div>
              <button
                type="button"
                onClick={() => setComandaTable(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="mb-4 flex-1 overflow-auto rounded-xl bg-slate-100 p-3 flex justify-center dark:bg-slate-800">
              <KitchenTicket
                ref={floorComandaRef}
                storeName={receiptConfig.storeName || user?.storeName || undefined}
                tableName={comandaTable.name}
                zoneName={comandaTable.zone}
                waiterName={comandaTable.activeOrder.waiterName || user?.fullName}
                customerName={comandaTable.activeOrder.customerName || undefined}
                orderNumber={comandaTable.activeOrder.id}
                items={comandaTable.activeOrder.items.map((it) => ({
                  name: it.name,
                  quantity: it.quantity,
                  unitLabel: it.unitLabel,
                  note: it.note,
                }))}
                config={receiptConfig}
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setComandaTable(null)}
                className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => handlePrintFloorComanda()}
                className="flex-1 rounded-xl bg-orange-600 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                🖨️ Imprimir Comanda
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de gestión de mesas (solo admin) */}
      <TableManagerModal
        open={showTableManager}
        tables={tables}
        onClose={() => setShowTableManager(false)}
      />
    </div>
  )
}
