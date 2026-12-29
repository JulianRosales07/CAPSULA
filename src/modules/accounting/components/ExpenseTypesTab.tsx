import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  createExpenseType,
  deleteExpenseType,
  listExpenseTypes,
  updateExpenseType,
  type ExpenseTypeRecord,
} from '../../../services/api/accounting'
import { AccountingTable, type AccountingColumn } from './AccountingTable'

export function ExpenseTypesTab() {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<ExpenseTypeRecord | null>(null)
  const [modalOpen, setModalOpen] = useState(false)

  const query = useQuery({ queryKey: ['expense-types'], queryFn: listExpenseTypes })

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editing) return updateExpenseType(editing.id, name.trim())
      return createExpenseType(name.trim())
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expense-types'] })
      toast.success(editing ? 'Tipo de gasto actualizado' : 'Tipo de gasto creado')
      setModalOpen(false)
      setEditing(null)
      setName('')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error guardando tipo de gasto'),
  })

  const deleteMutation = useMutation({
    mutationFn: deleteExpenseType,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expense-types'] })
      toast.success('Tipo de gasto eliminado')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error eliminando tipo de gasto'),
  })

  const columns = useMemo<AccountingColumn<ExpenseTypeRecord>[]>(
    () => [
      {
        key: 'name',
        header: 'Nombre del tipo de gasto',
        render: (r) => (
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-900 dark:text-white">{r.name}</span>
            {r.isDefault && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                Predeterminado
              </span>
            )}
          </div>
        ),
        exportValue: (r) => r.name,
      },
      {
        key: 'actions',
        header: 'Acciones',
        align: 'right',
        render: (r) => (
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setEditing(r)
                setName(r.name)
                setModalOpen(true)
              }}
              className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              Editar
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`¿Eliminar tipo de gasto "${r.name}"?`)) deleteMutation.mutate(r.id)
              }}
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
    <>
      <AccountingTable
        title="Tipos de gasto"
        exportFilename="tipos_de_gasto"
        data={query.data ?? []}
        columns={columns}
        isLoading={query.isLoading}
        emptyMessage="No hay tipos de gasto registrados."
        searchPlaceholder="Buscar tipo de gasto..."
        rowKey={(r) => r.id}
        toolbarExtra={
          <button
            type="button"
            onClick={() => {
              setEditing(null)
              setName('')
              setModalOpen(true)
            }}
            className="rounded-xl bg-[#2b66ff] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
          >
            + Nuevo tipo de gasto
          </button>
        }
      />

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs" onClick={() => setModalOpen(false)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {editing ? 'Editar tipo de gasto' : 'Nuevo tipo de gasto'}
            </h3>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Arriendo, Servicios, Publicidad"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">Cancelar</button>
              <button
                type="button"
                disabled={saveMutation.isPending}
                onClick={() => {
                  if (!name.trim()) { toast.error('Ingresa el nombre'); return }
                  saveMutation.mutate()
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
