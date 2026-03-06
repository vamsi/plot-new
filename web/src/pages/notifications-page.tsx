// =============================================================================
// NOTIFICATIONS PAGE — Full-screen notification list with tabs and infinite scroll
// =============================================================================

import { useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Inbox,
  CheckCheck,
  Archive,
  Trash2,
  RefreshCw,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { AppLayout } from '@/components/app-layout'
import { useNotificationStore } from '@/stores/notification-store'
import { NOTIFICATION_TYPE_CONFIG, timeAgo } from '@/lib/notification-types'
import type { NotificationItem } from '@/lib/api'

// =============================================================================
// DATE GROUPING
// =============================================================================

function getDateGroup(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = new Date(today.getTime() - 86400000)
  const weekAgo = new Date(today.getTime() - 6 * 86400000)

  if (date >= today) return 'Today'
  if (date >= yesterday) return 'Yesterday'
  if (date >= weekAgo) return 'This Week'
  return 'Earlier'
}

function groupNotifications(notifications: NotificationItem[]): [string, NotificationItem[]][] {
  const groups = new Map<string, NotificationItem[]>()
  const order = ['Today', 'Yesterday', 'This Week', 'Earlier']

  for (const n of notifications) {
    const group = getDateGroup(n.created_at)
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group)!.push(n)
  }

  return order.filter((g) => groups.has(g)).map((g) => [g, groups.get(g)!])
}

// =============================================================================
// NOTIFICATION ROW
// =============================================================================

function NotificationRow({
  notification,
  onRead,
  onAction,
  onArchive,
  onDelete,
  showArchiveAction,
}: {
  notification: NotificationItem
  onRead: (id: string) => void
  onAction: (url: string) => void
  onArchive: (id: string) => void
  onDelete: (id: string) => void
  showArchiveAction: boolean
}) {
  const config = NOTIFICATION_TYPE_CONFIG[notification.notification_type] || NOTIFICATION_TYPE_CONFIG.progress_report
  const Icon = config.icon

  return (
    <div
      className={cn(
        'group flex items-start gap-3 px-4 py-3 hover:bg-muted/50 transition-colors cursor-pointer',
        !notification.is_read && 'bg-primary/[0.03]',
      )}
      onClick={() => {
        if (!notification.is_read) onRead(notification.id)
        if (notification.action_url) onAction(notification.action_url)
      }}
    >
      <div className={cn('flex-shrink-0 mt-0.5', config.color)}>
        <Icon size={16} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p
            className={cn(
              'text-sm',
              notification.is_read ? 'text-muted-foreground' : 'text-foreground font-medium',
            )}
          >
            {notification.title}
          </p>
          {!notification.is_read && (
            <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0 mt-1.5" />
          )}
        </div>
        <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{notification.body}</p>
        <div className="flex items-center gap-2 mt-1.5">
          <span className="text-[10px] text-muted-foreground/60">{timeAgo(notification.created_at)}</span>
          {notification.actor_name && (
            <span className="text-[10px] text-muted-foreground/60">by {notification.actor_name}</span>
          )}
        </div>
      </div>
      <div className="flex-shrink-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        {showArchiveAction ? (
          <button
            onClick={(e) => {
              e.stopPropagation()
              onArchive(notification.id)
            }}
            className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            title="Archive"
          >
            <Archive size={14} />
          </button>
        ) : (
          <button
            onClick={(e) => {
              e.stopPropagation()
              onDelete(notification.id)
            }}
            className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-destructive transition-colors"
            title="Delete"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// EMPTY STATE
// =============================================================================

function EmptyState({ tab }: { tab: string }) {
  const messages: Record<string, { title: string; description: string }> = {
    all: {
      title: 'No notifications',
      description: "We'll notify you about deadlines, progress, and collaborator activity.",
    },
    unread: {
      title: "You're all caught up",
      description: 'No unread notifications.',
    },
    archived: {
      title: 'No archived notifications',
      description: 'Archived notifications will appear here.',
    },
  }
  const msg = messages[tab] || messages.all

  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <Inbox size={32} className="text-muted-foreground/30 mb-3" />
      <p className="text-sm font-medium text-muted-foreground">{msg.title}</p>
      <p className="text-xs text-muted-foreground/60 mt-1 max-w-xs">{msg.description}</p>
    </div>
  )
}

// =============================================================================
// NOTIFICATIONS PAGE
// =============================================================================

export function NotificationsPage() {
  const navigate = useNavigate()
  const sentinelRef = useRef<HTMLDivElement>(null)

  const {
    notifications,
    unreadCount,
    isLoading,
    hasMore,
    filterReadStatus,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    archiveNotification,
    archiveAllRead,
    deleteNotification,
    scanForNew,
    setFilter,
  } = useNotificationStore()

  // Initial fetch
  useEffect(() => {
    fetchNotifications(true)
  }, [fetchNotifications])

  // Infinite scroll
  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoading) {
          fetchNotifications(false)
        }
      },
      { threshold: 0.1 },
    )

    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasMore, isLoading, fetchNotifications])

  const handleAction = useCallback(
    (url: string) => {
      navigate(url)
    },
    [navigate],
  )

  const tabs = [
    { key: 'all' as const, label: 'All' },
    { key: 'unread' as const, label: 'Unread', count: unreadCount },
    { key: 'archived' as const, label: 'Archived' },
  ]

  const grouped = groupNotifications(notifications)

  return (
    <AppLayout>
    <div className="max-w-2xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-foreground">Notifications</h1>
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" onClick={markAllAsRead}>
              <CheckCheck size={14} />
              Mark all read
            </Button>
          )}
          {filterReadStatus === 'all' && notifications.some((n) => n.is_read) && (
            <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" onClick={archiveAllRead}>
              <Archive size={14} />
              Archive read
            </Button>
          )}
          <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" onClick={scanForNew}>
            <RefreshCw size={14} />
            Scan
          </Button>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex items-center gap-1 border-b border-border mb-4">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={cn(
              'px-3 py-2 text-sm font-medium border-b-2 transition-colors -mb-px',
              filterReadStatus === tab.key
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border',
            )}
          >
            {tab.label}
            {tab.count != null && tab.count > 0 && (
              <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-primary text-primary-foreground">
                {tab.count > 99 ? '99+' : tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Notification list */}
      {notifications.length === 0 && !isLoading ? (
        <EmptyState tab={filterReadStatus} />
      ) : (
        <div className="border border-border rounded-lg overflow-hidden divide-y divide-border">
          {grouped.map(([group, items]) => (
            <div key={group}>
              <div className="px-4 py-2 bg-muted/30">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {group}
                </span>
              </div>
              {items.map((n) => (
                <NotificationRow
                  key={n.id}
                  notification={n}
                  onRead={markAsRead}
                  onAction={handleAction}
                  onArchive={archiveNotification}
                  onDelete={deleteNotification}
                  showArchiveAction={filterReadStatus !== 'archived'}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Loading / infinite scroll sentinel */}
      {isLoading && (
        <div className="flex justify-center py-8">
          <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary" />
        </div>
      )}
      <div ref={sentinelRef} className="h-4" />
    </div>
    </AppLayout>
  )
}
