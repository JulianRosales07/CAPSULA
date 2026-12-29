import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import toast from 'react-hot-toast'
import { DataTable } from '../../../components/ui/DataTable'
import { SectionCard } from '../../../components/ui/SectionCard'
import { BuildingIcon, ChevronDownIcon, ChevronRightIcon, SearchIcon } from '../../../components/icons'
import { listUsers, deleteUser, updateUser, type UserRecord } from '../../../services/api/users'
import { listSettings, updateSetting, createSetting } from '../../../services/api/settings'
import { listMyBranches } from '../../../services/api/stores'
import { useUiStore } from '../../../store/ui-store'
import { SUPER_ADMIN_ROLE } from '../../../shared/utils/permissions'
import { UserFormModal } from '../components/UserFormModal'

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: 'Activo', className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' },
  BLOCKED: { label: 'Bloqueado', className: 'bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400' },
  DISABLED: { label: 'Deshabilitado', className: 'bg-red-100 text-red-700 dark:bg-red-500/10 dark:text-red-400' },
}

type StoreUserGroup = {
  key: string
  storeName: string
  isGlobal: boolean
  users: UserRecord[]
  activeCount: number
  inactiveCount: number
}

export function UsersPage() {
  const queryClient = useQueryClient()
  const currentUser = useUiStore((state) => state.user)
  const isSuperAdmin = currentUser?.role === SUPER_ADMIN_ROLE

  const [modalOpen, setModalOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  // Filtros y estado de acordeón por establecimiento (Super Administrador)
  const [selectedStoreFilter, setSelectedStoreFilter] = useState<string>('ALL')
  const [searchTerm, setSearchTerm] = useState('')
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: listUsers,
  })

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: listSettings,
    enabled: !isSuperAdmin,
  })

  const myBranchesQuery = useQuery({
    queryKey: ['my-branches'],
    queryFn: listMyBranches,
    enabled: !isSuperAdmin,
  })
  const hasMultipleBranches = (myBranchesQuery.data?.length ?? 0) > 1
  const showGroupedByStore = isSuperAdmin || hasMultipleBranches
  const dbSettings = settingsQuery.data ?? []
  const allowCashierPriceEdit = dbSettings.find((s) => s.key === 'allowCashierPriceEdit')?.value === 'true'

  const togglePriceAuthMutation = useMutation({
    mutationFn: async (nextVal: boolean) => {
      const existing = dbSettings.find((s) => s.key === 'allowCashierPriceEdit')
      if (existing) {
        await updateSetting('allowCashierPriceEdit', nextVal ? 'true' : 'false')
      } else {
        await createSetting('allowCashierPriceEdit', nextVal ? 'true' : 'false')
      }
      return nextVal
    },
    onSuccess: (nextVal) => {
      queryClient.invalidateQueries({ queryKey: ['settings'] })
      if (nextVal) {
        toast.success('Autorización concedida: los cajeros pueden modificar precios en POS')
      } else {
        toast.success('Autorización quitada: precios bloqueados para los cajeros')
      }
    },
    onError: () => toast.error('Error al actualizar la autorización'),
  })

  const users = usersQuery.data ?? []

  // Opciones únicas de establecimientos para el filtro de Super Admin
  const storeOptions = useMemo(() => {
    const map = new Map<string, { key: string; name: string; count: number; isGlobal: boolean }>()
    for (const u of users) {
      const key = u.storeId || '__global__'
      const name = u.storeName || 'Global (Super Admin)'
      const existing = map.get(key)
      if (existing) {
        existing.count += 1
      } else {
        map.set(key, { key, name, count: 1, isGlobal: !u.storeId })
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.isGlobal !== b.isGlobal) return a.isGlobal ? 1 : -1
      return a.name.localeCompare(b.name, 'es')
    })
  }, [users])

  // Agrupación de usuarios por establecimiento / sede (para Super Admin o Admin multi-sede)
  const groupedByStore = useMemo<StoreUserGroup[]>(() => {
    if (!showGroupedByStore) return []

    const query = searchTerm.trim().toLowerCase()
    const filtered = users.filter((u) => {
      const storeKey = u.storeId || '__global__'
      if (selectedStoreFilter !== 'ALL' && storeKey !== selectedStoreFilter) return false
      if (!query) return true
      return (
        u.fullName.toLowerCase().includes(query) ||
        u.username.toLowerCase().includes(query) ||
        u.email.toLowerCase().includes(query) ||
        (u.storeName ?? '').toLowerCase().includes(query) ||
        (u.roleName ?? '').toLowerCase().includes(query)
      )
    })

    const map = new Map<string, StoreUserGroup>()
    for (const u of filtered) {
      const key = u.storeId || '__global__'
      const storeName = u.storeName || 'Global (Super Admin)'
      const isGlobal = !u.storeId
      let group = map.get(key)
      if (!group) {
        group = {
          key,
          storeName,
          isGlobal,
          users: [],
          activeCount: 0,
          inactiveCount: 0,
        }
        map.set(key, group)
      }
      group.users.push(u)
      if (u.status === 'ACTIVE') group.activeCount += 1
      else group.inactiveCount += 1
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.isGlobal !== b.isGlobal) return a.isGlobal ? 1 : -1
      return a.storeName.localeCompare(b.storeName, 'es')
    })
  }, [showGroupedByStore, users, selectedStoreFilter, searchTerm])

  const stats = useMemo(() => {
    const total = users.length
    const active = users.filter((u) => u.status === 'ACTIVE').length
    const blocked = users.filter((u) => u.status === 'BLOCKED' || u.status === 'DISABLED').length
    return { total, active, blocked }
  }, [users])

  /** Deshabilitar conserva el histórico (turnos de caja, ventas, compras) y quita el acceso */
  const disableMutation = useMutation({
    mutationFn: (userId: string) => updateUser(userId, { status: 'DISABLED' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] })
      toast.success('Usuario deshabilitado: ya no podrá iniciar sesión')
      setDeletingId(null)
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message ?? 'Error al deshabilitar el usuario')
      setDeletingId(null)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] })
      toast.success('Usuario eliminado correctamente')
      setDeletingId(null)
    },
    onError: (err: any, userId) => {
      const message = err?.response?.data?.message ?? 'Error al eliminar usuario'
      const hasHistory = (err?.response?.data?.errors ?? []).some(
        (e: any) => e?.code === 'USER_HAS_HISTORY',
      )

      // El usuario tiene operaciones registradas: se ofrece deshabilitarlo
      if (hasHistory && window.confirm(`${message}\n\n¿Deshabilitarlo ahora?`)) {
        disableMutation.mutate(userId)
        return
      }

      toast.error(message)
      setDeletingId(null)
    },
  })

  const handleDelete = (userId: string, userEmail: string) => {
    if (!window.confirm(`¿Estás seguro de que deseas eliminar al usuario "${userEmail}"? Esta acción no se puede deshacer.`)) return
    setDeletingId(userId)
    deleteMutation.mutate(userId)
  }

  const handleDisable = (userId: string, userEmail: string) => {
    if (!window.confirm(`¿Deshabilitar a "${userEmail}"? No podrá iniciar sesión, pero se conserva su histórico.`)) return
    setDeletingId(userId)
    disableMutation.mutate(userId)
  }

  const columns = useMemo<ColumnDef<UserRecord>[]>(() => {
    const baseCols: ColumnDef<UserRecord>[] = [
      {
        header: 'Nombre completo',
        accessorKey: 'fullName',
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-slate-900 dark:text-white">{row.original.fullName}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{row.original.username}</p>
          </div>
        ),
      },
      { header: 'Correo electrónico', accessorKey: 'email' },
      {
        header: 'Rol',
        accessorKey: 'roleName',
        cell: ({ row }) => (
          <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-500/10 dark:text-blue-300 whitespace-nowrap">
            {row.original.roleName ?? 'Sin rol'}
          </span>
        ),
      },
    ]

    // Cuando están agrupados por establecimiento/sede, omitimos la columna redundante
    if (!showGroupedByStore) {
      baseCols.push({
        header: 'Establecimiento',
        accessorKey: 'storeName',
        cell: ({ row }) => (
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {row.original.storeName ?? 'Global (Super Admin)'}
          </span>
        ),
      })
    }

    baseCols.push(
      {
        header: 'Estado',
        accessorKey: 'status',
        cell: ({ row }) => {
          const badge = STATUS_BADGE[row.original.status] ?? STATUS_BADGE['DISABLED']
          return (
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${badge.className}`}>
              {badge.label}
            </span>
          )
        },
      },
      {
        header: 'Último acceso',
        accessorKey: 'lastLoginAt',
        cell: ({ row }) => (
          <span className="whitespace-nowrap">
            {row.original.lastLoginAt
              ? new Date(row.original.lastLoginAt).toLocaleDateString('es-CO', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : 'Nunca'}
          </span>
        ),
      },
      {
        header: 'Acciones',
        id: 'actions',
        cell: ({ row }) => (
          <div className="flex items-center gap-2 whitespace-nowrap">
            <button
              onClick={() => {
                setEditingUser(row.original)
                setModalOpen(true)
              }}
              className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
            >
              Editar
            </button>
            {row.original.status !== 'DISABLED' && (
              <>
                <span className="text-slate-300 dark:text-slate-600">|</span>
                <button
                  onClick={() => handleDisable(row.original.id, row.original.email)}
                  disabled={deletingId === row.original.id}
                  className="text-sm font-medium text-amber-600 hover:text-amber-700 disabled:opacity-50 dark:text-amber-400"
                  title="Quita el acceso sin borrar el histórico"
                >
                  Deshabilitar
                </button>
              </>
            )}
            <span className="text-slate-300 dark:text-slate-600">|</span>
            <button
              onClick={() => handleDelete(row.original.id, row.original.email)}
              disabled={deletingId === row.original.id}
              className="text-sm font-medium text-red-600 hover:text-red-700 disabled:opacity-50 dark:text-red-400"
            >
              {deletingId === row.original.id ? 'Procesando...' : 'Eliminar'}
            </button>
          </div>
        ),
      },
    )

    return baseCols
  }, [deletingId, showGroupedByStore])

  const handleOpenCreate = () => {
    setEditingUser(null)
    setModalOpen(true)
  }

  const handleClose = () => {
    setModalOpen(false)
    setEditingUser(null)
  }

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const allCollapsed = groupedByStore.length > 0 && groupedByStore.every((g) => collapsedGroups[g.key])

  const toggleAllGroups = () => {
    if (allCollapsed) {
      setCollapsedGroups({})
    } else {
      const next: Record<string, boolean> = {}
      for (const g of groupedByStore) next[g.key] = true
      setCollapsedGroups(next)
    }
  }

  return (
    <div className="space-y-6">
      <SectionCard
        title="Gestión de Usuarios"
        description={
          isSuperAdmin
            ? 'Administra los usuarios organizados por cada establecimiento.'
            : hasMultipleBranches
            ? 'Administra y asigna usuarios a cada una de tus sedes.'
            : 'Administra los usuarios del sistema y sus roles de acceso.'
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {!isSuperAdmin && (
              <button
                type="button"
                onClick={() => togglePriceAuthMutation.mutate(!allowCashierPriceEdit)}
                disabled={togglePriceAuthMutation.isPending}
                className={`flex items-center gap-2 rounded-md px-3 py-2 text-xs sm:text-sm font-semibold transition border shadow-xs ${
                  allowCashierPriceEdit
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:border-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/40 dark:border-amber-700 dark:text-amber-300'
                }`}
                title="Dar o quitar autorización a los cajeros para modificar precios en el POS"
              >
                <span>{allowCashierPriceEdit ? '🔓' : '🔒'}</span>
                <span>
                  {allowCashierPriceEdit
                    ? 'Precios en Caja: Autorizado'
                    : 'Precios en Caja: Bloqueado'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenCreate}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
            >
              + Nuevo usuario
            </button>
          </div>
        }
      >
        {/* Banner de control de autorización de precios (solo administradores de droguería/tienda) */}
        {!isSuperAdmin && (
          <div className={`mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl border p-4 transition ${
            allowCashierPriceEdit
              ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/40 dark:bg-emerald-950/20'
              : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40'
          }`}>
            <div className="flex items-center gap-3">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl ${
                allowCashierPriceEdit ? 'bg-emerald-100 dark:bg-emerald-900/50' : 'bg-slate-200 dark:bg-slate-700'
              }`}>
                {allowCashierPriceEdit ? '🔓' : '🔒'}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Autorización para modificar precios en el Punto de Venta (Cajeros)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {allowCashierPriceEdit
                    ? 'Los cajeros y vendedores TIENEN autorización para modificar precios en el ticket de venta.'
                    : 'Los precios están BLOQUEADOS para cajeros y vendedores. Solo los administradores pueden modificarlos.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => togglePriceAuthMutation.mutate(!allowCashierPriceEdit)}
              disabled={togglePriceAuthMutation.isPending}
              className={`shrink-0 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition border shadow-xs ${
                allowCashierPriceEdit
                  ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100 dark:bg-red-950/40 dark:border-red-800 dark:text-red-300'
                  : 'bg-emerald-600 border-transparent text-white hover:bg-emerald-700'
              }`}
            >
              {togglePriceAuthMutation.isPending
                ? 'Actualizando…'
                : allowCashierPriceEdit
                ? 'Quitar autorización 🔒'
                : 'Dar autorización 🔓'}
            </button>
          </div>
        )}

        {/* Stats */}
        <div className={`mb-6 grid gap-4 ${showGroupedByStore ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
          {showGroupedByStore && (
            <article className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-800/50 dark:bg-blue-500/10">
              <p className="text-sm text-blue-600 dark:text-blue-400">
                {isSuperAdmin ? 'Establecimientos' : 'Sedes activas'}
              </p>
              <p className="mt-2 text-2xl font-semibold text-blue-700 dark:text-blue-300">
                {isSuperAdmin
                  ? storeOptions.filter((s) => !s.isGlobal).length
                  : myBranchesQuery.data?.length ?? 1}
              </p>
            </article>
          )}
          <article className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
            <p className="text-sm text-slate-500 dark:text-slate-400">Total usuarios</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-white">{stats.total}</p>
          </article>
          <article className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800/50 dark:bg-emerald-500/10">
            <p className="text-sm text-emerald-600 dark:text-emerald-400">Usuarios activos</p>
            <p className="mt-2 text-2xl font-semibold text-emerald-700 dark:text-emerald-300">{stats.active}</p>
          </article>
          <article className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800/50 dark:bg-amber-500/10">
            <p className="text-sm text-amber-600 dark:text-amber-400">Bloqueados / Inactivos</p>
            <p className="mt-2 text-2xl font-semibold text-amber-700 dark:text-amber-300">{stats.blocked}</p>
          </article>
        </div>

        {/* Filtros por establecimiento / sede */}
        {showGroupedByStore && !usersQuery.isLoading && !usersQuery.isError && (
          <div className="mb-5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1 max-w-sm">
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar usuario, correo o establecimiento..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:focus:bg-slate-800"
                />
              </div>

              <select
                value={selectedStoreFilter}
                onChange={(e) => setSelectedStoreFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs sm:text-sm font-medium text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:focus:bg-slate-800"
              >
                <option value="ALL">
                  {isSuperAdmin ? `Todos los establecimientos (${users.length})` : `Todas las sedes (${users.length})`}
                </option>
                {storeOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.name} ({opt.count})
                  </option>
                ))}
              </select>
            </div>

            {groupedByStore.length > 1 && (
              <button
                type="button"
                onClick={toggleAllGroups}
                className="self-start sm:self-auto rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                {allCollapsed ? 'Expandir todos' : 'Colapsar todos'}
              </button>
            )}
          </div>
        )}

        {/* Listado */}
        {usersQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">Cargando usuarios...</div>
        ) : usersQuery.isError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-center text-sm text-red-600 dark:border-red-800 dark:bg-red-500/10 dark:text-red-400">
            Error al cargar usuarios
          </div>
        ) : showGroupedByStore ? (
          groupedByStore.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 py-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
              No se encontraron usuarios con los filtros aplicados.
            </div>
          ) : (
            <div className="space-y-4">
              {groupedByStore.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.key])
                return (
                  <div
                    key={group.key}
                    className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.key)}
                      className="flex w-full items-center justify-between gap-3 bg-slate-50/90 px-4 py-3 text-left transition hover:bg-slate-100/80 dark:bg-slate-800/60 dark:hover:bg-slate-800"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                          <BuildingIcon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                            {group.storeName}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {group.users.length} {group.users.length === 1 ? 'usuario' : 'usuarios'}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                          {group.activeCount} {group.activeCount === 1 ? 'activo' : 'activos'}
                        </span>
                        {group.inactiveCount > 0 && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                            {group.inactiveCount} inactivo{group.inactiveCount === 1 ? '' : 's'}
                          </span>
                        )}
                        <span className="ml-1 text-slate-400">
                          {isCollapsed ? (
                            <ChevronRightIcon className="h-4 w-4" />
                          ) : (
                            <ChevronDownIcon className="h-4 w-4" />
                          )}
                        </span>
                      </div>
                    </button>

                    {!isCollapsed && (
                      <div className="border-t border-slate-100 p-2 dark:border-slate-800">
                        <DataTable columns={columns} data={group.users} />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )
        ) : (
          <DataTable columns={columns} data={users} />
        )}
      </SectionCard>

      <UserFormModal open={modalOpen} user={editingUser} onClose={handleClose} />
    </div>
  )
}
