import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  createExpense,
  deleteExpense,
  listExpenses,
  listExpenseTypes,
  updateExpense,
  type ExpenseRecord,
} from '../../../services/api/accounting'
import { listSuppliers } from '../../../services/api/suppliers'
import { listCashRegisterHistory } from '../../../services/api/cash-registers'
import { AccountingTable, type AccountingColumn } from './AccountingTable'
import { formatShortDate, moneyCOP } from '../utils/accountingExport'

const PAYMENT_OPTIONS = [
  { value: 'CASH', label: 'Efectivo' },
  { value: 'TRANSFER', label: 'Transferencia' },
  { value: 'CARD', label: 'Tarjeta' },
  { value: 'OTHER', label: 'Otro' },
]

export function ExpensesTab() {
  const queryClient = useQueryClient()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [expenseTypeId, setExpenseTypeId] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [cashRegisterId, setCashRegisterId] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<ExpenseRecord | null>(null)
  const [historyExpense, setHistoryExpense] = useState<ExpenseRecord | null>(null)

  const [form, setForm] = useState({
    expenseDate: new Date().toISOString().slice(0, 10),
    receiptNumber: '',
    expenseTypeId: '',
    supplierId: '',
    invoiceNumber: '',
    paymentMethod: 'CASH',
    concept: '',
    subtotal: '',
    taxAmount: '0',
    deductFromCashRegister: true,
    cashRegisterId: '',
    notes: '',
  })

  const expenseTypesQuery = useQuery({ queryKey: ['expense-types'], queryFn: listExpenseTypes })
  const suppliersQuery = useQuery({ queryKey: ['suppliers'], queryFn: listSuppliers })
  const registersQuery = useQuery({ queryKey: ['cash-register-history'], queryFn: listCashRegisterHistory })

  const expensesQuery = useQuery({
    queryKey: ['accounting-expenses', { from, to, expenseTypeId, supplierId, cashRegisterId }],
    queryFn: () =>
      listExpenses({
        from: from || undefined,
        to: to || undefined,
        expenseTypeId: expenseTypeId || undefined,
        supplierId: supplierId || undefined,
        cashRegisterId: cashRegisterId || undefined,
      }),
  })

  const saveMutation = useMutation({
    mutationFn: async () => {
      const subtotal = Number(form.subtotal || 0)
      const taxAmount = Number(form.taxAmount || 0)
      const payload = {
        expenseDate: form.expenseDate,
        receiptNumber: form.receiptNumber || undefined,
        expenseTypeId: form.expenseTypeId || null,
        supplierId: form.supplierId || null,
        invoiceNumber: form.invoiceNumber || undefined,
        paymentMethod: form.paymentMethod,
        concept: form.concept.trim(),
        subtotal,
        taxAmount,
        total: subtotal + taxAmount,
        deductFromCashRegister: form.deductFromCashRegister,
        cashRegisterId: form.deductFromCashRegister ? form.cashRegisterId || null : null,
        notes: form.notes || undefined,
      }
      if (editing) return updateExpense(editing.id, payload)
      return createExpense(payload)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounting-expenses'] })
      toast.success(editing ? 'Gasto actualizado' : 'Gasto registrado')
      setModalOpen(false)
      setEditing(null)
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al guardar gasto'),
  })

  const deleteMutation = useMutation({
    mutationFn: deleteExpense,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounting-expenses'] })
      toast.success('Gasto eliminado')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al eliminar gasto'),
  })

  const openCreate = () => {
    setEditing(null)
    setForm({
      expenseDate: new Date().toISOString().slice(0, 10),
      receiptNumber: '',
      expenseTypeId: expenseTypesQuery.data?.[0]?.id ?? '',
      supplierId: '',
      invoiceNumber: '',
      paymentMethod: 'CASH',
      concept: '',
      subtotal: '',
      taxAmount: '0',
      deductFromCashRegister: true,
      cashRegisterId: '',
      notes: '',
    })
    setModalOpen(true)
  }

  const openEdit = (row: ExpenseRecord) => {
    setEditing(row)
    setForm({
      expenseDate: row.expenseDate,
      receiptNumber: row.receiptNumber,
      expenseTypeId: row.expenseTypeId ?? '',
      supplierId: row.supplierId ?? '',
      invoiceNumber: row.invoiceNumber,
      paymentMethod: row.paymentMethod,
      concept: row.concept,
      subtotal: String(row.subtotal),
      taxAmount: String(row.taxAmount),
      deductFromCashRegister: row.deductFromCashRegister,
      cashRegisterId: row.cashRegisterId ?? '',
      notes: row.notes,
    })
    setModalOpen(true)
  }

  const columns = useMemo<AccountingColumn<ExpenseRecord>[]>(
    () => [
      { key: 'expenseDate', header: 'Fecha gasto', render: (r) => formatShortDate(r.expenseDate), exportValue: (r) => r.expenseDate },
      { key: 'createdAt', header: 'Creación', render: (r) => formatShortDate(r.createdAt), exportValue: (r) => formatShortDate(r.createdAt) },
      { key: 'receiptNumber', header: 'Nº Recibo', render: (r) => <span className="font-mono font-semibold">{r.receiptNumber}</span>, exportValue: (r) => r.receiptNumber },
      { key: 'type', header: 'Tipo', render: (r) => r.expenseTypeName, exportValue: (r) => r.expenseTypeName },
      { key: 'supplier', header: 'Proveedor', render: (r) => r.supplierName, exportValue: (r) => r.supplierName },
      { key: 'invoice', header: 'Nº Factura', render: (r) => r.invoiceNumber || '—', exportValue: (r) => r.invoiceNumber || '—' },
      { key: 'paymentMethod', header: 'Forma pago', render: (r) => PAYMENT_OPTIONS.find((p) => p.value === r.paymentMethod)?.label ?? r.paymentMethod, exportValue: (r) => r.paymentMethod },
      { key: 'concept', header: 'Concepto', render: (r) => <span className="font-medium">{r.concept}</span>, exportValue: (r) => r.concept, footerValue: () => 'TOTALES', footerExportValue: () => 'TOTALES' },
      {
        key: 'subtotal',
        header: 'Subtotal',
        align: 'right',
        render: (r) => moneyCOP(r.subtotal),
        exportValue: (r) => r.subtotal,
        footerValue: (all) => moneyCOP(all.reduce((s, x) => s + x.subtotal, 0)),
        footerExportValue: (all) => all.reduce((s, x) => s + x.subtotal, 0),
      },
      {
        key: 'tax',
        header: 'Impuestos',
        align: 'right',
        render: (r) => moneyCOP(r.taxAmount),
        exportValue: (r) => r.taxAmount,
        footerValue: (all) => moneyCOP(all.reduce((s, x) => s + x.taxAmount, 0)),
        footerExportValue: (all) => all.reduce((s, x) => s + x.taxAmount, 0),
      },
      {
        key: 'total',
        header: 'Total',
        align: 'right',
        render: (r) => <span className="font-bold text-slate-900 dark:text-white">{moneyCOP(r.total)}</span>,
        exportValue: (r) => r.total,
        footerValue: (all) => moneyCOP(all.reduce((s, x) => s + x.total, 0)),
        footerExportValue: (all) => all.reduce((s, x) => s + x.total, 0),
      },
      { key: 'responsible', header: 'Responsable', render: (r) => r.responsibleName, exportValue: (r) => r.responsibleName },
      { key: 'fromCash', header: 'Sale de caja', align: 'center', render: (r) => (r.deductFromCashRegister ? 'Sí' : 'No'), exportValue: (r) => (r.deductFromCashRegister ? 'Sí' : 'No') },
      { key: 'cashRegister', header: 'Caja', render: (r) => r.cashRegisterLabel, exportValue: (r) => r.cashRegisterLabel },
      {
        key: 'actions',
        header: 'Acciones',
        align: 'right',
        render: (r) => (
          <div className="flex items-center justify-end gap-2 whitespace-nowrap">
            <button type="button" onClick={() => setHistoryExpense(r)} className="text-slate-500 hover:text-slate-800 dark:hover:text-white">Historial</button>
            <button type="button" onClick={() => openEdit(r)} className="font-semibold text-blue-600 hover:underline dark:text-blue-400">Editar</button>
            <button
              type="button"
              onClick={() => { if (window.confirm(`¿Eliminar gasto ${r.receiptNumber}?`)) deleteMutation.mutate(r.id) }}
              className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
            >
              Eliminar
            </button>
          </div>
        ),
        exportValue: () => '',
      },
    ],
    [],
  )

  return (
    <div className="space-y-4">
      <AccountingTable
        title="Gastos"
        exportFilename="gastos"
        data={expensesQuery.data ?? []}
        columns={columns}
        isLoading={expensesQuery.isLoading}
        emptyMessage="No hay gastos registrados con los filtros seleccionados."
        searchPlaceholder="Buscar por recibo, concepto, proveedor o factura..."
        rowKey={(r) => r.id}
        toolbarExtra={
          <button
            type="button"
            onClick={openCreate}
            className="rounded-xl bg-[#2b66ff] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
          >
            + Nuevo gasto
          </button>
        }
        filtersBar={
          <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-6 dark:border-slate-800 dark:bg-slate-800/40">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white" title="Desde" />
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white" title="Hasta" />
            <select value={expenseTypeId} onChange={(e) => setExpenseTypeId(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              <option value="">Todos los tipos</option>
              {(expenseTypesQuery.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              <option value="">Todos los proveedores</option>
              {(suppliersQuery.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.businessName}</option>)}
            </select>
            <select value={cashRegisterId} onChange={(e) => setCashRegisterId(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              <option value="">Todos los cuadres de caja</option>
              {(registersQuery.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  Caja {c.id.substring(0, 6).toUpperCase()} ({formatShortDate(c.openedAt)})
                </option>
              ))}
            </select>
            <button type="button" onClick={() => expensesQuery.refetch()} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900">
              Buscar
            </button>
          </div>
        }
      />

      {/* Modal Crear / Editar Gasto */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs" onClick={() => setModalOpen(false)}>
          <div className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editing ? `Editar gasto ${editing.receiptNumber}` : 'Nuevo gasto'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Fecha del gasto *</span>
                <input type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Nº Recibo (opcional, auto)</span>
                <input type="text" value={form.receiptNumber} onChange={(e) => setForm({ ...form, receiptNumber: e.target.value })} placeholder="EG-0001" className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Tipo de gasto</span>
                <select value={form.expenseTypeId} onChange={(e) => setForm({ ...form, expenseTypeId: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  <option value="">Seleccionar tipo</option>
                  {(expenseTypesQuery.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Proveedor</span>
                <select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  <option value="">Sin proveedor</option>
                  {(suppliersQuery.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.businessName}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Nº Factura</span>
                <input type="text" value={form.invoiceNumber} onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })} placeholder="FAC-123" className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Forma de pago</span>
                <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  {PAYMENT_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Concepto *</span>
                <input type="text" value={form.concept} onChange={(e) => setForm({ ...form, concept: e.target.value })} placeholder="Ej: Pago de servicios públicos, insumos de aseo..." className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Subtotal *</span>
                <input type="number" min="0" value={form.subtotal} onChange={(e) => setForm({ ...form, subtotal: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Impuestos</span>
                <input type="number" min="0" value={form.taxAmount} onChange={(e) => setForm({ ...form, taxAmount: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </label>
              <div className="sm:col-span-2 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Total del gasto</span>
                <span className="text-base font-extrabold text-slate-900 dark:text-white">
                  {moneyCOP((Number(form.subtotal) || 0) + (Number(form.taxAmount) || 0))}
                </span>
              </div>
              <label className="sm:col-span-2 flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                <input type="checkbox" checked={form.deductFromCashRegister} onChange={(e) => setForm({ ...form, deductFromCashRegister: e.target.checked })} />
                ¿Este gasto sale de caja?
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">Cancelar</button>
              <button
                type="button"
                disabled={saveMutation.isPending}
                onClick={() => {
                  if (!form.concept.trim()) { toast.error('El concepto es obligatorio'); return }
                  saveMutation.mutate()
                }}
                className="rounded-xl bg-[#2b66ff] px-5 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saveMutation.isPending ? 'Guardando…' : 'Guardar gasto'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ver Historial */}
      {historyExpense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs" onClick={() => setHistoryExpense(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Historial del gasto {historyExpense.receiptNumber}</h3>
              <button type="button" onClick={() => setHistoryExpense(null)}>✕</button>
            </div>
            <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <p><strong>Concepto:</strong> {historyExpense.concept}</p>
              <p><strong>Responsable:</strong> {historyExpense.responsibleName}</p>
              <p><strong>Registrado el:</strong> {formatShortDate(historyExpense.createdAt)}</p>
              <p><strong>Caja asociada:</strong> {historyExpense.cashRegisterLabel}</p>
              <p><strong>Total:</strong> {moneyCOP(historyExpense.total)}</p>
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setHistoryExpense(null)} className="rounded-xl bg-slate-900 px-4 py-1.5 font-semibold text-white dark:bg-white dark:text-slate-900">Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
