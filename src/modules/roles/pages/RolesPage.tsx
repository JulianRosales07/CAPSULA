import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  createCustomRole,
  deleteCustomRole,
  getPermissionsCatalog,
  listRolesWithPermissions,
  updateRolePermissions,
  type PermissionModuleDef,
  type RoleWithPermissions,
} from '../../../services/api/roles'
import { ShieldIcon } from '../../../components/icons'

export function RolesPage() {
  const queryClient = useQueryClient()
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)

  const [roleName, setRoleName] = useState('')
  const [roleDescription, setRoleDescription] = useState('')
  const [reason, setReason] = useState('')
  const [draftPerms, setDraftPerms] = useState<Record<string, boolean>>({})

  const catalogQuery = useQuery({
    queryKey: ['permissions-catalog'],
    queryFn: getPermissionsCatalog,
  })

  const rolesQuery = useQuery({
    queryKey: ['roles-matrix'],
    queryFn: listRolesWithPermissions,
  })

  const catalog = catalogQuery.data ?? []
  const roles = rolesQuery.data ?? []

  const selectedRole = useMemo<RoleWithPermissions | null>(() => {
    if (isCreating) return null
    if (selectedRoleId) return roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null
    return roles[0] ?? null
  }, [roles, selectedRoleId, isCreating])

  useEffect(() => {
    if (isCreating) return
    if (selectedRole) {
      setSelectedRoleId(selectedRole.id)
      setRoleName(selectedRole.name)
      setRoleDescription(selectedRole.description ?? '')
      setDraftPerms({ ...selectedRole.permissions })
      setReason('')
    }
  }, [selectedRole, isCreating])

  const startCreate = () => {
    setIsCreating(true)
    setSelectedRoleId(null)
    setRoleName('')
    setRoleDescription('')
    setReason('')
    const empty: Record<string, boolean> = {}
    for (const mod of catalog) {
      for (const act of mod.actions) {
        empty[`${mod.module}.${act.action}`] = false
      }
    }
    setDraftPerms(empty)
  }

  const togglePermission = (key: string) => {
    setDraftPerms((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const setModuleAll = (mod: PermissionModuleDef, allowed: boolean) => {
    setDraftPerms((prev) => {
      const next = { ...prev }
      for (const act of mod.actions) {
        next[`${mod.module}.${act.action}`] = allowed
      }
      return next
    })
  }

  const createMutation = useMutation({
    mutationFn: createCustomRole,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['roles-matrix'] })
      queryClient.invalidateQueries({ queryKey: ['roles'] })
      toast.success(`Rol "${created.name}" creado correctamente`)
      setIsCreating(false)
      setSelectedRoleId(created.id)
      setReason('')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al crear rol'),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof updateRolePermissions>[1] }) =>
      updateRolePermissions(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles-matrix'] })
      queryClient.invalidateQueries({ queryKey: ['roles'] })
      toast.success('Matriz de permisos guardada y auditada')
      setReason('')
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al guardar permisos'),
  })

  const deleteMutation = useMutation({
    mutationFn: deleteCustomRole,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles-matrix'] })
      queryClient.invalidateQueries({ queryKey: ['roles'] })
      toast.success('Rol eliminado')
      setSelectedRoleId(null)
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al eliminar rol'),
  })

  const handleSave = () => {
    if (isCreating) {
      if (!roleName.trim()) {
        toast.error('Ingresa el nombre del nuevo rol')
        return
      }
      createMutation.mutate({
        name: roleName.trim(),
        description: roleDescription.trim() || undefined,
        permissions: draftPerms,
        reason: reason.trim() || undefined,
      })
    } else if (selectedRole) {
      updateMutation.mutate({
        id: selectedRole.id,
        payload: {
          name: selectedRole.isSystem ? undefined : roleName.trim(),
          description: roleDescription.trim(),
          permissions: draftPerms,
          reason: reason.trim() || undefined,
        },
      })
    }
  }

  const totalEnabled = Object.values(draftPerms).filter(Boolean).length
  const totalCatalog = catalog.reduce((sum, m) => sum + m.actions.length, 0)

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
              Roles y Matriz de Permisos
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Configura permisos granulares por módulo y acción. Todos los cambios quedan registrados en Auditoría.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={startCreate}
          className="rounded-xl bg-[#2b66ff] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
        >
          + Nuevo rol personalizado
        </button>
      </div>

      {/* Layout 2 columnas: Lista de roles (izquierda) + Matriz de permisos (derecha) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Lista de roles */}
        <div className="space-y-2 lg:col-span-4 xl:col-span-3">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
            <p className="mb-2 px-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              Roles disponibles ({roles.length})
            </p>

            {rolesQuery.isLoading ? (
              <div className="py-8 text-center text-xs text-slate-400">Cargando roles...</div>
            ) : (
              <div className="space-y-1.5">
                {roles.map((r) => {
                  const active = !isCreating && selectedRole?.id === r.id
                  const enabledCount = Object.values(r.permissions).filter(Boolean).length
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setIsCreating(false)
                        setSelectedRoleId(r.id)
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition ${
                        active
                          ? 'bg-[#2b66ff] text-white shadow-sm'
                          : 'bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold">{r.name}</p>
                        <p
                          className={`text-[10px] ${
                            active ? 'text-blue-100' : 'text-slate-400'
                          }`}
                        >
                          {r.isSystem ? 'Predeterminado' : 'Personalizado'} · {enabledCount} permisos
                        </p>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Editor de matriz */}
        <div className="space-y-4 lg:col-span-8 xl:col-span-9">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/70 space-y-4">
            {/* Cabecera del rol */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex-1 min-w-[220px] space-y-2">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Nombre del rol
                    </label>
                    <input
                      type="text"
                      value={roleName}
                      disabled={!isCreating && Boolean(selectedRole?.isSystem)}
                      onChange={(e) => setRoleName(e.target.value)}
                      placeholder="Ej: Jefe de Cocina, Supervisor de Turno"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 disabled:opacity-60 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Descripción
                    </label>
                    <input
                      type="text"
                      value={roleDescription}
                      onChange={(e) => setRoleDescription(e.target.value)}
                      placeholder="Descripción breve del alcance del rol"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs sm:text-sm text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                  {totalEnabled} / {totalCatalog} activos
                </span>
                {!isCreating && selectedRole && !selectedRole.isSystem && (
                  <button
                    type="button"
                    disabled={deleteMutation.isPending}
                    onClick={() => {
                      if (window.confirm(`¿Eliminar el rol "${selectedRole.name}"?`)) {
                        deleteMutation.mutate(selectedRole.id)
                      }
                    }}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400"
                  >
                    Eliminar
                  </button>
                )}
              </div>
            </div>

            {/* Módulos con botones Todas / Ninguna */}
            <div className="space-y-3">
              {catalog.map((mod) => {
                const modEnabled = mod.actions.filter(
                  (a) => draftPerms[`${mod.module}.${a.action}`],
                ).length

                return (
                  <div
                    key={mod.module}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-800/30"
                  >
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                          {mod.label}{' '}
                          <span className="ml-1 text-[11px] font-medium text-slate-400">
                            ({modEnabled}/{mod.actions.length})
                          </span>
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {mod.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setModuleAll(mod, true)}
                          className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300"
                        >
                          Todas
                        </button>
                        <button
                          type="button"
                          onClick={() => setModuleAll(mod, false)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          Ninguna
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {mod.actions.map((act) => {
                        const key = `${mod.module}.${act.action}`
                        const checked = Boolean(draftPerms[key])
                        return (
                          <label
                            key={key}
                            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
                              checked
                                ? 'border-blue-300 bg-blue-50/70 text-slate-900 dark:border-blue-500/40 dark:bg-blue-500/10 dark:text-white'
                                : 'border-slate-200/70 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700/70 dark:bg-slate-900/60 dark:text-slate-300'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePermission(key)}
                              className="rounded border-slate-300 text-blue-600"
                            />
                            <span className="flex-1 leading-snug">{act.label}</span>
                            {act.sensitive && (
                              <span
                                title="Acción sensible auditada"
                                className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                              >
                                Sensible
                              </span>
                            )}
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Motivo + Guardar */}
            <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Motivo del cambio (queda registrado en Auditoría)..."
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
              />
              <div className="flex items-center gap-2 shrink-0">
                {isCreating && (
                  <button
                    type="button"
                    onClick={() => setIsCreating(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  type="button"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  onClick={handleSave}
                  className="rounded-xl bg-[#2b66ff] px-5 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
                >
                  {createMutation.isPending || updateMutation.isPending
                    ? 'Guardando…'
                    : isCreating
                    ? 'Crear rol'
                    : 'Guardar permisos'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
