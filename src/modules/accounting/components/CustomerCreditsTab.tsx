import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  listCustomerCredits,
  registerCreditPayment,
  type CustomerCreditRecord,
} from '../../../services/api/accounting'
import { AccountingTable, type AccountingColumn } from './AccountingTable'
import { formatShortDate, moneyCOP } from '../utils/accountingExport'

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PENDING: { label: 'Pendiente', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' },
  PARTIAL: { label: 'Abono parcial', cls: 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300' },
  PAID: { label: 'Pagada', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300' },
  OVERDUE: { label: 'Vencida', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300' },
}

export function CustomerCreditsTab() {
  const queryClient = useQueryClient()
  const [includePaid, setIncludePaid] = useState(false)
  const [customerFilter, setCustomerFilter] = useState('')
  const [payingCredit, setPayingCredit] = useState<CustomerCreditRecord | null>(null)
  const [amount, setAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('CASH')
  const [note, setNote] = useState('')

  const query = useQuery({
    queryKey: ['customer-credits', includePaid],
    queryFn: () => listCustomerCredits(includePaid),
  })

  const paymentMutation = useMutation({
    mutationFn: () =>
      registerCreditPayment(payingCredit!.id, {
        amount: Number(amount),
        paymentMethod,
        note: note.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customer-credits'] })
      queryClient.invalidateQueries({ queryKey: ['sales'] })
      toast.success('Abono registrado correctamente')
      setPayingCredit(null)
      setAmount('')
      setNote('')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al registrar abono'),
  })

  const allCredits = query.data ?? []
  const customerNames = useMemo(
    () => Array.from(new Set(allCredits.map((c) => c.customerName))).sort((a, b) => a.localeCompare(b, 'es')),
    [allCredits],
  )

  const filtered = useMemo(
    () => (customerFilter ? allCredits.filter((c) => c.customerName === customerFilter) : allCredits),
    [allCredits, customerFilter],
  )

  const columns = useMemo<AccountingColumn<CustomerCreditRecord>[]>(
    () => [
      { key: 'date', header: 'Fecha', render: (r) => formatShortDate(r.date), exportValue: (r) => formatShortDate(r.date) },
      { key: 'doc', header: 'Nº Documento', render: (r) => <span className="font-mono font-semibold">{r.documentNumber}</span>, exportValue: (r) => r.documentNumber },
      { key: 'customer', header: 'Cliente', render: (r) => <span className="font-semibold text-slate-900 dark:text-white">{r.customerName}</span>, exportValue: (r) => r.customerName },
      { key: 'custDoc', header: 'Documento cliente', render: (r) => r.customerDocument || '—', exportValue: (r) => r.customerDocument || '—' },
      {
        key: 'status',
        header: 'Estado',
        render: (r) => {
          const b = STATUS_BADGE[r.status] ?? STATUS_BADGE.PENDING
          return <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${b.cls}`}>{b.label}</span>
        },
        exportValue: (r) => STATUS_BADGE[r.status]?.label ?? r.status,
      },
      { key: 'dueDate', header: 'Fecha límite', render: (r) => formatShortDate(r.dueDate), exportValue: (r) => formatShortDate(r.dueDate) },
      { key: 'installments', header: 'Cuotas', align: 'center', render: (r) => r.installments, exportValue: (r) => r.installments, footerValue: () => 'TOTALES', footerExportValue: () => 'TOTALES' },
      {
        key: 'paid',
        header: 'Pagado',
        align: 'right',
        render: (r) => <span className="font-semibold text-emerald-600 dark:text-emerald-400">{moneyCOP(r.paidAmount)}</span>,
        exportValue: (r) => r.paidAmount,
        footerValue: (all) => moneyCOP(all.reduce((s, x) => s + x.paidAmount, 0)),
        footerExportValue: (all) => all.reduce((s, x) => s + x.paidAmount, 0),
      },
      {
        key: 'total',
        header: 'Total documento',
        align: 'right',
        render: (r) => moneyCOP(r.totalAmount),
        exportValue: (r) => r.totalAmount,
        footerValue: (all) => moneyCOP(all.reduce((s, x) => s + x.totalAmount, 0)),
        footerExportValue: (all) => all.reduce((s, x) => s + x.totalAmount, 0),
      },
      {
        key: 'debt',
        header: 'Deuda total',
        align: 'right',
        render: (r) => <span className="font-bold text-rose-600 dark:text-rose-400">{moneyCOP(r.debtAmount)}</span>,
        exportValue: (r) => r.debtAmount,
        footerValue: (all) => moneyCOP(all.reduce((s, x) => s + x.debtAmount, 0)),
        footerExportValue: (all) => all.reduce((s, x) => s + x.debtAmount, 0),
      },
      {
        key: 'actions',
        header: 'Acciones',
        align: 'right',
        render: (r) =>
          r.status !== 'PAID' ? (
            <button
              type="button"
              onClick={() => {
                setPayingCredit(r)
                setAmount(String(r.debtAmount))
                setPaymentMethod('CASH')
                setNote('')
              }}
              className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-300"
            >
              Registrar abono
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">Saldada</span>
          ),
        exportValue: () => '',
      },
    ],
    [],
  )

  return (
    <>
      <AccountingTable
        title="Créditos a clientes"
        exportFilename="creditos_clientes"
        data={filtered}
        columns={columns}
        isLoading={query.isLoading}
        emptyMessage="No hay créditos pendientes o registrados para los filtros actuales."
        searchPlaceholder="Buscar por documento, cliente o cédula..."
        rowKey={(r) => r.id}
        filtersBar={
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">Todos los clientes</option>
              {customerNames.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={includePaid}
                onChange={(e) => setIncludePaid(e.target.checked)}
                className="rounded border-slate-300"
              />
              Mostrar pagadas
            </label>
          </div>
        }
      />

      {payingCredit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs" onClick={() => setPayingCredit(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Registrar abono · {payingCredit.documentNumber}
            </h3>
            <p className="text-slate-500 dark:text-slate-400">
              Cliente: <strong>{payingCredit.customerName}</strong> · Deuda actual:{' '}
              <strong className="text-rose-600">{moneyCOP(payingCredit.debtAmount)}</strong>
            </p>
            <input
              type="number"
              min="1"
              max={payingCredit.debtAmount}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Monto del abono"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="CASH">Efectivo</option>
              <option value="TRANSFER">Transferencia</option>
              <option value="CARD">Tarjeta</option>
              <option value="OTHER">Otro</option>
            </select>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nota / referencia (opcional)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayingCredit(null)} className="rounded-xl border border-slate-200 px-4 py-1.5 font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">Cancelar</button>
              <button
                type="button"
                disabled={paymentMutation.isPending}
                onClick={() => paymentMutation.mutate()}
                className="rounded-xl bg-[#2b66ff] px-4 py-1.5 font-bold text-white hover:bg-blue-700"
              >
                {paymentMutation.isPending ? 'Registrando…' : 'Confirmar abono'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
