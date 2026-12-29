import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  createRestaurantTable,
  deleteRestaurantTable,
  updateRestaurantTable,
  type RestaurantTableRecord,
} from '../../../services/api/restaurant'

const SUGGESTED_ZONES = ['Salón Principal', 'Barra', 'Terraza', 'Domicilios y Canales']

interface Props {
  open: boolean
  tables: RestaurantTableRecord[]
  onClose: () => void
}

export function TableManagerModal({ open, tables, onClose }: Props) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [zone, setZone] = useState('Salón Principal')
  const [capacity, setCapacity] = useState(4)
  const [editingId, setEditingId] = useState<string | null>(null)

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['restaurant-tables'] })

  const createMutation = useMutation({
    mutationFn: createRestaurantTable,
    onSuccess: () => {
      invalidate()
      toast.success('Mesa agregada')
      resetForm()
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al crear mesa'),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { name: string; zone: string; capacity: number } }) =>
      updateRestaurantTable(id, data),
    onSuccess: () => {
      invalidate()
      toast.success('Mesa actualizada')
      resetForm()
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al actualizar mesa'),
  })

  const deleteMutation = useMutation({
    mutationFn: deleteRestaurantTable,
    onSuccess: () => {
      invalidate()
      toast.success('Mesa eliminada')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al eliminar mesa'),
  })

  const resetForm = () => {
    setName('')
    setZone('Salón Principal')
    setCapacity(4)
    setEditingId(null)
  }

  if (!open) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      toast.error('Ingresa un nombre para la mesa o canal')
      return
    }
    if (editingId) {
      updateMutation.mutate({ id: editingId, data: { name: name.trim(), zone: zone.trim(), capacity } })
    } else {
      createMutation.mutate({ name: name.trim(), zone: zone.trim(), capacity, sortOrder: tables.length + 1 })
    }
  }

  const startEdit = (t: RestaurantTableRecord) => {
    setEditingId(t.id)
    setName(t.name)
    setZone(t.zone)
    setCapacity(t.capacity)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Gestionar Mesas y Zonas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Agrega, edita o elimina mesas, puestos de barra o canales de domicilio.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            ✕
          </button>
        </div>

        {/* Formulario agregar / editar */}
        <form onSubmit={handleSubmit} className="border-b border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Nombre
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Mesa 8, Barra 4"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Zona
              </label>
              <input
                type="text"
                list="restaurant-zones-list"
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                placeholder="Salón Principal"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <datalist id="restaurant-zones-list">
                {SUGGESTED_ZONES.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Puestos
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={capacity}
                onChange={(e) => setCapacity(Math.max(1, parseInt(e.target.value, 10) || 2))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="flex items-end gap-1.5 sm:col-span-2">
              <button
                type="submit"
                disabled={createMutation.isPending || updateMutation.isPending}
                className="w-full rounded-xl bg-[#2b66ff] px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
              >
                {editingId ? 'Guardar' : '+ Crear'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs text-slate-500 hover:bg-slate-100 dark:border-slate-700"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </form>

        {/* Lista de mesas */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-5 dark:divide-slate-800">
          {tables.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-3 py-3 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-white">{t.name}</p>
                <p className="text-[11px] text-slate-400">
                  {t.zone} · {t.capacity} puestos
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {t.status !== 'AVAILABLE' && (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                    Ocupada
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => startEdit(t)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Editar
                </button>
                <button
                  type="button"
                  disabled={t.status !== 'AVAILABLE' || deleteMutation.isPending}
                  onClick={() => {
                    if (window.confirm(`¿Eliminar "${t.name}"?`)) {
                      deleteMutation.mutate(t.id)
                    }
                  }}
                  className="rounded-lg border border-rose-200 px-2.5 py-1 font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/10"
                >
                  Eliminar
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
