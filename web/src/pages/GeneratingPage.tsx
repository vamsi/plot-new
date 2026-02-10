// =============================================================================
// GENERATING PAGE — Live Kanban board during AI plan generation
// =============================================================================
//
// Shows real-time progress as the plan generates:
//   1. Centered loading with elapsed timer + rotating messages (~0-3s)
//   2. Skeleton shimmer columns appear (from classification.group_target)
//   3. Heartbeat events keep elapsed timer ticking during long LLM call
//   4. Phase columns + cards animate in when Planner completes
//   5. "Plan ready!" → redirect to full PlanPage
//
// Three entry modes:
//   A) Fresh navigation (from NewPlanPage) — no planId in URL
//   B) Refresh with planId in URL — check status, poll or redirect
//   C) Refresh without planId — check session storage for planId
//
// =============================================================================

import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate, useLocation, useParams } from 'react-router-dom'
import { useWorkspace } from '@/providers/workspace-provider'
import { api } from '@/lib/api'
import { Logo, SparkIcon, CheckIcon } from '@/components/icons'
import { CONFIG } from '@/config'
import { CARD } from '@/constants'
import type { AIGeneratePlanRequest, Card, Phase } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

type GenerationStatus = 'idle' | 'generating' | 'polling' | 'complete' | 'error'

interface GenerationState {
  status: GenerationStatus
  phases: Phase[]
  cards: Card[]
  skeletonCount: number
  cardTarget: number
  planTitle: string
  statusMessage: string
  planId: string | null
  error: string | null
}

interface GenerationParams {
  prompt: string
  budget?: number
  complexity?: string
  intent?: string
  cardTarget?: number
  planId?: string
}

// Session storage key for generation state
const STORAGE_KEY = 'plane_generation_state'

// Polling interval for checking plan status on refresh
const POLL_INTERVAL_MS = 3000

// Rotating messages shown while LLM is working (cycled every 5s)
const PROGRESS_MESSAGES = [
  'Building plan structure...',
  'Detailing cards with priorities and estimates...',
  'Adding checklists and acceptance criteria...',
  'Mapping dependencies between tasks...',
  'Assigning roles and tags...',
  'Almost there — finalizing card details...',
  'Generating attachment suggestions...',
  'This can take 30-60 seconds for detailed plans...',
  'Still working — large plans take longer...',
]

// =============================================================================
// HELPERS
// =============================================================================

function saveToSession(params: GenerationParams): void {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(params))
}

function loadFromSession(): GenerationParams | null {
  const stored = sessionStorage.getItem(STORAGE_KEY)
  if (!stored) return null
  try {
    return JSON.parse(stored)
  } catch {
    return null
  }
}

function clearSession(): void {
  sessionStorage.removeItem(STORAGE_KEY)
}

function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}m ${s}s`
}

// =============================================================================
// SKELETON BOARD — Shimmer columns while waiting for Planner
// =============================================================================

function SkeletonBoard({ columnCount }: { columnCount: number }) {
  return (
    <div className="p-5 pb-8 overflow-x-auto">
      <div className="flex gap-6">
        {Array.from({ length: columnCount }).map((_, i) => (
          <div
            key={i}
            style={{ width: CARD.COLUMN_WIDTH }}
            className="flex-shrink-0 flex flex-col animate-pulse"
          >
            {/* Column header skeleton */}
            <div className="flex items-center gap-2 mb-4 px-1">
              <div className="h-5 w-28 bg-muted rounded" />
              <div className="h-4 w-4 bg-muted rounded" />
            </div>
            {/* Card skeletons */}
            {Array.from({ length: 3 + (i % 2) }).map((_, j) => (
              <div
                key={j}
                className="mb-2 rounded-lg border border-border bg-card p-4 space-y-3"
              >
                <div className="h-4 w-3/4 bg-muted rounded" />
                <div className="h-3 w-1/2 bg-muted/60 rounded" />
                <div className="h-3 w-1/3 bg-muted/40 rounded" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

// =============================================================================
// LIVE BOARD — Real columns + animated cards during generation
// =============================================================================

interface LiveBoardProps {
  phases: Phase[]
  cards: Card[]
  enrichedTitles: Set<string>
  cardRefs: React.MutableRefObject<Map<string, HTMLDivElement>>
}

function LiveBoard({ phases, cards, enrichedTitles, cardRefs }: LiveBoardProps) {
  return (
    <div className="p-5 pb-8 overflow-x-auto h-full">
      <div className="flex gap-6">
        {phases.map((phase, idx) => {
          const phaseCards = cards.filter(c => c.phase_id === phase.id)
          return (
            <div
              key={phase.id}
              style={{ width: CARD.COLUMN_WIDTH, animationDelay: `${idx * 60}ms` }}
              className="flex-shrink-0 flex flex-col animate-in fade-in slide-in-from-bottom-2 duration-300"
            >
              {/* Column Header */}
              <div className="flex items-center gap-2 mb-4 px-1">
                <span
                  className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded"
                  style={{ color: phase.color, backgroundColor: `${phase.color}15` }}
                >
                  {phase.name}
                </span>
                <span className="text-sm text-muted-foreground">{phaseCards.length}</span>
              </div>

              {/* Cards */}
              <div className="flex-1 space-y-2">
                {phaseCards.map((card, cardIdx) => (
                  <div
                    key={card.id}
                    ref={(el) => { if (el) cardRefs.current.set(card.title, el) }}
                    style={{ animationDelay: `${cardIdx * 40}ms` }}
                    className="relative animate-in fade-in slide-in-from-bottom-1 duration-200 rounded-lg border border-border bg-card p-4 cursor-default"
                  >
                    <h4 className="text-sm font-medium text-foreground leading-snug">
                      {card.title}
                    </h4>
                    {/* Glow overlay — layered effect: outer glow + border highlight + shimmer */}
                    {enrichedTitles.has(card.title) && (
                      <>
                        {/* Outer glow */}
                        <div
                          className="absolute inset-0 rounded-[inherit] pointer-events-none"
                          style={{
                            animation: 'cardGlow 2.4s ease-out forwards',
                          }}
                        />
                        {/* Border highlight */}
                        <div
                          className="absolute inset-0 rounded-[inherit] pointer-events-none"
                          style={{
                            border: '1.5px solid rgba(99, 102, 241, 0.5)',
                            animation: 'cardGlowBorder 2.4s ease-out forwards',
                          }}
                        />
                        {/* Shimmer sweep */}
                        <div
                          className="absolute inset-0 rounded-[inherit] pointer-events-none overflow-hidden"
                          style={{ animation: 'cardGlowBorder 2.4s ease-out forwards' }}
                        >
                          <div
                            className="absolute inset-0"
                            style={{
                              background: 'linear-gradient(90deg, transparent 0%, rgba(139, 92, 246, 0.12) 40%, rgba(99, 102, 241, 0.18) 50%, rgba(139, 92, 246, 0.12) 60%, transparent 100%)',
                              animation: 'cardGlowShimmer 1.2s ease-in-out 0.2s forwards',
                            }}
                          />
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export function GeneratingPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { planId: urlPlanId } = useParams<{ planId?: string }>()
  const { workspaceSlug } = useWorkspace()

  // Prevent double generation on React strict mode / fast refresh
  const generationStarted = useRef(false)

  // Generation state
  const [state, setState] = useState<GenerationState>({
    status: 'idle',
    phases: [],
    cards: [],
    skeletonCount: 0,
    cardTarget: 0,
    planTitle: '',
    statusMessage: '',
    planId: urlPlanId || null,
    error: null,
  })

  // Elapsed time counter (frontend-side, ticks every second)
  const [elapsed, setElapsed] = useState(0)
  const elapsedRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (state.status === 'generating') {
      elapsedRef.current = setInterval(() => {
        setElapsed(prev => prev + 1)
      }, 1000)
      return () => {
        if (elapsedRef.current) clearInterval(elapsedRef.current)
      }
    } else {
      if (elapsedRef.current) {
        clearInterval(elapsedRef.current)
        elapsedRef.current = null
      }
    }
  }, [state.status])

  // Rotating progress message (changes every 5s during generation)
  const [messageIndex, setMessageIndex] = useState(0)

  useEffect(() => {
    if (state.status !== 'generating' || state.phases.length > 0) return
    const interval = setInterval(() => {
      setMessageIndex(prev => (prev + 1) % PROGRESS_MESSAGES.length)
    }, 5000)
    return () => clearInterval(interval)
  }, [state.status, state.phases.length])

  // Track which card titles have been enriched (for glow animation)
  const [enrichedTitles, setEnrichedTitles] = useState<Set<string>>(new Set())

  // Refs for card DOM elements (keyed by title) — used for auto-scroll
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map())

  // Staggered card animation — reveal cards one-by-one
  const [visibleCardCount, setVisibleCardCount] = useState(0)

  useEffect(() => {
    if (state.cards.length > visibleCardCount) {
      const timer = setTimeout(() => {
        setVisibleCardCount(prev => prev + 1)
      }, 80)
      return () => clearTimeout(timer)
    }
  }, [state.cards.length, visibleCardCount])

  const visibleCards = state.cards.slice(0, visibleCardCount)

  // Get params from location.state or session storage
  const getParams = useCallback((): GenerationParams | null => {
    if (location.state?.prompt) {
      const params: GenerationParams = {
        prompt: location.state.prompt,
        budget: location.state.budget,
        complexity: location.state.complexity,
        intent: location.state.intent,
        cardTarget: location.state.cardTarget,
      }
      saveToSession(params)
      return params
    }
    return loadFromSession()
  }, [location.state])

  // Update URL to include planId without navigation
  const updateUrlWithPlanId = useCallback((planId: string) => {
    const newPath = `/${workspaceSlug}/plans/${planId}/generating`
    window.history.replaceState(null, '', newPath)
  }, [workspaceSlug])

  // Poll plan status (for refresh recovery)
  const pollPlanStatus = useCallback(async (planId: string) => {
    setState(prev => ({ ...prev, status: 'polling', planId, statusMessage: 'Checking generation progress...' }))

    const poll = async () => {
      try {
        const result = await api.getPlanStatus(workspaceSlug, planId)

        if (result.status === 'active') {
          setState(prev => ({
            ...prev,
            status: 'complete',
            planId,
            statusMessage: 'Plan ready!',
          }))
          clearSession()
          return true
        }

        if (result.status === 'failed') {
          setState(prev => ({
            ...prev,
            status: 'error',
            error: 'Plan generation failed. Please try again.',
          }))
          clearSession()
          return true
        }

        return false
      } catch {
        return false
      }
    }

    if (await poll()) return

    const interval = setInterval(async () => {
      if (await poll()) {
        clearInterval(interval)
      }
    }, POLL_INTERVAL_MS)

    const timeout = setTimeout(() => {
      clearInterval(interval)
      setState(prev => {
        if (prev.status === 'polling') {
          return { ...prev, status: 'error', error: 'Generation timed out. Please try again.' }
        }
        return prev
      })
    }, 5 * 60 * 1000)

    return () => {
      clearInterval(interval)
      clearTimeout(timeout)
    }
  }, [workspaceSlug])

  // Start generation with SSE
  const startGeneration = useCallback(async (params: GenerationParams) => {
    setState(prev => ({ ...prev, status: 'generating', error: null, statusMessage: 'Starting...' }))
    setElapsed(0)

    const request: AIGeneratePlanRequest = {
      prompt: params.prompt,
      budget: params.budget,
      stream: true,
      complexity: params.complexity as AIGeneratePlanRequest['complexity'],
      intent: params.intent as AIGeneratePlanRequest['intent'],
      card_target: params.cardTarget,
    }

    try {
      const url = `${CONFIG.API_BASE_URL}/workspaces/${workspaceSlug}/ai/generate`
      const token = localStorage.getItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN)

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(request),
      })

      if (!response.ok) {
        const error = await response.json().catch(() => ({}))
        const friendly =
          response.status === 422
            ? 'Your input couldn\'t be processed. Try shortening or simplifying your prompt.'
            : response.status === 429
              ? 'Too many requests — please wait a moment and try again.'
              : response.status >= 500
                ? 'Our servers hit a snag. Please try again in a few seconds.'
                : error.detail || 'Something unexpected happened. Please try again.'
        throw new Error(friendly)
      }

      if (!response.body) {
        throw new Error('No response body')
      }

      // Process SSE stream
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const event = JSON.parse(line.slice(6))

              if (event.type === 'plan_created') {
                const newPlanId = event.data?.plan_id
                if (newPlanId) {
                  setState(prev => ({ ...prev, planId: newPlanId }))
                  updateUrlWithPlanId(newPlanId)
                  const sessionParams = loadFromSession()
                  if (sessionParams) {
                    saveToSession({ ...sessionParams, planId: newPlanId })
                  }
                }
              } else if (event.type === 'status') {
                setState(prev => ({ ...prev, statusMessage: event.message || '' }))
              } else if (event.type === 'classification') {
                setState(prev => ({
                  ...prev,
                  planTitle: event.data?.title || prev.planTitle,
                  skeletonCount: event.data?.group_target || prev.skeletonCount,
                  cardTarget: event.data?.card_target || prev.cardTarget,
                  statusMessage: 'Generating cards...',
                }))
              } else if (event.type === 'heartbeat') {
                // Heartbeat from server — confirms generation is alive.
                // We track our own elapsed frontend-side, but this is proof
                // the backend task hasn't crashed.
              } else if (event.type === 'phase') {
                setState(prev => ({
                  ...prev,
                  phases: [...prev.phases, {
                    id: event.data.id,
                    name: event.data.name,
                    color: event.data.color || '#3B82F6',
                    weeks: '',
                    progress: 0,
                  }],
                }))
              } else if (event.type === 'card') {
                setState(prev => ({
                  ...prev,
                  cards: [...prev.cards, {
                    id: crypto.randomUUID(),
                    title: event.data.title,
                    phase_id: event.data.phase_id,
                    priority: event.data.priority || 'medium',
                    status: event.data.status || 'todo',
                    order: prev.cards.length,
                    tags: event.data.tags || [],
                    plan_id: prev.planId || '',
                    ai_generated: true,
                    ai_suggestions: {},
                    is_done: false,
                    dependency_ids: [],
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                  }],
                }))
              } else if (event.type === 'card_enriched') {
                const titles: string[] = event.data?.titles || []
                if (titles.length > 0) {
                  setEnrichedTitles(prev => {
                    const next = new Set(prev)
                    for (const t of titles) next.add(t)
                    return next
                  })
                  // Scroll the first card of this batch into view
                  const firstTitle = titles[0]
                  setTimeout(() => {
                    const el = cardRefs.current.get(firstTitle)
                    if (el) {
                      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
                    }
                  }, 100)
                }
              } else if (event.type === 'complete') {
                const completePlanId = event.data?.plan_id
                if (completePlanId) {
                  setState(prev => ({
                    ...prev,
                    status: 'complete',
                    planId: completePlanId,
                    planTitle: event.data?.title || prev.planTitle,
                    statusMessage: 'Plan ready!',
                  }))
                  clearSession()
                } else {
                  throw new Error('No plan ID in complete event')
                }
              } else if (event.type === 'error') {
                throw new Error(event.message || 'Generation failed')
              }
            } catch (e) {
              if (e instanceof Error && e.message !== 'Unexpected end of JSON input') {
                throw e
              }
            }
          }
        }
      }

      // Stream ended — check if we got a complete event
      setState(prev => {
        if (prev.status === 'complete' || prev.planId) {
          return prev
        }
        return { ...prev, status: 'error', error: 'Generation ended unexpectedly' }
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Something unexpected happened. Please try again.'
      setState(prev => ({ ...prev, status: 'error', error: message }))
      clearSession()
    }
  }, [workspaceSlug, updateUrlWithPlanId])

  // Initialize on mount
  useEffect(() => {
    if (generationStarted.current) return
    generationStarted.current = true

    // (B) Refresh with planId in URL — check status
    if (urlPlanId) {
      pollPlanStatus(urlPlanId)
      return
    }

    // (A) Fresh navigation — has location.state with prompt
    if (location.state?.prompt) {
      const params = getParams()
      if (params) {
        startGeneration(params)
        return
      }
    }

    // (C) Refresh without planId — check session storage
    const sessionParams = loadFromSession()
    if (sessionParams?.planId) {
      pollPlanStatus(sessionParams.planId)
      return
    }

    if (sessionParams) {
      clearSession()
    }

    navigate(`/${workspaceSlug}/new`, { replace: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Navigate to plan when complete
  useEffect(() => {
    if (state.status === 'complete' && state.planId) {
      const timer = setTimeout(() => {
        navigate(`/${workspaceSlug}/plans/${state.planId}`, { replace: true })
      }, 2000)
      return () => clearTimeout(timer)
    }
  }, [state.status, state.planId, navigate, workspaceSlug])

  // Get current params for display
  const params = getParams()
  const displayPrompt = state.planTitle || params?.prompt || 'Your plan'

  // =============================================================================
  // RENDER: Error State
  // =============================================================================

  if (state.status === 'error') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-background">
        <div className="text-center max-w-md">
          <div className="w-16 h-16 rounded-2xl bg-destructive/10 border border-destructive/20 flex items-center justify-center mx-auto mb-6">
            <span className="text-2xl text-destructive font-bold">!</span>
          </div>
          <h1 className="text-2xl font-semibold text-foreground mb-2">
            Something went wrong
          </h1>
          <p className="text-sm text-muted-foreground mb-6">
            {state.error}
          </p>
          <button
            onClick={() => {
              clearSession()
              navigate(`/${workspaceSlug}/new`)
            }}
            className="text-primary hover:underline"
          >
            Try again
          </button>
        </div>
      </div>
    )
  }

  // =============================================================================
  // RENDER: Polling state (refresh recovery) — simple loading
  // =============================================================================

  if (state.status === 'polling') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-background">
        <div className="text-center max-w-md">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-6">
            <SparkIcon size={28} className="animate-pulse" />
          </div>
          <h1 className="text-2xl font-semibold text-foreground mb-2">
            Resuming generation
          </h1>
          <p className="text-sm text-muted-foreground">
            Checking generation progress...
          </p>
        </div>
      </div>
    )
  }

  // =============================================================================
  // RENDER: Live Kanban Board (or loading state while waiting for cards)
  // =============================================================================

  const isComplete = state.status === 'complete'
  const totalCards = state.cards.length
  const hasBoard = state.phases.length > 0
  const isWaitingForPlanner = state.status === 'generating' && !hasBoard && state.skeletonCount > 0

  // The current rotating message (only used during the long LLM wait)
  const rotatingMessage = PROGRESS_MESSAGES[messageIndex]

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Header */}
      <header className="border-b border-border px-6 py-4 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Logo size={24} />
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-foreground truncate">
              {displayPrompt.length > 80 ? displayPrompt.slice(0, 80) + '...' : displayPrompt}
            </h1>
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              {isComplete ? (
                <span>Generation complete</span>
              ) : (
                <>
                  <span>{state.statusMessage}</span>
                  {totalCards > 0 && (
                    <span>{totalCards} card{totalCards !== 1 ? 's' : ''}</span>
                  )}
                  {state.phases.length > 0 && (
                    <span>{state.phases.length} phase{state.phases.length !== 1 ? 's' : ''}</span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {isComplete ? (
            <div className="flex items-center gap-2 text-sm text-success animate-in fade-in duration-300">
              <CheckIcon size={16} />
              <span className="font-medium">Plan ready!</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              <span className="text-sm text-muted-foreground">
                Generating {elapsed > 0 && `(${formatElapsed(elapsed)})`}
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Board area */}
      <div className="flex-1 overflow-hidden">
        {hasBoard ? (
          /* Real columns + animated cards */
          <LiveBoard phases={state.phases} cards={visibleCards} enrichedTitles={enrichedTitles} cardRefs={cardRefs} />
        ) : isWaitingForPlanner ? (
          /* Skeleton columns + overlay with progress info */
          <div className="relative h-full">
            <SkeletonBoard columnCount={state.skeletonCount} />
            {/* Floating progress overlay */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="bg-card/95 backdrop-blur-xs border border-border rounded-2xl p-8 shadow-lg max-w-sm text-center pointer-events-auto">
                <div className="w-14 h-14 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-5">
                  <SparkIcon size={26} className="animate-pulse" />
                </div>
                <h2 className="text-base font-semibold text-foreground mb-1">
                  Generating your plan
                </h2>
                <p className="text-sm text-muted-foreground mb-4">
                  {rotatingMessage}
                </p>
                {/* Progress bar */}
                <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden mb-3">
                  <div className="h-full bg-primary rounded-full animate-progress-indeterminate" />
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{formatElapsed(elapsed)}</span>
                  {state.cardTarget > 0 && (
                    <span>~{state.cardTarget} cards</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Before classification arrives */
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <div className="w-14 h-14 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-5">
                <SparkIcon size={26} className="animate-pulse" />
              </div>
              <h2 className="text-base font-semibold text-foreground mb-1">
                Analyzing your plan
              </h2>
              <p className="text-sm text-muted-foreground">
                Understanding scope and complexity...
              </p>
              {elapsed > 0 && (
                <p className="text-xs text-muted-foreground mt-3">{formatElapsed(elapsed)}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
