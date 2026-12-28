import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { io, type Socket } from 'socket.io-client'
import toast from 'react-hot-toast'
import {
  getAuditNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  type AuditNotification,
  type AuditNotificationsResponse,
} from '../services/api/audit'
import { useUiStore } from '../store/ui-store'
import { OPERATOR_ROLES, SUPER_ADMIN_ROLE } from '../shared/utils/permissions'
import { SEVERITY_META } from '../modules/audit/utils/auditFormatting'

function resolveSocketBaseUrl(): string {
  const rawBaseUrl = import.meta.env.VITE_API_URL || 'https://drogueriaback.onrender.com/api'
  return rawBaseUrl.replace(/\/+$/, '').replace(/\/api$/, '')
}

export function useAuditNotifications() {
  const queryClient = useQueryClient()
  const isAuthenticated = useUiStore((state) => state.isAuthenticated)
  const user = useUiStore((state) => state.user)

  const isStoreAdmin =
    isAuthenticated &&
    Boolean(user?.role) &&
    user?.role !== SUPER_ADMIN_ROLE &&
    !OPERATOR_ROLES.includes(user!.role)

  const notificationsQuery = useQuery({
    queryKey: ['audit-notifications'],
    queryFn: () => getAuditNotifications({ limit: 35 }),
    enabled: isStoreAdmin,
    refetchInterval: 30000, // Respaldo en caso de reconexión de red
    staleTime: 10000,
  })

  const markReadMutation = useMutation({
    mutationFn: markNotificationAsRead,
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey: ['audit-notifications'] })
      const previous = queryClient.getQueryData<AuditNotificationsResponse>(['audit-notifications'])
      if (previous) {
        const target = previous.items.find((n) => n.id === id)
        const wasUnread = Boolean(target && !target.is_read)
        queryClient.setQueryData<AuditNotificationsResponse>(['audit-notifications'], {
          items: previous.items.map((n) =>
            n.id === id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n,
          ),
          unreadCount: Math.max(0, previous.unreadCount - (wasUnread ? 1 : 0)),
        })
      }
      return { previous }
    },
    onError: (_err, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['audit-notifications'], context.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['audit-notifications'] })
    },
  })

  const markAllReadMutation = useMutation({
    mutationFn: markAllNotificationsAsRead,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['audit-notifications'] })
      const previous = queryClient.getQueryData<AuditNotificationsResponse>(['audit-notifications'])
      if (previous) {
        const now = new Date().toISOString()
        queryClient.setQueryData<AuditNotificationsResponse>(['audit-notifications'], {
          items: previous.items.map((n) => ({ ...n, is_read: true, read_at: n.read_at ?? now })),
          unreadCount: 0,
        })
      }
      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['audit-notifications'], context.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['audit-notifications'] })
    },
  })

  return {
    isStoreAdmin,
    notifications: notificationsQuery.data?.items ?? [],
    unreadCount: notificationsQuery.data?.unreadCount ?? 0,
    isLoading: notificationsQuery.isLoading,
    markAsRead: markReadMutation.mutate,
    markAllAsRead: markAllReadMutation.mutate,
    isMarkingAll: markAllReadMutation.isPending,
  }
}

/**
 * Mantiene una única conexión Socket.IO por sesión para administradores
 * de droguería/tienda. Debe montarse una sola vez en AppShell.
 */
export function useAuditNotificationsRealtime() {
  const queryClient = useQueryClient()
  const isAuthenticated = useUiStore((state) => state.isAuthenticated)
  const user = useUiStore((state) => state.user)
  const socketRef = useRef<Socket | null>(null)

  const isStoreAdmin =
    isAuthenticated &&
    Boolean(user?.role) &&
    user?.role !== SUPER_ADMIN_ROLE &&
    !OPERATOR_ROLES.includes(user!.role)

  useEffect(() => {
    if (!isStoreAdmin) {
      if (socketRef.current) {
        socketRef.current.disconnect()
        socketRef.current = null
      }
      return
    }

    const token = localStorage.getItem('access_token')
    if (!token) return

    const socket = io(resolveSocketBaseUrl(), {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 2000,
      reconnectionAttempts: 10,
    })

    socketRef.current = socket

    socket.on('audit:notification', (notification: AuditNotification) => {
      queryClient.setQueryData<AuditNotificationsResponse>(['audit-notifications'], (prev) => {
        if (!prev) {
          return { items: [notification], unreadCount: 1 }
        }
        const exists = prev.items.some((item) => item.id === notification.id)
        if (exists) return prev
        return {
          items: [notification, ...prev.items].slice(0, 50),
          unreadCount: prev.unreadCount + 1,
        }
      })

      queryClient.invalidateQueries({ queryKey: ['audit-logs'] })

      const meta = SEVERITY_META[notification.severity] ?? SEVERITY_META.info
      toast(
        `${meta.emoji} ${notification.actor_name} (${notification.actor_role}): ${notification.title}`,
        {
          duration: notification.severity === 'critical' ? 7000 : 4500,
          style: {
            borderRadius: '1rem',
            background:
              notification.severity === 'critical'
                ? '#881337'
                : notification.severity === 'warning'
                  ? '#78350f'
                  : '#0f172a',
            color: '#f8fafc',
            border:
              notification.severity === 'critical'
                ? '1px solid #fb7185'
                : notification.severity === 'warning'
                  ? '1px solid #fbbf24'
                  : '1px solid #334155',
          },
        },
      )
    })

    return () => {
      socket.disconnect()
      socketRef.current = null
    }
  }, [isStoreAdmin, user?.id, queryClient])
}
