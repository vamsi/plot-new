import { Plug, CheckCircle, XCircle, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

interface IntegrationActionCardProps {
  action: string
  provider?: string
  actionKey?: string
  status?: 'triggered' | 'success' | 'failed' | 'pending'
  params?: Record<string, unknown>
}

export function IntegrationActionCard({
  action,
  provider,
  actionKey,
  status = 'triggered',
  params,
}: IntegrationActionCardProps) {
  const displayName = provider
    ? `${provider.charAt(0).toUpperCase() + provider.slice(1)} — ${actionKey}`
    : action

  return (
    <div className="flex items-start gap-2.5 p-2.5 rounded-md bg-muted/50 border border-border text-sm my-2">
      <div className={cn(
        'w-7 h-7 rounded-md flex items-center justify-center shrink-0',
        status === 'success' ? 'bg-green-500/10' :
        status === 'failed' ? 'bg-destructive/10' :
        'bg-primary/10',
      )}>
        {status === 'success' ? (
          <CheckCircle className="w-4 h-4 text-green-500" />
        ) : status === 'failed' ? (
          <XCircle className="w-4 h-4 text-destructive" />
        ) : status === 'pending' ? (
          <Loader2 className="w-4 h-4 text-muted-foreground animate-spin" />
        ) : (
          <Plug className="w-4 h-4 text-primary" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="font-medium text-xs">{displayName}</div>
        {params && Object.keys(params).length > 0 && (
          <div className="text-xs text-muted-foreground mt-0.5">
            {Object.entries(params)
              .filter(([k]) => k !== 'action')
              .map(([k, v]) => `${k}: ${String(v).substring(0, 50)}`)
              .join(', ')}
          </div>
        )}
      </div>
    </div>
  )
}
