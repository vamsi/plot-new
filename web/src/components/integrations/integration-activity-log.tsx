import { useEffect } from 'react'
import { CheckCircle, XCircle, Clock, RefreshCw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { useIntegrationStore } from '@/stores/integration-store'
import { cn } from '@/lib/utils'

interface IntegrationActivityLogProps {
  instanceId: string
}

const STATUS_CONFIG: Record<string, { icon: React.ComponentType<{ className?: string }>; color: string; label: string }> = {
  success: { icon: CheckCircle, color: 'text-green-500', label: 'Success' },
  failed: { icon: XCircle, color: 'text-destructive', label: 'Failed' },
  retrying: { icon: RefreshCw, color: 'text-yellow-500', label: 'Retrying' },
  pending: { icon: Clock, color: 'text-muted-foreground', label: 'Pending' },
}

export function IntegrationActivityLog({ instanceId }: IntegrationActivityLogProps) {
  const { deliveries, deliveriesLoading, fetchDeliveries } = useIntegrationStore()

  useEffect(() => {
    fetchDeliveries(instanceId)
  }, [instanceId, fetchDeliveries])

  if (deliveriesLoading) {
    return <div className="py-4 text-center text-sm text-muted-foreground">Loading deliveries...</div>
  }

  if (deliveries.length === 0) {
    return <div className="py-4 text-center text-sm text-muted-foreground">No deliveries yet</div>
  }

  return (
    <div className="space-y-2 max-h-80 overflow-y-auto">
      {deliveries.map((delivery) => {
        const config = STATUS_CONFIG[delivery.status] || STATUS_CONFIG.pending
        const Icon = config.icon
        const timeAgo = formatTimeAgo(delivery.created_at)

        return (
          <div
            key={delivery.id}
            className="flex items-start gap-3 p-2.5 rounded-md border border-border text-sm"
          >
            <Icon className={cn('w-4 h-4 mt-0.5 shrink-0', config.color)} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-xs font-mono">
                  {delivery.method}
                </Badge>
                <span className="text-xs text-muted-foreground truncate">{delivery.url}</span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                {delivery.response_status_code && (
                  <span className={cn(
                    'text-xs font-mono',
                    delivery.response_status_code < 300 ? 'text-green-500' : 'text-destructive'
                  )}>
                    {delivery.response_status_code}
                  </span>
                )}
                {delivery.duration_ms != null && (
                  <span className="text-xs text-muted-foreground">{delivery.duration_ms}ms</span>
                )}
                <span className="text-xs text-muted-foreground">
                  Attempt {delivery.attempt_count}/{delivery.max_attempts}
                </span>
                <span className="text-xs text-muted-foreground ml-auto">{timeAgo}</span>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function formatTimeAgo(dateStr: string): string {
  const now = Date.now()
  const then = new Date(dateStr).getTime()
  const diffMs = now - then
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  return `${diffDay}d ago`
}
