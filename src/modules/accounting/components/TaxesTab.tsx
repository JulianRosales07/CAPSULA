import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { createTax, deleteTax, listTaxes, type TaxRecord } from '../../../services/api/accounting'
import { AccountingTable, type AccountingColumn } from './AccountingTable'

export function TaxesTab() {
  const queryClient = useQueryClient()
  const [modalOpen, setModalOpen] = useState(false)
  const [name, setName] = useState('')
  const [rate, setRate] = useState('')

  const query = useQuery({ queryKey: ['accounting-taxes'], queryFn: listTaxes })

  const createMutation = useMutation({
    mutationFn: () => createTax(name.trim(), Number(rate)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounting-taxes'] })
      toast.success('Impuesto creado')
      setModalOpen(false)
      setName('')
      setRate('')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al crear impuesto'),
  })

  const deleteMutation = useMutation({
    mutationFn: deleteTax,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounting-taxes'] })
      toast.success('Impuesto eliminado')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al eliminar impuesto'),
  })

  const columns = useMemo<AccountingColumn<TaxRecord>[]>(
    () => [
      { key: 'taxType', header: 'Tipo', render: () => 'Porcentaje (%)', exportValue: () => 'Porcentaje' },
      {
        key: 'name',
        header: 'Nombre',
        render: (r) => (
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-900 dark:text-white">{r.name}</span>
            {r.isDefault && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                Predeterminado
              </span>
            )}
          </div>
        ),
        exportValue: (r) => r.name,
      },
      {
        key: 'rate',
        header: 'Valor',
        align: 'right',
        render: (r) => <span className="font-bold">{r.rate} %</span>,
        exportValue: (r) => `${r.rate}%`,
      },
      {
        key: 'actions',
        header: 'Acciones',
        align: 'right',
        render: (r) => (
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`¿Eliminar impuesto "${r.name}"?`)) deleteMutation.mutate(r.id)
            }}
            className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
          >
            Eliminar
          </button>
        ),
        exportValue: () => '',
      },
    ],
    [],
  )

  return (
    <>
      <AccountingTable
        title="Impuestos"
        exportFilename="impuestos"
        data={query.data ?? []}
        columns={columns}
        isLoading={query.isLoading}
        emptyMessage="No hay impuestos configurados."
        searchPlaceholder="Buscar impuesto..."
        rowKey={(r) => r.id}
        toolbarExtra={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="rounded-xl bg-[#2b66ff] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
          >
            + Nuevo impuesto
          </button>
        }
      />

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs" onClick={() => setModalOpen(false)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Nuevo impuesto (%)</h3>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: IVA 5%, Propina, Impoconsumo"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              placeholder="Valor en % (ej: 19)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">Cancelar</button>
              <button
                type="button"
                disabled={createMutation.isPending}
                onClick={() => {
                  if (!name.trim() || rate === '') { toast.error('Completa nombre y porcentaje'); return }
                  createMutation.mutate()
                }}
                className="rounded-xl bg-[#2b66ff] px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
