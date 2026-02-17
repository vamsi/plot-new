// =============================================================================
// EXPLORE PAGE — Public gallery of shared plans
// =============================================================================

import { useState, useEffect, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Search, Clock, LayoutGrid, Eye, Loader2, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Logo, SparkIcon } from '@/components/icons'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { toast } from 'sonner'
import type { ExplorePlan } from '@/types'

// =============================================================================
// INTENT CONFIG
// =============================================================================

const INTENT_TABS = [
  { value: '', label: 'All' },
  { value: 'build', label: 'Build' },
  { value: 'launch', label: 'Launch' },
  { value: 'campaign', label: 'Campaign' },
  { value: 'roadmap', label: 'Roadmap' },
  { value: 'event', label: 'Event' },
  { value: 'learn', label: 'Learn' },
  { value: 'personal', label: 'Personal' },
  { value: 'ops', label: 'Ops' },
  { value: 'pipeline', label: 'Pipeline' },
  { value: 'create', label: 'Create' },
] as const

const INTENT_COLORS: Record<string, string> = {
  build: 'bg-blue-500/10 text-blue-600',
  launch: 'bg-orange-500/10 text-orange-600',
  campaign: 'bg-purple-500/10 text-purple-600',
  roadmap: 'bg-emerald-500/10 text-emerald-600',
  event: 'bg-pink-500/10 text-pink-600',
  learn: 'bg-amber-500/10 text-amber-600',
  personal: 'bg-cyan-500/10 text-cyan-600',
  ops: 'bg-slate-500/10 text-slate-600',
  pipeline: 'bg-indigo-500/10 text-indigo-600',
  create: 'bg-rose-500/10 text-rose-600',
}

const PAGE_SIZE = 20

// =============================================================================
// PLAN CARD
// =============================================================================

function PlanCard({ plan }: { plan: ExplorePlan }) {
  const progress = plan.total_cards > 0
    ? Math.round((plan.completed_cards / plan.total_cards) * 100)
    : 0

  return (
    <Link
      to={`/share/${plan.share_token}`}
      className="group block rounded-xl border border-border bg-card hover:border-primary/30 hover:shadow-md transition-all duration-200"
    >
      {/* Cover image or gradient */}
      {plan.cover_image_url ? (
        <div className="h-32 rounded-t-xl overflow-hidden">
          <img
            src={plan.cover_image_url}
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
            {plan.name}
          </h3>
          {plan.description && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{plan.description}</p>
          )}
        </div>

        {/* Tags row */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {plan.intent && (
            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full capitalize ${INTENT_COLORS[plan.intent] || 'bg-muted text-muted-foreground'}`}>
              {plan.intent}
            </span>
          )}
          {plan.tags.slice(0, 2).map(tag => (
            <span key={tag} className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">
              {tag}
            </span>
          ))}
        </div>

        {/* Stats row */}
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <LayoutGrid className="size-3" />
            {plan.total_cards} tasks
          </span>
          {plan.duration_days && (
            <span className="flex items-center gap-1">
              <Clock className="size-3" />
              {plan.duration_days}d
            </span>
          )}
          <span className="flex items-center gap-1">
            <Eye className="size-3" />
            {plan.view_count}
          </span>
          {plan.plan_score != null && plan.plan_score > 0 && (
            <span className="ml-auto flex items-center gap-1 text-primary font-medium">
              <Sparkles className="size-3" />
              {plan.plan_score}
            </span>
          )}
        </div>

        {/* Progress bar */}
        {plan.total_cards > 0 && (
          <div className="space-y-1">
            <div className="h-1 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary/60 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-[10px] text-muted-foreground">
              {plan.completed_cards}/{plan.total_cards} complete
            </p>
          </div>
        )}

        {/* Creator */}
        {plan.created_by_name && (
          <p className="text-[10px] text-muted-foreground">by {plan.created_by_name}</p>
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
  const [plans, setPlans] = useState<ExplorePlan[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [intent, setIntent] = useState('')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')

  const fetchPlans = useCallback(async (reset = false) => {
    const isInitial = reset || plans.length === 0
    if (isInitial) setLoading(true)
    else setLoadingMore(true)

    try {
      const offset = reset ? 0 : plans.length
      const result = await api.getExplorePlans({
        intent: intent || undefined,
        search: search || undefined,
        limit: PAGE_SIZE,
        offset,
      })
      if (reset) {
        setPlans(result)
      } else {
        setPlans(prev => [...prev, ...result])
      }
      setHasMore(result.length === PAGE_SIZE)
    } catch {
      toast.error('Failed to load plans')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [intent, search, plans.length])

  // Fetch on filter change
  useEffect(() => {
    setPlans([])
    setHasMore(true)
    fetchPlans(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent, search])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setSearch(searchInput)
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="max-w-6xl mx-auto px-5 flex items-center h-14 gap-4">
          <Link to="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
            <Logo size={22} />
            <span className="text-sm font-semibold text-foreground">Plot</span>
          </Link>

          <div className="flex-1" />

          {isAuthenticated ? (
            <Button variant="outline" size="sm" onClick={() => navigate('/plans')}>
              My Plans
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => navigate('/login')}>
                Log in
              </Button>
              <Button size="sm" onClick={() => navigate('/signup')} className="gap-1.5">
                <SparkIcon size={14} />
                Get Started
              </Button>
            </div>
          )}
        </div>
      </header>

      {/* Hero */}
      <div className="max-w-6xl mx-auto px-5 pt-10 pb-6">
        <h1 className="text-2xl font-bold text-foreground">Explore Plans</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Discover AI-generated plans from the community. Use any as a template for your own.
        </p>

        {/* Search */}
        <form onSubmit={handleSearch} className="mt-5 flex gap-2 max-w-md">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              placeholder="Search plans..."
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              className="pl-9"
            />
          </div>
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
        </form>

        {/* Intent filter tabs */}
        <div className="mt-4 flex items-center gap-1.5 flex-wrap">
          {INTENT_TABS.map(tab => (
            <button
              key={tab.value}
              onClick={() => setIntent(tab.value)}
              className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                intent === tab.value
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
        ) : plans.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-muted-foreground text-sm">No plans found</p>
            {(search || intent) && (
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => { setSearch(''); setSearchInput(''); setIntent('') }}>
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {plans.map(plan => (
                <PlanCard key={plan.id} plan={plan} />
              ))}
            </div>

            {hasMore && (
              <div className="flex justify-center mt-8">
                <Button
                  variant="outline"
                  onClick={() => fetchPlans(false)}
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
            Describe any goal. Get a real plan with tasks, phases, and deadlines.
          </p>
          <Link
            to={isAuthenticated ? '/' : '/signup'}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:opacity-90 transition-opacity"
          >
            <SparkIcon size={14} />
            Create your own plan
          </Link>
        </div>
      </div>
    </div>
  )
}
