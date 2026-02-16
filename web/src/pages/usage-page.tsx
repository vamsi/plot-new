import { useState, useEffect, memo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Zap,
  Activity,
  ArrowLeft,
  RefreshCw,
  BarChart3,
  Clock,
  Layers,
} from 'lucide-react'
import { AppLayout } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { api } from '@/lib/api'
import { formatTokens } from '@/lib/utils'
import type {
  DetailedUsageData,
  UsageByPlan,
  UsageDaily,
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

function formatDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00')
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** Format a local date as YYYY-MM-DD (no timezone shift) */
function toLocalDateStr(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function requestTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    chat: 'Chat',
    attachment: 'Attachment',
    plan_generation: 'Plan Generation',
    plan_update: 'Plan Update',
    unknown: 'Other',
  }
  return labels[type] || type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function requestTypeColor(type: string): string {
  const colors: Record<string, string> = {
    chat: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
    attachment: 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300',
    plan_generation: 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300',
    plan_update: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  }
  return colors[type] || 'bg-muted text-muted-foreground'
}

const DAILY_LOOKBACK_DAYS = 30

/** Fill gaps in daily data so every day in the lookback window has a bar */
function fillDailyGaps(daily: UsageDaily[]): UsageDaily[] {
  const filled: UsageDaily[] = []
  const map = new Map(daily.map(d => [d.date, d]))
  const today = new Date()

  for (let i = DAILY_LOOKBACK_DAYS - 1; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const key = toLocalDateStr(d)
    filled.push(map.get(key) || { date: key, tokens: 0, requests: 0 })
  }
  return filled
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
// DAILY CHART
// =============================================================================

const DailyChart = memo(function DailyChart({ daily }: { daily: UsageDaily[] }) {
  const filled = fillDailyGaps(daily)
  const maxTokens = Math.max(...filled.map(d => d.tokens), 1)

  return (
    <div className="border border-border rounded-lg p-4">
      <div className="flex items-center gap-2 mb-4">
        <BarChart3 size={14} className="text-muted-foreground" />
        <h3 className="text-sm font-medium">Usage Over Time</h3>
        <span className="text-xs text-muted-foreground">Last 30 days</span>
      </div>
      <TooltipProvider delayDuration={0}>
        <div className="flex items-end gap-[3px] h-28">
          {filled.map((day) => (
            <Tooltip key={day.date}>
              <TooltipTrigger asChild>
                <div
                  className="flex-1 rounded-t transition-colors min-w-[3px] cursor-default"
                  style={{
                    height: day.tokens > 0
                      ? `${Math.max((day.tokens / maxTokens) * 100, 4)}%`
                      : '2px',
                    backgroundColor: day.tokens > 0
                      ? 'hsl(var(--primary) / 0.7)'
                      : 'hsl(var(--muted))',
                  }}
                />
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                <p className="font-medium">{formatDate(day.date)}</p>
                <p>{formatTokens(day.tokens)} tokens &middot; {day.requests} requests</p>
              </TooltipContent>
            </Tooltip>
          ))}
        </div>
      </TooltipProvider>
      <div className="flex justify-between mt-2 text-[10px] text-muted-foreground">
        <span>{formatDate(filled[0]?.date || '')}</span>
        <span>Today</span>
      </div>
    </div>
  )
})

// =============================================================================
// USAGE BY PLAN
// =============================================================================

const PlanUsageTable = memo(function PlanUsageTable({ plans }: { plans: UsageByPlan[] }) {
  const navigate = useNavigate()

  if (plans.length === 0) {
    return (
      <div className="border border-border rounded-lg p-6 text-center">
        <p className="text-sm text-muted-foreground">No plan-level usage data yet</p>
      </div>
    )
  }

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-border bg-muted/30">
        <h3 className="text-sm font-medium">Usage by Plan</h3>
      </div>
      <div className="divide-y divide-border">
        {plans.map((plan) => (
          <button
            key={plan.plan_id}
            onClick={() => navigate(`/plans/${plan.plan_id}`)}
            className="w-full flex items-center justify-between px-4 py-3 hover:bg-accent transition-colors text-left"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{plan.plan_name}</p>
              <p className="text-xs text-muted-foreground">
                {plan.request_count} request{plan.request_count !== 1 ? 's' : ''}
              </p>
            </div>
            <div className="text-right ml-4 shrink-0">
              <p className="text-sm font-medium tabular-nums">{formatTokens(plan.total_tokens)}</p>
              <p className="text-xs text-muted-foreground">{formatRelativeTime(plan.last_used)}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
})

// =============================================================================
// USAGE BY TYPE
// =============================================================================

const TypeBreakdown = memo(function TypeBreakdown({
  byType,
  totalTokens,
}: {
  byType: Record<string, { tokens: number; count: number }>
  totalTokens: number
}) {
  const entries = Object.entries(byType).sort(([, a], [, b]) => b.tokens - a.tokens)

  if (entries.length === 0) {
    return null
  }

  return (
    <div className="border border-border rounded-lg p-4">
      <div className="flex items-center gap-2 mb-3">
        <Layers size={14} className="text-muted-foreground" />
        <h3 className="text-sm font-medium">Usage by Type</h3>
      </div>
      <div className="space-y-3">
        {entries.map(([type, data]) => {
          const pct = totalTokens > 0 ? (data.tokens / totalTokens) * 100 : 0
          return (
            <div key={type}>
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${requestTypeColor(type)}`}>
                    {requestTypeLabel(type)}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {data.count} request{data.count !== 1 ? 's' : ''}
                  </span>
                </div>
                <span className="text-xs tabular-nums font-medium">{formatTokens(data.tokens)}</span>
              </div>
              <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary/70 rounded-full transition-all"
                  style={{ width: `${Math.max(pct, 1)}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
})

// =============================================================================
// RECENT ACTIVITY
// =============================================================================

const RecentActivity = memo(function RecentActivity({ recent }: { recent: UsageRecentActivity[] }) {
  if (recent.length === 0) {
    return null
  }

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
            {recent.map((r) => (
              <tr key={r.id} className="hover:bg-accent/50 transition-colors">
                <td className="px-4 py-2">
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${requestTypeColor(r.request_type)}`}>
                    {requestTypeLabel(r.request_type)}
                  </span>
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
        Start creating plans and chatting with AI to see your token usage breakdown here.
      </p>
      <Button onClick={() => navigate('/')}>Create a Plan</Button>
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

  const fetchData = () => {
    setLoading(true)
    setError(null)
    api.getDetailedUsage()
      .then(setData)
      .catch((err) => setError(err.message || 'Failed to load usage data'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchData()
  }, [])

  // Build dynamic summary cards from by_type data
  const typeEntries = data
    ? Object.entries(data.by_type).sort(([, a], [, b]) => b.tokens - a.tokens)
    : []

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
              Track your AI token consumption across plans and conversations
            </p>
          </div>
          {!loading && data && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 ml-auto"
              onClick={fetchData}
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
            <Button variant="outline" size="sm" onClick={fetchData}>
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
            {/* Summary Cards — first two are always Total Tokens + Total Requests,
                remaining slots filled dynamically from by_type */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <SummaryCard
                icon={Zap}
                label="Total Tokens"
                value={formatTokens(data.total_tokens)}
                subtitle={`${formatTokens(data.total_input_tokens)} in / ${formatTokens(data.total_output_tokens)} out`}
              />
              <SummaryCard
                icon={Activity}
                label="Total Requests"
                value={data.total_requests.toLocaleString()}
              />
              {typeEntries.slice(0, 2).map(([type, info]) => (
                <SummaryCard
                  key={type}
                  icon={Zap}
                  label={requestTypeLabel(type)}
                  value={formatTokens(info.tokens)}
                  subtitle={`${info.count} request${info.count !== 1 ? 's' : ''}`}
                />
              ))}
            </div>

            {/* Daily Chart */}
            <DailyChart daily={data.daily} />

            {/* Two-column layout for plan + type breakdowns */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left: Plan usage */}
              <PlanUsageTable plans={data.by_plan} />

              {/* Right: Type breakdown */}
              <TypeBreakdown byType={data.by_type} totalTokens={data.total_tokens} />
            </div>

            {/* Recent Activity */}
            <RecentActivity recent={data.recent} />
          </div>
        )}
      </div>
    </AppLayout>
  )
}
