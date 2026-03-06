// =============================================================================
// NOTIFICATION STORE — Global notification state with polling + pagination
// =============================================================================

import { create } from 'zustand'
import { api } from '@/lib/api'
import type { NotificationItem } from '@/lib/api'

type FilterReadStatus = 'all' | 'unread' | 'archived'

interface NotificationState {
  notifications: NotificationItem[]
  unreadCount: number
  isLoading: boolean
  hasMore: boolean
  cursor: string | null
  filterReadStatus: FilterReadStatus

  // Actions
  fetchNotifications: (reset?: boolean) => Promise<void>
  fetchUnreadCount: () => Promise<void>
  markAsRead: (id: string) => Promise<void>
  markAllAsRead: () => Promise<void>
  archiveNotification: (id: string) => Promise<void>
  archiveAllRead: () => Promise<void>
  deleteNotification: (id: string) => Promise<void>
  scanForNew: () => Promise<void>
  setFilter: (status: FilterReadStatus) => void
  startPolling: () => void
  stopPolling: () => void
  reset: () => void
}

let pollInterval: ReturnType<typeof setInterval> | null = null
let pollRefCount = 0

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  isLoading: false,
  hasMore: false,
  cursor: null,
  filterReadStatus: 'all',

  fetchNotifications: async (reset = false) => {
    const { cursor, filterReadStatus, isLoading } = get()
    if (isLoading && !reset) return

    set({ isLoading: true })
    try {
      const params: Parameters<typeof api.getNotifications>[0] = { limit: 30 }

      if (!reset && cursor) {
        params.cursor = cursor
      }

      if (filterReadStatus === 'unread') {
        params.unreadOnly = true
      } else if (filterReadStatus === 'archived') {
        params.archived = true
      }

      const data = await api.getNotifications(params)

      set((state) => ({
        notifications: reset
          ? data.notifications
          : [...state.notifications, ...data.notifications],
        unreadCount: data.unread_count,
        hasMore: data.next_cursor !== null,
        cursor: data.next_cursor ?? null,
        isLoading: false,
      }))
    } catch {
      set({ isLoading: false })
    }
  },

  fetchUnreadCount: async () => {
    try {
      const data = await api.getUnreadNotificationCount()
      set({ unreadCount: data.unread_count })
    } catch {
      // Non-critical
    }
  },

  markAsRead: async (id: string) => {
    // Guard: only decrement if notification was actually unread
    const notif = get().notifications.find((n) => n.id === id)
    const wasUnread = notif && !notif.is_read

    set((state) => ({
      notifications: state.notifications.map((n) =>
        n.id === id ? { ...n, is_read: true } : n
      ),
      unreadCount: wasUnread ? Math.max(0, state.unreadCount - 1) : state.unreadCount,
    }))
    try {
      await api.markNotificationRead(id)
    } catch {
      get().fetchNotifications(true)
    }
  },

  markAllAsRead: async () => {
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, is_read: true })),
      unreadCount: 0,
    }))
    try {
      await api.markAllNotificationsRead()
    } catch {
      get().fetchNotifications(true)
    }
  },

  archiveNotification: async (id: string) => {
    // Remove from list (works for both 'all' and 'unread' tabs)
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    }))
    try {
      await api.archiveNotification(id)
    } catch {
      get().fetchNotifications(true)
    }
  },

  archiveAllRead: async () => {
    const { filterReadStatus } = get()
    if (filterReadStatus !== 'archived') {
      set((state) => ({
        notifications: state.notifications.filter((n) => !n.is_read),
      }))
    }
    try {
      await api.archiveAllReadNotifications()
    } catch {
      get().fetchNotifications(true)
    }
  },

  deleteNotification: async (id: string) => {
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    }))
    try {
      await api.deleteNotification(id)
    } catch {
      get().fetchNotifications(true)
    }
  },

  scanForNew: async () => {
    try {
      const result = await api.scanNotifications()
      if (result.new_notifications > 0) {
        get().fetchNotifications(true)
      }
    } catch {
      // Silently fail
    }
  },

  setFilter: (status: FilterReadStatus) => {
    // Set isLoading immediately to prevent flash of empty state
    set({ filterReadStatus: status, notifications: [], cursor: null, hasMore: false, isLoading: true })
    get().fetchNotifications(true)
  },

  startPolling: () => {
    pollRefCount++
    if (pollRefCount === 1) {
      get().fetchUnreadCount()
      pollInterval = setInterval(() => {
        get().fetchUnreadCount()
      }, 60_000)
    }
  },

  stopPolling: () => {
    pollRefCount = Math.max(0, pollRefCount - 1)
    if (pollRefCount === 0 && pollInterval) {
      clearInterval(pollInterval)
      pollInterval = null
    }
  },

  reset: () => {
    // Force stop regardless of ref count
    pollRefCount = 0
    if (pollInterval) {
      clearInterval(pollInterval)
      pollInterval = null
    }
    set({
      notifications: [],
      unreadCount: 0,
      isLoading: false,
      hasMore: false,
      cursor: null,
      filterReadStatus: 'all',
    })
  },
}))
