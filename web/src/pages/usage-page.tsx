import { useState, useEffect, memo } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import {
  Zap,
  Activity,
  ArrowLeft,
  RefreshCw,
  Clock,
  Sparkles,
} from 'lucide-react'
import { AppLayout } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { formatTokens } from '@/lib/utils'
import type {
  DetailedUsageData,
  UsageRecentActivity,
} from '@/types'

// =============================================================================
// HELPERS
// =============================================================================

function formatRelativeTime(dateStr: string | null): string {
  if (!dateStr) return '—'
  const now = new Date()
  const then = new Date(dateStr)
  const diffMs = now.getTime() - then.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMs / 3600000)
  const diffDays = Math.floor(diffMs / 86400000)

  if (diffMins < 1) return 'just now'
  if (diffMins < 60) return `${diffMins}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`
  return then.toLocaleDateString()
}


function requestTypeLabel(type: string): string {
  if (type === 'artifact') return 'Artifact'
  return 'Plot'
}

function requestTypeColor(type: string): string {
  if (type === 'artifact') return 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300'
  return 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
}

// =============================================================================
// SUMMARY CARD
// =============================================================================

const SummaryCard = memo(function SummaryCard({
  icon: Icon,
  label,
  value,
  subtitle,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>
  label: string
  value: string
  subtitle?: string
}) {
  return (
    <div className="border border-border rounded-lg p-4 bg-background">
      <div className="flex items-center gap-2 mb-2">
        <div className="p-1.5 rounded-md bg-muted">
          <Icon size={14} className="text-muted-foreground" />
        </div>
        <span className="text-xs text-muted-foreground font-medium">{label}</span>
      </div>
      <div className="text-2xl font-semibold tracking-tight">{value}</div>
      {subtitle && (
        <div className="text-xs text-muted-foreground mt-1">{subtitle}</div>
      )}
    </div>
  )
})

// =============================================================================
// RECENT ACTIVITY
// =============================================================================

interface GroupedRow {
  key: string
  label: string
  detail?: string
  href?: string
  request_type: string
  input_tokens: number
  output_tokens: number
  total_tokens: number
  created_at: string | null
}

/**
 * Group "Plot" rows by plot_id (collapse generation sub-steps into one row).
 * "Artifact" rows stay individual — they each represent a distinct artifact.
 */
function groupRecentActivity(recent: UsageRecentActivity[]): GroupedRow[] {
  const grouped: GroupedRow[] = []

  for (const r of recent) {
    const isArtifact = r.request_type === 'artifact'
    const label = isArtifact ? 'Artifact' : 'Plot'

    if (!isArtifact) {
      // Collapse consecutive Plot rows with the same plot_id
      const prev = grouped.length > 0 ? grouped[grouped.length - 1] : null
      if (prev && prev.label === 'Plot' && r.plot_id && prev.key === r.plot_id) {
        prev.input_tokens += r.input_tokens
        prev.output_tokens += r.output_tokens
        prev.total_tokens += r.total_tokens
        if (r.created_at && (!prev.created_at || r.created_at > prev.created_at)) {
          prev.created_at = r.created_at
        }
        continue
      }
    }

    let href: string | undefined
    if (isArtifact && r.artifact_id) {
      href = `/artifacts/${r.artifact_id}`
    } else if (r.plot_id) {
      href = `/plots/${r.plot_id}`
    }

    grouped.push({
      key: isArtifact ? r.id : (r.plot_id || r.id),
      label,
      detail: isArtifact ? r.task_title : r.plot_name,
      href,
      request_type: r.request_type,
      input_tokens: r.input_tokens,
      output_tokens: r.output_tokens,
      total_tokens: r.total_tokens,
      created_at: r.created_at,
    })
  }
  return grouped
}

const RecentActivity = memo(function RecentActivity({
  recent,
  page,
  totalPages,
  onPageChange,
}: {
  recent: UsageRecentActivity[]
  page: number
  totalPages: number
  onPageChange: (p: number) => void
}) {
  if (recent.length === 0 && page === 1) {
    return null
  }

  const rows = groupRecentActivity(recent)

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-border bg-muted/30 flex items-center gap-2">
        <Clock size={14} className="text-muted-foreground" />
        <h3 className="text-sm font-medium">Recent Activity</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="text-left font-medium px-4 py-2">Type</th>
              <th className="text-right font-medium px-4 py-2">Input</th>
              <th className="text-right font-medium px-4 py-2">Output</th>
              <th className="text-right font-medium px-4 py-2">Total</th>
              <th className="text-right font-medium px-4 py-2">When</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r, i) => (
              <tr key={`${r.key}-${i}`} className="hover:bg-accent/50 transition-colors">
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium shrink-0 ${requestTypeColor(r.request_type)}`}>
                      {r.label}
                    </span>
                    {r.detail && r.href ? (
                      <Link
                        to={r.href}
                        className="text-[11px] text-muted-foreground hover:text-foreground truncate max-w-[200px] underline-offset-2 hover:underline"
                      >
                        {r.detail}
                      </Link>
                    ) : r.detail ? (
                      <span className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                        {r.detail}
                      </span>
                    ) : null}
                  </div>
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {formatTokens(r.input_tokens)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {formatTokens(r.output_tokens)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums font-medium">
                  {formatTokens(r.total_tokens)}
                </td>
                <td className="px-4 py-2 text-right text-muted-foreground whitespace-nowrap">
                  {formatRelativeTime(r.created_at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-1 px-4 py-3 border-t border-border">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 text-xs"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            &lsaquo;
          </Button>
          {Array.from({ length: totalPages }, (_, i) => i + 1)
            .filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 2)
            .reduce<(number | 'ellipsis')[]>((acc, p) => {
              const last = acc[acc.length - 1]
              if (typeof last === 'number' && p - last > 1) acc.push('ellipsis')
              acc.push(p)
              return acc
            }, [])
            .map((item, i) =>
              item === 'ellipsis' ? (
                <span key={`e-${i}`} className="px-1 text-xs text-muted-foreground">...</span>
              ) : (
                <Button
                  key={item}
                  variant={item === page ? 'default' : 'ghost'}
                  size="sm"
                  className="h-7 w-7 p-0 text-xs"
                  onClick={() => onPageChange(item)}
                >
                  {item}
                </Button>
              )
            )}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 text-xs"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >
            &rsaquo;
          </Button>
        </div>
      )}
    </div>
  )
})

// =============================================================================
// EMPTY STATE
// =============================================================================

function EmptyState() {
  const navigate = useNavigate()
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="p-3 rounded-full bg-muted mb-4">
        <Zap size={24} className="text-muted-foreground" />
      </div>
      <h3 className="text-lg font-medium mb-1">No usage yet</h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-4">
        Start creating plots and chatting with AI to see your token usage breakdown here.
      </p>
      <Button onClick={() => navigate('/')}>Create a Plot</Button>
    </div>
  )
}

// =============================================================================
// USAGE PAGE
// =============================================================================

export function UsagePage() {
  const navigate = useNavigate()
  const [data, setData] = useState<DetailedUsageData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    setLoading(true)
    setError(null)
    api.getDetailedUsage(page)
      .then(setData)
      .catch((err) => setError(err.message || 'Failed to load usage data'))
      .finally(() => setLoading(false))
  }, [page, refreshKey])

  const refresh = () => setRefreshKey(k => k + 1)

  // Compute aggregated Artifact vs Plot tokens
  const artifactData = data?.by_type['artifact'] || { tokens: 0, count: 0 }
  const plotData = data
    ? Object.entries(data.by_type)
        .filter(([type]) => type !== 'artifact')
        .reduce((acc, [, v]) => ({ tokens: acc.tokens + v.tokens, count: acc.count + v.count }), { tokens: 0, count: 0 })
    : { tokens: 0, count: 0 }

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-5xl mx-auto">
        {/* Page Header */}
        <div className="flex items-center gap-3 mb-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => navigate(-1)}
          >
            <ArrowLeft size={16} />
          </Button>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">AI Usage</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Track your AI token consumption
            </p>
          </div>
          {!loading && data && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 ml-auto"
              onClick={refresh}
            >
              <RefreshCw size={14} />
            </Button>
          )}
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
          </div>
        )}

        {/* Error */}
        {error && !loading && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-sm text-destructive mb-3">{error}</p>
            <Button variant="outline" size="sm" onClick={refresh}>
              Try again
            </Button>
          </div>
        )}

        {/* Empty state */}
        {!loading && !error && data && data.total_tokens === 0 && (
          <EmptyState />
        )}

        {/* Data */}
        {!loading && !error && data && data.total_tokens > 0 && (
          <div className="space-y-6 mt-6">
            {/* Summary Cards — Total Tokens, Artifact, Plot */}
            <div className="grid grid-cols-3 gap-3">
              <SummaryCard
                icon={Zap}
                label="Total Tokens"
                value={formatTokens(data.total_tokens)}
                subtitle={`${formatTokens(data.total_input_tokens)} in · ${formatTokens(data.total_output_tokens)} out`}
              />
              <SummaryCard
                icon={Sparkles}
                label="Artifact"
                value={formatTokens(artifactData.tokens)}
                subtitle={`${artifactData.count} request${artifactData.count !== 1 ? 's' : ''}`}
              />
              <SummaryCard
                icon={Activity}
                label="Plot"
                value={formatTokens(plotData.tokens)}
                subtitle={`${plotData.count} request${plotData.count !== 1 ? 's' : ''}`}
              />
            </div>

            {/* Recent Activity */}
            <RecentActivity
              recent={data.recent}
              page={page}
              totalPages={Math.ceil(data.recent_total / data.recent_per_page)}
              onPageChange={setPage}
            />
          </div>
        )}
      </div>
    </AppLayout>
  )
}
