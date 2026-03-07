// =============================================================================
// EXPLORE PAGE — Public gallery of shared plots
// =============================================================================

import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Clock, Eye, LayoutGrid, Loader2, Search, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Logo, SparkIcon } from '@/components/icons'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { CATEGORIES, getStarterPlaybook } from '@/data'
import { toast } from 'sonner'
import type { ExplorePlot } from '@/types'

// =============================================================================
// INTENT CONFIG — 6 consolidated tabs mapping to multiple backend intents
// =============================================================================

const CATEGORY_TABS = [
  { value: '', label: 'All', backendIntents: [] as string[] },
  ...CATEGORIES.map(c => ({
    value: c.value,
    label: c.label,
    backendIntents: c.backendIntents,
  })),
] as const

const INTENT_COLORS: Record<string, string> = {
  build: 'bg-blue-500/10 text-blue-600',
  launch: 'bg-orange-500/10 text-orange-600',
  campaign: 'bg-purple-500/10 text-purple-600',
  roadmap: 'bg-emerald-500/10 text-emerald-600',
  event: 'bg-pink-500/10 text-pink-600',
  learn: 'bg-amber-500/10 text-amber-600',
  research: 'bg-teal-500/10 text-teal-600',
  travel: 'bg-sky-500/10 text-sky-600',
  personal: 'bg-cyan-500/10 text-cyan-600',
  ops: 'bg-slate-500/10 text-slate-600',
  pipeline: 'bg-indigo-500/10 text-indigo-600',
  create: 'bg-rose-500/10 text-rose-600',
}

const PAGE_SIZE = 20
const EXPLORE_USE_CASE_BY_TAB: Record<string, string> = {
  build: 'ship-mvp',
  launch: 'launch-execution',
  organize: 'agent-ops',
}

// =============================================================================
// PLOT CARD
// =============================================================================

function PlotCard({ plot }: { plot: ExplorePlot }) {
  const progress = plot.total_tasks > 0
    ? Math.round((plot.completed_tasks / plot.total_tasks) * 100)
    : 0

  return (
    <Link
      to={`/share/${plot.share_token}`}
      className="group block rounded-xl border border-border bg-card hover:border-primary/30 hover:shadow-md transition-all duration-200"
    >
      {/* Cover image or gradient */}
      {plot.cover_image_url ? (
        <div className="h-32 rounded-t-xl overflow-hidden">
          <img
            src={plot.cover_image_url}
            alt=""
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        </div>
      ) : (
        <div className="h-20 rounded-t-xl bg-gradient-to-br from-primary/5 to-primary/10" />
      )}

      <div className="p-4 space-y-3">
        {/* Title + intent */}
        <div>
          <h3 className="text-sm font-semibold text-foreground line-clamp-2 group-hover:text-primary transition-colors">
            {plot.name}
          </h3>
          {plot.description && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{plot.description}</p>
          )}
        </div>

        {/* Intent badge */}
        {plot.intent && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full capitalize ${INTENT_COLORS[plot.intent] || 'bg-muted text-muted-foreground'}`}>
              {plot.intent}
            </span>
          </div>
        )}

        {/* Stats row */}
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <LayoutGrid className="size-3" />
            {plot.total_tasks} tasks
          </span>
          {plot.duration_days && (
            <span className="flex items-center gap-1">
              <Clock className="size-3" />
              {plot.duration_days}d
            </span>
          )}
          <span className="flex items-center gap-1">
            <Eye className="size-3" />
            {plot.view_count}
          </span>
          {plot.plot_score != null && plot.plot_score > 0 && (
            <span className="ml-auto flex items-center gap-1 text-primary font-medium">
              <Sparkles className="size-3" />
              {plot.plot_score}
            </span>
          )}
        </div>

        {/* Progress bar */}
        {plot.total_tasks > 0 && (
          <div className="space-y-1">
            <div className="h-1 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary/60 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-[10px] text-muted-foreground">
              {plot.completed_tasks}/{plot.total_tasks} complete
            </p>
          </div>
        )}

        {/* Creator */}
        {plot.created_by_name && (
          <p className="text-[10px] text-muted-foreground">by {plot.created_by_name}</p>
        )}
      </div>
    </Link>
  )
}

// =============================================================================
// EXPLORE PAGE
// =============================================================================

export function ExplorePage() {
  const navigate = useNavigate()
  const { isAuthenticated } = useAuthStore()
  const [plots, setPlots] = useState<ExplorePlot[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [selectedTab, setSelectedTab] = useState('')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')

  const activeTab = useMemo(
    () => CATEGORY_TABS.find((tab) => tab.value === selectedTab) ?? CATEGORY_TABS[0],
    [selectedTab]
  )
  const activeIntents = activeTab.backendIntents
  const intentParam = activeIntents[0]
  const signupUseCase = EXPLORE_USE_CASE_BY_TAB[selectedTab] || 'launch-execution'
  const signupPlaybook = getStarterPlaybook(signupUseCase)
  const signupHref = useMemo(() => {
    const params = new URLSearchParams({ source: 'explore' })
    params.set('use_case', signupUseCase)
    return `/signup?${params.toString()}`
  }, [signupUseCase])

  const fetchPlots = useCallback(async ({ offset = 0, reset = false }: { offset?: number; reset?: boolean } = {}) => {
    const isInitial = reset || offset === 0
    if (isInitial) setLoading(true)
    else setLoadingMore(true)

    try {
      const result = await api.getExplorePlots({
        intent: intentParam,
        search: search || undefined,
        limit: PAGE_SIZE,
        offset,
      })
      if (reset) {
        setPlots(result)
      } else {
        setPlots(prev => [...prev, ...result])
      }
      setHasMore(result.length === PAGE_SIZE)
    } catch {
      toast.error('Failed to load plots')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [intentParam, search])

  // Fetch on filter change
  useEffect(() => {
    setPlots([])
    setHasMore(true)
    void fetchPlots({ reset: true, offset: 0 })
  }, [fetchPlots])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setSearch(searchInput)
  }

  const displayPlots = useMemo(
    () => (activeIntents.length > 1 ? plots.filter((plot) => !plot.intent || activeIntents.includes(plot.intent)) : plots),
    [activeIntents, plots]
  )

  return (
    <div className="min-h-dvh bg-background">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="max-w-6xl mx-auto px-5 flex items-center h-14 gap-4">
          <Link to="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
            <Logo size={22} />
            <span className="text-sm font-semibold text-foreground">Plot</span>
          </Link>

          <div className="flex-1" />

          {isAuthenticated ? (
            <Button variant="outline" size="sm" onClick={() => navigate('/plots')}>
              My Plots
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => navigate('/login?source=explore')}>
                Log in
              </Button>
              <Button size="sm" onClick={() => navigate(signupHref)} className="gap-1.5">
                <SparkIcon size={14} />
                Start with {signupPlaybook?.label || 'Launch Execution'}
              </Button>
            </div>
          )}
        </div>
      </header>

      {/* Hero */}
      <div className="max-w-6xl mx-auto px-5 pt-10 pb-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5" />
          Agent-powered workflows teams can borrow and adapt
        </div>
        <h1 className="mt-4 text-3xl font-semibold text-foreground">See how teams deploy agents to ship real work</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Explore agent-powered launches, builds, campaigns, and operations from the community. Open one to see how agents
          executed, then deploy your own with the same mission structure.
        </p>

        <div className="mt-5 flex flex-wrap gap-2">
          <div className="rounded-full bg-muted px-3 py-1.5 text-xs text-muted-foreground">Launch execution</div>
          <div className="rounded-full bg-muted px-3 py-1.5 text-xs text-muted-foreground">MVP build plans</div>
          <div className="rounded-full bg-muted px-3 py-1.5 text-xs text-muted-foreground">Campaign systems</div>
          <div className="rounded-full bg-muted px-3 py-1.5 text-xs text-muted-foreground">Client delivery</div>
        </div>

        {!isAuthenticated && (
          <div className="mt-5 flex flex-wrap gap-3">
            <Button onClick={() => navigate(signupHref)} className="gap-2">
              Start with {signupPlaybook?.label || 'Launch Execution'}
              <ArrowRight className="size-4" />
            </Button>
            <Button variant="outline" onClick={() => navigate('/templates')}>
              Browse templates
            </Button>
          </div>
        )}

        {/* Search */}
        <form onSubmit={handleSearch} className="mt-5 flex gap-2 max-w-md">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              placeholder="Search plots..."
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              className="pl-9"
            />
          </div>
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
        </form>

        {/* Category filter tabs */}
        <div className="mt-4 flex items-center gap-1.5 flex-wrap">
          {CATEGORY_TABS.map(tab => (
            <button
              key={tab.value}
              onClick={() => setSelectedTab(tab.value)}
              className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                selectedTab === tab.value
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-muted-foreground border-border hover:border-primary/30 hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      <div className="max-w-6xl mx-auto px-5 pb-16">
        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : displayPlots.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-muted-foreground text-sm">No plots found</p>
            {(search || selectedTab) && (
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => { setSearch(''); setSearchInput(''); setSelectedTab('') }}>
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {displayPlots.map(plot => (
                <PlotCard key={plot.id} plot={plot} />
              ))}
            </div>

            {hasMore && (
              <div className="flex justify-center mt-8">
                <Button
                  variant="outline"
                  onClick={() => void fetchPlots({ offset: plots.length })}
                  disabled={loadingMore}
                >
                  {loadingMore ? (
                    <>
                      <Loader2 className="size-4 mr-2 animate-spin" />
                      Loading...
                    </>
                  ) : (
                    'Load more'
                  )}
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {/* CTA footer */}
      <div className="border-t border-border bg-muted/30">
        <div className="max-w-4xl mx-auto px-5 py-12 text-center">
          <div className="flex items-center justify-center gap-2 mb-3">
            <Logo size={20} />
            <span className="text-sm font-semibold text-foreground">Plot</span>
          </div>
          <p className="text-muted-foreground text-sm mb-5">
            Stop starting from scratch. Deploy agents on a proven mission structure and start shipping immediately.
          </p>
          <Link
            to={isAuthenticated ? '/' : signupHref}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:opacity-90 transition-opacity"
          >
            <SparkIcon size={14} />
            Start with {signupPlaybook?.label || 'Launch Execution'}
          </Link>
        </div>
      </div>
    </div>
  )
}
