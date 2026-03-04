import { useState, useEffect, useMemo, memo } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import {
  Coins,
  Activity,
  ArrowLeft,
  RefreshCw,
  Clock,
  Sparkles,
  ChevronDown,
  ChevronRight,
  CreditCard,
} from 'lucide-react'
import { AppLayout } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { formatTokens, formatCredits } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'
import type {
  DetailedUsageData,
  CreditBalance,
  CreditTransaction,
  PlotUsageRow,
  PlotUsageDetail,
} from '@/types'

// =============================================================================
// CONSTANTS
// =============================================================================

/** Threshold for the "running low" CTA banner on usage page */
const LOW_CREDIT_THRESHOLD = 500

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

function txnTypeLabel(type: string): string {
  switch (type) {
    case 'usage': return 'Usage'
    case 'grant_free': return 'Free Grant'
    case 'grant_purchase': return 'Purchase'
    case 'refund': return 'Refund'
    case 'cycle_reset': return 'Cycle Reset'
    default: return type
  }
}

function txnTypeColor(type: string): string {
  if (type === 'usage') return 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300'
  if (type.startsWith('grant')) return 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300'
  if (type === 'refund') return 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
  return 'bg-gray-100 text-gray-700 dark:bg-gray-950 dark:text-gray-300'
}

/**
 * Build a window of page numbers around the current page with ellipsis gaps.
 * Returns items like [1, 'ellipsis', 4, 5, 6, 'ellipsis', 20].
 */
function buildPageWindow(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)

  const pages: (number | 'ellipsis')[] = []
  const near = new Set<number>()
  // Always show first, last, and neighbors of current
  for (const p of [1, 2, current - 1, current, current + 1, total - 1, total]) {
    if (p >= 1 && p <= total) near.add(p)
  }
  const sorted = [...near].sort((a, b) => a - b)
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) pages.push('ellipsis')
    pages.push(sorted[i])
  }
  return pages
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
// CREDIT TRANSACTIONS
// =============================================================================

const CreditTransactionList = memo(function CreditTransactionList({
  transactions,
  page,
  totalPages,
  onPageChange,
}: {
  transactions: CreditTransaction[]
  page: number
  totalPages: number
  onPageChange: (p: number) => void
}) {
  if (transactions.length === 0 && page === 1) {
    return null
  }

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-border bg-muted/30 flex items-center gap-2">
        <Clock size={14} className="text-muted-foreground" />
        <h3 className="text-sm font-medium">Credit History</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="text-left font-medium px-4 py-2">Type</th>
              <th className="text-left font-medium px-4 py-2">Description</th>
              <th className="text-right font-medium px-4 py-2">Amount</th>
              <th className="text-right font-medium px-4 py-2">Balance</th>
              <th className="text-right font-medium px-4 py-2">When</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {transactions.map((t) => (
              <tr key={t.id} className="hover:bg-accent/50 transition-colors">
                <td className="px-4 py-2">
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium shrink-0 ${txnTypeColor(t.transaction_type)}`}>
                    {txnTypeLabel(t.transaction_type)}
                  </span>
                </td>
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground truncate max-w-[250px]">
                      {t.description}
                    </span>
                    {t.plot_id && (
                      <Link
                        to={`/plots/${t.plot_id}`}
                        className="text-[10px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
                      >
                        View plot
                      </Link>
                    )}
                  </div>
                </td>
                <td className={`px-4 py-2 text-right tabular-nums font-medium ${t.amount > 0 ? 'text-green-600 dark:text-green-400' : 'text-foreground'}`}>
                  {t.amount > 0 ? '+' : ''}{t.amount.toLocaleString()}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {t.balance_after.toLocaleString()}
                </td>
                <td className="px-4 py-2 text-right text-muted-foreground whitespace-nowrap">
                  {formatRelativeTime(t.created_at)}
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
          {buildPageWindow(page, totalPages).map((item, i) =>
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
// TOKEN DETAILS (collapsible, per-plot with expandable breakdown)
// =============================================================================

function requestTypeLabel(type: string): string {
  // Collapse sub-stages like "plot_generation:enrich" -> "Generation"
  const base = type.split(':')[0]
  switch (base) {
    case 'plot_generation': return 'Generation'
    case 'plot_update': return 'Update'
    case 'plot_chat': return 'Plot Chat'
    case 'chat': return 'Chat'
    case 'artifact': return 'Artifacts'
    case 'research_task': return 'Research'
    case 'review_artifact': return 'Review'
    case 'communication': return 'Communication'
    case 'thread_title': return 'Thread Title'
    case 'executive_summary': return 'Executive Summary'
    case 'progress_insights': return 'Insights'
    default: return base.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
  }
}

const PlotRow = memo(function PlotRow({
  row,
}: {
  row: PlotUsageRow
}) {
  const [expanded, setExpanded] = useState(false)
  const [detail, setDetail] = useState<PlotUsageDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)

  const toggle = () => {
    const next = !expanded
    setExpanded(next)
    if (next && !detail && !loading) {
      setLoading(true)
      setLoadError(false)
      api.getPlotUsage(row.plot_id)
        .then(setDetail)
        .catch(() => setLoadError(true))
        .finally(() => setLoading(false))
    }
  }

  // Merge sub-stages (e.g. "plot_generation:enrich" + "plot_generation:skeleton" -> "plot_generation")
  const typeEntries = useMemo(() => {
    if (!detail) return []
    const merged = new Map<string, { total_tokens: number; input_tokens: number; output_tokens: number; cost_cents: number; request_count: number }>()
    for (const [key, info] of Object.entries(detail.by_type)) {
      const base = key.split(':')[0]
      const existing = merged.get(base)
      if (existing) {
        existing.total_tokens += info.total_tokens
        existing.input_tokens += info.input_tokens
        existing.output_tokens += info.output_tokens
        existing.cost_cents += info.cost_cents
        existing.request_count += info.request_count
      } else {
        merged.set(base, { ...info })
      }
    }
    return [...merged.entries()].sort(([, a], [, b]) => b.total_tokens - a.total_tokens)
  }, [detail])

  return (
    <>
      <tr
        className="hover:bg-accent/50 transition-colors cursor-pointer"
        onClick={toggle}
      >
        <td className="px-3 py-2">
          <div className="flex items-center gap-1.5">
            {expanded
              ? <ChevronDown size={12} className="text-muted-foreground shrink-0" />
              : <ChevronRight size={12} className="text-muted-foreground shrink-0" />}
            <Link
              to={`/plots/${row.plot_id}`}
              className="text-[11px] text-muted-foreground hover:text-foreground truncate max-w-[220px] underline-offset-2 hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {row.plot_name}
            </Link>
          </div>
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{row.request_count}</td>
        <td className="px-3 py-2 text-right tabular-nums">{formatTokens(row.input_tokens)}</td>
        <td className="px-3 py-2 text-right tabular-nums">{formatTokens(row.output_tokens)}</td>
        <td className="px-3 py-2 text-right tabular-nums font-medium">{formatTokens(row.total_tokens)}</td>
        <td className="px-3 py-2 text-right text-muted-foreground whitespace-nowrap">{formatRelativeTime(row.last_used)}</td>
      </tr>
      {expanded && (
        loading ? (
          <tr>
            <td colSpan={6} className="px-3 py-2">
              <div className="flex items-center gap-2 pl-6 text-[11px] text-muted-foreground">
                <div className="animate-spin rounded-full h-3 w-3 border-b border-muted-foreground" />
                Loading breakdown…
              </div>
            </td>
          </tr>
        ) : loadError ? (
          <tr>
            <td colSpan={6} className="px-3 py-2 pl-9 text-[10px] text-muted-foreground">Failed to load breakdown</td>
          </tr>
        ) : typeEntries.length > 0 ? (
          typeEntries.map(([type, info]) => (
            <tr key={type} className="bg-muted/20">
              <td className="px-3 py-1.5 pl-9">
                <span className="text-[10px] text-muted-foreground">{requestTypeLabel(type)}</span>
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums text-[10px] text-muted-foreground">{info.request_count}</td>
              <td className="px-3 py-1.5 text-right tabular-nums text-[10px]">{formatTokens(info.input_tokens)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums text-[10px]">{formatTokens(info.output_tokens)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums text-[10px] font-medium">{formatTokens(info.total_tokens)}</td>
              <td className="px-3 py-1.5" />
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={6} className="px-3 py-2 pl-9 text-[10px] text-muted-foreground">No breakdown available</td>
          </tr>
        )
      )}
    </>
  )
})

const TokenDetailsSection = memo(function TokenDetailsSection({
  data,
}: {
  data: DetailedUsageData
}) {
  const [expanded, setExpanded] = useState(true)
  const rows = data.by_plot || []

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        className="w-full px-4 py-3 border-b border-border bg-muted/30 flex items-center gap-2 hover:bg-muted/50 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <ChevronDown size={14} className="text-muted-foreground" /> : <ChevronRight size={14} className="text-muted-foreground" />}
        <Activity size={14} className="text-muted-foreground" />
        <h3 className="text-sm font-medium">Token Details</h3>
        <span className="text-xs text-muted-foreground ml-auto">
          {formatTokens(data.total_tokens)} total across {rows.length} plots
        </span>
      </button>
      {expanded && rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="text-left font-medium px-3 py-2">Plot</th>
                <th className="text-right font-medium px-3 py-2">Requests</th>
                <th className="text-right font-medium px-3 py-2">Input</th>
                <th className="text-right font-medium px-3 py-2">Output</th>
                <th className="text-right font-medium px-3 py-2">Total</th>
                <th className="text-right font-medium px-3 py-2">Last Used</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <PlotRow key={r.plot_id} row={r} />
              ))}
            </tbody>
          </table>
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
        <Coins size={24} className="text-muted-foreground" />
      </div>
      <h3 className="text-lg font-medium mb-1">No usage yet</h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-4">
        Start creating plots and chatting with AI to see your credit usage here.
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
  const planTier = useAuthStore((s) => s.planTier)
  const refreshCredits = useAuthStore((s) => s.refreshCredits)

  const [creditData, setCreditData] = useState<CreditBalance | null>(null)
  const [transactions, setTransactions] = useState<CreditTransaction[]>([])
  const [txnTotal, setTxnTotal] = useState(0)
  const [txnPage, setTxnPage] = useState(1)
  const [txnPageFromRefresh, setTxnPageFromRefresh] = useState(true) // tracks whether page 1 came from initial load
  const [tokenData, setTokenData] = useState<DetailedUsageData | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  // Initial load + refresh: fetch everything
  useEffect(() => {
    setLoading(true)
    setError(null)
    Promise.all([
      api.getCredits(),
      api.getCreditTransactions(1),
      api.getDetailedUsage(1, 50),
    ])
      .then(([creditRes, txnRes, tokenRes]) => {
        setCreditData(creditRes)
        setTransactions(txnRes.transactions)
        setTxnTotal(txnRes.total)
        setTokenData(tokenRes)
        setTxnPage(1)
        setTxnPageFromRefresh(true)
      })
      .catch((err) => setError(err.message || 'Failed to load usage data'))
      .finally(() => setLoading(false))
  }, [refreshKey])

  // Credit transaction pagination (doesn't reset loading)
  useEffect(() => {
    // Skip if page 1 was set by initial load / refresh (already fetched above)
    if (txnPage === 1 && txnPageFromRefresh) return
    api.getCreditTransactions(txnPage)
      .then((txnRes) => {
        setTransactions(txnRes.transactions)
        setTxnTotal(txnRes.total)
      })
      .catch((err) => console.error('Failed to load transactions:', err))
  }, [txnPage, txnPageFromRefresh])

  const refresh = () => {
    setRefreshKey(k => k + 1)
    refreshCredits()
  }

  const txnTotalPages = Math.ceil(txnTotal / 50)

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-6xl mx-auto">
        {/* Page Header */}
        <div className="flex items-center gap-3 mb-6">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => navigate(-1)}
          >
            <ArrowLeft size={16} />
          </Button>
          <div>
            <h1 className="text-2xl font-semibold">Usage & Credits</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Track your credit balance and AI usage
            </p>
          </div>
          {!loading && (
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
        {!loading && !error && creditData && !transactions.length && !tokenData?.total_tokens && (
          <EmptyState />
        )}

        {/* Data */}
        {!loading && !error && creditData && (
          <div className="space-y-6">
            {/* Credit Balance Cards */}
            <div className="grid grid-cols-3 gap-3">
              <SummaryCard
                icon={Coins}
                label="Credit Balance"
                value={formatCredits(creditData.credit_balance)}
                subtitle={`${planTier} plan`}
              />
              <SummaryCard
                icon={Sparkles}
                label="Credits Used"
                value={formatCredits(creditData.total_credits_consumed)}
                subtitle={`of ${formatCredits(creditData.total_credits_granted)} granted`}
              />
              <SummaryCard
                icon={CreditCard}
                label="Plan"
                value={planTier.charAt(0).toUpperCase() + planTier.slice(1)}
                subtitle={
                  creditData.credit_balance <= LOW_CREDIT_THRESHOLD
                    ? 'Low balance — consider upgrading'
                    : undefined
                }
              />
            </div>

            {/* Buy Credits CTA */}
            {creditData.credit_balance <= LOW_CREDIT_THRESHOLD && (
              <div className="border border-amber-200 dark:border-amber-800 rounded-lg p-4 bg-amber-50 dark:bg-amber-950/30 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
                    {creditData.credit_balance <= 0 ? 'Out of credits' : 'Running low on credits'}
                  </p>
                  <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                    {creditData.credit_balance <= 0
                      ? 'Purchase credits to continue using AI features.'
                      : `Only ${formatCredits(creditData.credit_balance)} credits remaining.`}
                  </p>
                </div>
                <Button size="sm" onClick={() => navigate('/billing')}>
                  Buy Credits
                </Button>
              </div>
            )}

            {/* Credit Transaction History */}
            <CreditTransactionList
              transactions={transactions}
              page={txnPage}
              totalPages={txnTotalPages}
              onPageChange={(p) => { setTxnPageFromRefresh(false); setTxnPage(p) }}
            />

            {/* Token Details (collapsible) */}
            {tokenData && tokenData.total_tokens > 0 && (
              <TokenDetailsSection data={tokenData} />
            )}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
