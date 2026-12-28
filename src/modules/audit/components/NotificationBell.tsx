import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BellIcon } from '../../../components/icons'
import { useAuditNotifications } from '../../../hooks/useAuditNotifications'
import {
  formatRelativeTime,
  getEntityLabel,
  SEVERITY_META,
} from '../utils/auditFormatting'

type TabFilter = 'all' | 'unread' | 'critical'

export function NotificationBell() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<TabFilter>('all')
  const containerRef = useRef<HTMLDivElement | null>(null)

  const {
    isStoreAdmin,
    notifications,
    unreadCount,
    isLoading,
    markAsRead,
    markAllAsRead,
    isMarkingAll,
  } = useAuditNotifications()

  // Cerrar dropdown al hacer clic fuera
  useEffect(() => {
    if (!open) return
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  const filtered = useMemo(() => {
    if (tab === 'unread') return notifications.filter((n) => !n.is_read)
    if (tab === 'critical') return notifications.filter((n) => n.severity === 'critical')
    return notifications
  }, [notifications, tab])

  const hasCriticalUnread = useMemo(
    () => notifications.some((n) => !n.is_read && n.severity === 'critical'),
    [notifications],
  )

  if (!isStoreAdmin) return null

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Notificaciones de auditoría"
        className={`relative flex h-9 w-9 items-center justify-center rounded-xl border transition ${
          open
            ? 'border-blue-500/40 bg-blue-50 text-blue-600 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/70'
        }`}
      >
        <BellIcon className="h-[18px] w-[18px]" />
        {unreadCount > 0 && (
          <span
            className={`absolute -right-1 -top-1 flex min-w-[18px] h-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white shadow-sm ring-2 ring-white dark:ring-slate-900 ${
              hasCriticalUnread ? 'bg-rose-600 animate-pulse' : 'bg-blue-600'
            }`}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[340px] sm:w-[390px] rounded-2xl border border-slate-200/90 bg-white shadow-2xl dark:border-slate-700/90 dark:bg-slate-900 z-50 overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                Actividad del equipo
              </h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                  {unreadCount} sin leer
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={isMarkingAll}
                onClick={() => markAllAsRead()}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 disabled:opacity-50"
              >
                Marcar leídas
              </button>
            )}
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-1 border-b border-slate-100 px-3 py-2 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/50">
            {(
              [
                { key: 'all', label: 'Todas' },
                { key: 'unread', label: 'Sin leer' },
                { key: 'critical', label: 'Críticas' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  tab === item.key
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Lista */}
          <div className="max-h-[360px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading ? (
              <div className="px-4 py-8 text-center text-xs text-slate-400">
                Cargando notificaciones...
              </div>
            ) : filtered.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  {tab === 'unread'
                    ? 'Estás al día, no hay notificaciones sin leer.'
                    : tab === 'critical'
                      ? 'No hay alertas críticas recientes.'
                      : 'Aún no hay notificaciones de tus cajeros.'}
                </p>
              </div>
            ) : (
              filtered.map((n) => {
                const sev = SEVERITY_META[n.severity] ?? SEVERITY_META.info
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (!n.is_read) {
                        markAsRead(n.id)
                      }
                      setOpen(false)
                      navigate(`/auditoria?highlight=${encodeURIComponent(n.audit_log_id)}`)
                    }}
                    className={`w-full text-left px-4 py-3 transition border-l-4 ${sev.borderClass} ${
                      n.is_read
                        ? 'bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                        : 'bg-blue-50/40 hover:bg-blue-50/80 dark:bg-blue-500/5 dark:hover:bg-blue-500/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {!n.is_read && (
                          <span className={`h-2 w-2 shrink-0 rounded-full ${sev.dotClass}`} />
                        )}
                        <span className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                          {n.title}
                        </span>
                      </div>
                      <span className="shrink-0 text-[10px] font-medium text-slate-400 dark:text-slate-500">
                        {formatRelativeTime(n.created_at)}
                      </span>
                    </div>

                    <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                      {n.message}
                    </p>

                    <div className="mt-1.5 flex items-center gap-2 text-[11px]">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {n.actor_name}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {n.actor_role}
                      </span>
                      <span className="text-slate-400">•</span>
                      <span className="text-slate-400 dark:text-slate-500">
                        {getEntityLabel(n.entity_type)}
                      </span>
                    </div>
                  </button>
                )
              })
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                navigate('/auditoria')
              }}
              className="w-full text-center text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Ver historial completo de auditoría →
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
