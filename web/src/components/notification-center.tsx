// =============================================================================
// NOTIFICATION CENTER — Quick-glance popover in the header
// =============================================================================
//
// Bell icon with unread badge. Opens a popover showing the latest notifications.
// Links to the full /notifications page via "View all".
// Uses the shared Zustand notification store.
//

import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, Inbox, CheckCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useNotificationStore } from '@/stores/notification-store'
import { NOTIFICATION_TYPE_CONFIG, timeAgo } from '@/lib/notification-types'
import type { NotificationItem } from '@/lib/api'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

// =============================================================================
// NOTIFICATION ROW
// =============================================================================

function NotificationRow({
  notification,
  onRead,
  onAction,
}: {
  notification: NotificationItem
  onRead: (id: string) => void
  onAction: (url: string) => void
}) {
  const config = NOTIFICATION_TYPE_CONFIG[notification.notification_type] || NOTIFICATION_TYPE_CONFIG.progress_report
  const Icon = config.icon

  return (
    <button
      onClick={() => {
        if (!notification.is_read) onRead(notification.id)
        if (notification.action_url) onAction(notification.action_url)
      }}
      className={cn(
        'w-full text-left px-4 py-3 flex gap-3 hover:bg-muted/50 transition-colors border-b border-border/40 last:border-0',
        !notification.is_read && 'bg-primary/[0.03]',
      )}
    >
      <div className={cn('flex-shrink-0 mt-0.5', config.color)}>
        <Icon size={16} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className={cn(
            'text-sm truncate',
            notification.is_read ? 'text-muted-foreground' : 'text-foreground font-medium',
          )}>
            {notification.title}
          </p>
          {!notification.is_read && (
            <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0 mt-1.5" />
          )}
        </div>
        <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
          {notification.body}
        </p>
        <span className="text-[10px] text-muted-foreground/60 mt-1 block">{timeAgo(notification.created_at)}</span>
      </div>
    </button>
  )
}

// =============================================================================
// NOTIFICATION CENTER (main export)
// =============================================================================

export function NotificationCenter() {
  const navigate = useNavigate()
  const {
    notifications,
    unreadCount,
    isLoading,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    startPolling,
    stopPolling,
  } = useNotificationStore()

  // Start polling on mount, stop on unmount
  useEffect(() => {
    startPolling()
    fetchNotifications(true)
    return () => stopPolling()
  }, [startPolling, stopPolling, fetchNotifications])

  const handleAction = (url: string) => {
    navigate(url)
  }

  // Show only the first 8 non-archived notifications in the popover
  const previewNotifications = notifications
    .filter((n) => !n.is_archived)
    .slice(0, 8)

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="relative p-2 rounded-lg hover:bg-muted transition-colors">
          <Bell size={16} className="text-muted-foreground" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-primary text-[9px] font-bold text-primary-foreground flex items-center justify-center">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[380px] p-0 max-h-[480px] overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h3 className="text-sm font-semibold text-foreground">Notifications</h3>
          {unreadCount > 0 && (
            <button
              onClick={markAllAsRead}
              className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
            >
              <CheckCheck size={12} />
              Mark all read
            </button>
          )}
        </div>

        {/* Notification list */}
        <div className="flex-1 overflow-y-auto">
          {isLoading && previewNotifications.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              Loading...
            </div>
          ) : previewNotifications.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <Inbox size={24} className="mx-auto text-muted-foreground/40 mb-2" />
              <p className="text-sm text-muted-foreground">No notifications yet</p>
              <p className="text-xs text-muted-foreground/60 mt-1">
                We'll notify you about deadlines, progress, and suggestions.
              </p>
            </div>
          ) : (
            previewNotifications.map(n => (
              <NotificationRow
                key={n.id}
                notification={n}
                onRead={markAsRead}
                onAction={handleAction}
              />
            ))
          )}
        </div>

        {/* View all link */}
        <button
          onClick={() => navigate('/notifications')}
          className="flex items-center justify-center px-4 py-2.5 border-t border-border text-xs font-medium text-primary hover:bg-muted/50 transition-colors"
        >
          View all notifications
        </button>
      </PopoverContent>
    </Popover>
  )
}
