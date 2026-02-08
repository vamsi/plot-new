// =============================================================================
// GENERATING PAGE - Shows progress while creating plan with AI
// =============================================================================
//
// This page handles AI plan generation with:
// - SSE streaming for real-time progress
// - Proper error handling and timeouts
// - Refresh resilience via early plan ID in URL
// - Clean state machine for generation status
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
import { cn } from '@/lib/utils'
import { CONFIG } from '@/config'
import type { AIGeneratePlanRequest } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

type GenerationStatus = 'idle' | 'generating' | 'polling' | 'complete' | 'error'

interface GenerationState {
  status: GenerationStatus
  currentStep: string
  completedSteps: string[]
  phasesCount: number
  cardsCount: number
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

// Generation steps
const STEPS = [
  { id: 'classify', label: 'Understanding your plan' },
  { id: 'structure', label: 'Structuring phases' },
  { id: 'enrich', label: 'Adding details to cards' },
  { id: 'schedule', label: 'Scheduling timeline' },
  { id: 'validate', label: 'Validating plan' },
  { id: 'save', label: 'Saving plan' },
] as const

// Session storage key for generation state
const STORAGE_KEY = 'plane_generation_state'

// Polling interval for checking plan status on refresh
const POLL_INTERVAL_MS = 3000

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

function mapStatusToStep(status: string): string {
  const s = status.toLowerCase()
  if (s.includes('understanding')) return 'classify'
  if (s.includes('structuring')) return 'structure'
  if (s.includes('adding details') || s.includes('enrich')) return 'enrich'
  if (s.includes('scheduling') || s.includes('timeline')) return 'schedule'
  if (s.includes('validat')) return 'validate'
  if (s.includes('saving')) return 'save'
  if (s.includes('complete')) return 'complete'
  return 'classify'
}

function getCompletedSteps(currentStep: string): string[] {
  const stepIndex = STEPS.findIndex(s => s.id === currentStep)
  if (stepIndex <= 0) return []
  return STEPS.slice(0, stepIndex).map(s => s.id)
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
    currentStep: 'classify',
    completedSteps: [],
    phasesCount: 0,
    cardsCount: 0,
    planId: urlPlanId || null,
    error: null,
  })

  // Get params from location.state or session storage
  const getParams = useCallback((): GenerationParams | null => {
    // First try location.state (fresh navigation)
    if (location.state?.prompt) {
      const params: GenerationParams = {
        prompt: location.state.prompt,
        budget: location.state.budget,
        complexity: location.state.complexity,
        intent: location.state.intent,
        cardTarget: location.state.cardTarget,
      }
      // Save to session for refresh resilience
      saveToSession(params)
      return params
    }
    // Fall back to session storage (page refresh)
    return loadFromSession()
  }, [location.state])

  // Update URL to include planId without navigation
  const updateUrlWithPlanId = useCallback((planId: string) => {
    const newPath = `/${workspaceSlug}/plans/${planId}/generating`
    window.history.replaceState(null, '', newPath)
  }, [workspaceSlug])

  // Poll plan status (for refresh recovery)
  const pollPlanStatus = useCallback(async (planId: string) => {
    setState(prev => ({ ...prev, status: 'polling', planId }))

    const poll = async () => {
      try {
        const result = await api.getPlanStatus(workspaceSlug, planId)

        if (result.status === 'active') {
          setState(prev => ({
            ...prev,
            status: 'complete',
            planId,
            completedSteps: STEPS.map(s => s.id),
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

        // Still generating — keep polling
        return false
      } catch {
        // API error — plan may not exist yet or network issue
        return false
      }
    }

    // Initial check
    if (await poll()) return

    // Set up polling interval
    const interval = setInterval(async () => {
      if (await poll()) {
        clearInterval(interval)
      }
    }, POLL_INTERVAL_MS)

    // Safety timeout after 5 minutes
    const timeout = setTimeout(() => {
      clearInterval(interval)
      setState(prev => {
        if (prev.status === 'polling') {
          return { ...prev, status: 'error', error: 'Generation timed out. Please try again.' }
        }
        return prev
      })
    }, 5 * 60 * 1000)

    // Cleanup will happen on unmount via the useEffect return
    return () => {
      clearInterval(interval)
      clearTimeout(timeout)
    }
  }, [workspaceSlug])

  // Start generation
  const startGeneration = useCallback(async (params: GenerationParams) => {
    setState(prev => ({ ...prev, status: 'generating', error: null }))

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
        const error = await response.json().catch(() => ({ detail: 'Generation failed' }))
        throw new Error(error.detail || `HTTP ${response.status}`)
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

              // Handle different event types
              if (event.type === 'plan_created') {
                const newPlanId = event.data?.plan_id
                if (newPlanId) {
                  setState(prev => ({ ...prev, planId: newPlanId }))
                  updateUrlWithPlanId(newPlanId)
                  // Save planId to session storage for refresh recovery
                  const sessionParams = loadFromSession()
                  if (sessionParams) {
                    saveToSession({ ...sessionParams, planId: newPlanId })
                  }
                }
              } else if (event.type === 'status') {
                const step = mapStatusToStep(event.message || '')
                setState(prev => ({
                  ...prev,
                  currentStep: step,
                  completedSteps: getCompletedSteps(step),
                }))
              } else if (event.type === 'phase') {
                setState(prev => ({ ...prev, phasesCount: prev.phasesCount + 1 }))
              } else if (event.type === 'card') {
                setState(prev => ({ ...prev, cardsCount: prev.cardsCount + 1 }))
              } else if (event.type === 'complete') {
                const completePlanId = event.data?.plan_id
                if (completePlanId) {
                  setState(prev => ({
                    ...prev,
                    status: 'complete',
                    planId: completePlanId,
                    completedSteps: STEPS.map(s => s.id),
                  }))
                  clearSession()
                } else {
                  throw new Error('No plan ID in complete event')
                }
              } else if (event.type === 'error') {
                throw new Error(event.message || 'Generation failed')
              }
            } catch (e) {
              // Only throw if it's our error, not JSON parse error
              if (e instanceof Error && e.message !== 'Unexpected end of JSON input') {
                throw e
              }
            }
          }
        }
      }

      // Stream ended - check if we got a complete event
      // Use setState with callback to check current state (not stale closure)
      setState(prev => {
        if (prev.status === 'complete' || prev.planId) {
          return prev // Already complete, no change
        }
        return { ...prev, status: 'error', error: 'Generation ended unexpectedly' }
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Generation failed'
      setState(prev => ({ ...prev, status: 'error', error: message }))
      clearSession()
    }
  }, [workspaceSlug, updateUrlWithPlanId])

  // Initialize on mount
  useEffect(() => {
    // Prevent double execution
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
      // We have a planId from a previous generation — poll it
      pollPlanStatus(sessionParams.planId)
      return
    }

    if (sessionParams) {
      // Session has params but no planId — refresh happened before plan_created
      // Don't restart blindly, redirect to /new
      clearSession()
    }

    navigate(`/${workspaceSlug}/new`, { replace: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Navigate to plan when complete
  useEffect(() => {
    if (state.status === 'complete' && state.planId) {
      const timer = setTimeout(() => {
        navigate(`/${workspaceSlug}/plans/${state.planId}`, { replace: true })
      }, 1500)
      return () => clearTimeout(timer)
    }
  }, [state.status, state.planId, navigate, workspaceSlug])

  // Calculate progress percentage
  const progress = (() => {
    if (state.status === 'complete') return 100
    if (state.status === 'error') return 0
    if (state.status === 'polling') return 50 // Indeterminate - show halfway

    const stepIndex = STEPS.findIndex(s => s.id === state.currentStep)
    const stepProgress = ((stepIndex + 1) / STEPS.length) * 70
    const cardProgress = Math.min((state.cardsCount / 10) * 20, 20)
    const phaseProgress = Math.min((state.phasesCount / 4) * 10, 10)

    return Math.min(stepProgress + cardProgress + phaseProgress, 95)
  })()

  // Get current params for display
  const params = getParams()
  const displayPrompt = params?.prompt || 'Your plan'

  // =============================================================================
  // RENDER: Error State
  // =============================================================================

  if (state.status === 'error') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-background">
        <div className="text-center max-w-md">
          <div className="w-16 h-16 rounded-2xl bg-destructive/10 border border-destructive/20 flex items-center justify-center mx-auto mb-6">
            <span className="text-2xl">⚠️</span>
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
  // RENDER: Generation Progress
  // =============================================================================

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-background relative overflow-hidden">
      {/* Ambient glow */}
      <div className="absolute top-[30%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-gradient-radial from-primary/[0.08] to-transparent rounded-full pointer-events-none animate-pulse-slow" />

      <div className="text-center max-w-md w-full relative z-10">
        {/* Logo */}
        <div className="flex items-center justify-center gap-2.5 mb-10">
          <Logo size={28} />
          <span className="text-xl font-bold text-foreground">Plane</span>
        </div>

        {/* Main content */}
        <div className="mb-8">
          {state.status !== 'complete' ? (
            <>
              <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-6">
                <SparkIcon size={28} className="animate-pulse" />
              </div>

              <h1 className="text-2xl font-semibold text-foreground mb-2">
                {state.status === 'polling' ? 'Resuming generation' : 'Creating your plan'}
              </h1>
              <p className="text-sm text-muted-foreground mb-4 max-w-sm mx-auto">
                {state.status === 'polling'
                  ? 'Checking generation progress...'
                  : displayPrompt.length > 60 ? displayPrompt.slice(0, 60) + '...' : displayPrompt
                }
              </p>

              {/* Real-time stats */}
              {(state.phasesCount > 0 || state.cardsCount > 0) && (
                <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground mb-4">
                  {state.phasesCount > 0 && <span>{state.phasesCount} phases</span>}
                  {state.cardsCount > 0 && <span>{state.cardsCount} cards</span>}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="w-16 h-16 rounded-2xl bg-success/10 border border-success/20 flex items-center justify-center mx-auto mb-6 animate-scale-in">
                <CheckIcon size={28} className="text-success" />
              </div>

              <h1 className="text-2xl font-semibold text-foreground mb-2 animate-fade-in">
                Plan ready!
              </h1>
              <p className="text-sm text-muted-foreground mb-4 animate-fade-in">
                {state.cardsCount > 0 ? `${state.cardsCount} cards generated` : 'Generation complete'}
              </p>
              <p className="text-xs text-muted-foreground animate-fade-in">
                Opening your plan...
              </p>
            </>
          )}
        </div>

        {/* Progress bar */}
        <div className="mb-8">
          <div className="h-1.5 bg-muted rounded-full overflow-hidden mb-4">
            <div
              className={cn(
                'h-full bg-primary transition-all duration-500 ease-out rounded-full',
                state.status === 'polling' && 'animate-pulse'
              )}
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* Steps — only show during active SSE generation */}
          {state.status !== 'polling' && (
            <div className="space-y-2.5">
              {STEPS.map((step) => {
                const isCompleted = state.completedSteps.includes(step.id)
                const isCurrent = step.id === state.currentStep && state.status !== 'complete'

                return (
                  <div
                    key={step.id}
                    className={cn(
                      'flex items-center gap-3 text-sm transition-all duration-300',
                      isCompleted
                        ? 'text-foreground'
                        : isCurrent
                          ? 'text-primary'
                          : 'text-muted-foreground/50'
                    )}
                  >
                    <div
                      className={cn(
                        'w-5 h-5 rounded-full flex items-center justify-center transition-all duration-300',
                        isCompleted ? 'bg-success/20' : isCurrent ? 'bg-primary/20' : 'bg-muted'
                      )}
                    >
                      {isCompleted ? (
                        <CheckIcon size={12} className="text-success" />
                      ) : isCurrent ? (
                        <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                      ) : (
                        <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/30" />
                      )}
                    </div>
                    <span className={cn('transition-all duration-300', isCurrent && 'font-medium')}>
                      {step.label}
                      {isCurrent && <span className="ml-1 animate-pulse">...</span>}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
