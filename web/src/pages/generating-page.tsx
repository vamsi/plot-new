// =============================================================================
// GENERATING PAGE — Live Kanban board during AI plot generation
// =============================================================================
//
// Shows real-time progress as the plot generates:
//   1. Sidecar (left) with stage timeline + Board area (right) with shimmer
//   2. Organization confirmation embedded in sidecar's "Reviewing structure" stage
//   3. Tasks animate into LiveBoard as they arrive
//   4. Completion summary in sidecar → redirect to PlotPage
//
// Three entry modes:
//   A) Fresh navigation (from NewPlotPage) — no plotId in URL
//   B) Refresh with plotId in URL — check status, poll or redirect
//   C) Refresh without plotId — check session storage for plotId
//
// =============================================================================

import { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense } from 'react'
import { useNavigate, useLocation, useParams, Link } from 'react-router-dom'
import { api, ApiError } from '@/lib/api'
import { savePreview } from '@/lib/preview-storage'
import { Button } from '@/components/ui/button'
import { Logo, CheckIcon } from '@/components/icons'
import { GenerationSidecar } from '@/components/generation-sidecar'
import type { GenSidecarMessage, CompletionData, GenStage } from '@/components/generation-sidecar'
import { PlotReadyView } from '@/components/plot-ready-view'
import type { PlotReadyArtifact } from '@/components/plot-ready-view'
import { cn } from '@/lib/utils'
import { useMobile } from '@/hooks/use-mobile'
import { TASK, AGENT_PANEL } from '@/constants'
import { getStatusConfig, getPriorityConfig } from '@/components/plot-views/shared/constants'
import type { AIGeneratePlotRequest, AIOrganizationOption, AIOrganizationProposed, Task } from '@/types'

const ShareDialog = lazy(() => import('@/components/plot/share-dialog').then(m => ({ default: m.ShareDialog })))

// =============================================================================
// TYPES
// =============================================================================

type GenerationStatus = 'idle' | 'generating' | 'polling' | 'complete' | 'error'

/** Lightweight column definition used only during live generation */
interface GroupColumn {
  id: string
  name: string
  color: string
}

/** Task extended with a local grouping option reference (not part of the Task API type) */
type LiveTask = Task & { _groupOptionId?: string }

interface GenerationState {
  status: GenerationStatus
  groupingOptions: GroupColumn[]
  tasks: LiveTask[]
  taskTarget: number
  plotTitle: string
  statusMessage: string
  plotId: string | null
  plotKey: string | null
  error: string | null
}

interface GenerationParams {
  prompt: string
  complexity?: string
  intent?: string
  taskTarget?: number
  plotId?: string
  shape?: string
}

// Session storage key for generation state
const STORAGE_KEY = 'plane_generation_state'

// Polling interval for checking plot status on refresh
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

function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}m ${s}s`
}

// Helper: replace the last loading message with a new message
function replaceLoadingMessage(msgs: GenSidecarMessage[], newMsg: GenSidecarMessage): GenSidecarMessage[] {
  let lastIdx = -1
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role === 'loading') { lastIdx = i; break }
  }
  if (lastIdx >= 0) {
    const next = [...msgs]
    next[lastIdx] = newMsg
    return next
  }
  return [...msgs, newMsg]
}

// =============================================================================
// STAGE TIMELINE HELPERS
// =============================================================================

const TIMELINE_MSG_ID = 'gen-timeline'

function createTimelineStages(confirmedStartedAt: number): GenStage[] {
  const now = Date.now()
  return [
    { id: 'confirmed', label: 'Structure confirmed', status: 'done', startedAt: confirmedStartedAt, completedAt: now, agent: { agentName: 'Architect', iconId: 'grid' } },
    { id: 'tasks', label: 'Building task breakdown', status: 'active', startedAt: now, agent: { agentName: 'Task Builder', iconId: 'board' }, actionText: 'Creating tasks...', activityItems: [] },
    { id: 'enriching', label: 'Enriching descriptions', status: 'pending', agent: { agentName: 'Content Writer', iconId: 'spark' } },
    { id: 'scheduling', label: 'Planning timeline', status: 'pending', agent: { agentName: 'Timeline Planner', iconId: 'timeline' } },
    { id: 'validating', label: 'Quality check', status: 'pending', agent: { agentName: 'Quality Inspector', iconId: 'search' } },
    { id: 'saving', label: 'Finalizing', status: 'pending', agent: { agentName: 'Finalizer', iconId: 'flag' } },
  ]
}

function advanceToStage(stages: GenStage[], targetId: string, detail?: string): GenStage[] {
  const now = Date.now()
  return stages.map(s => {
    if (s.id === targetId) {
      return { ...s, status: 'active' as const, startedAt: now, detail: detail ?? s.detail }
    }
    if (s.status === 'active') {
      return { ...s, status: 'done' as const, completedAt: now }
    }
    return s
  })
}

function updateTimelineDetail(stages: GenStage[], stageId: string, detail: string): GenStage[] {
  return stages.map(s => s.id === stageId ? { ...s, detail } : s)
}

function updateStageFields(stages: GenStage[], stageId: string, fields: Partial<GenStage>): GenStage[] {
  return stages.map(s => s.id === stageId ? { ...s, ...fields } : s)
}

function completeAllStages(stages: GenStage[]): GenStage[] {
  const now = Date.now()
  return stages.map(s =>
    s.status !== 'done'
      ? { ...s, status: 'done' as const, completedAt: now, startedAt: s.startedAt ?? now }
      : s
  )
}

function updateTimelineMsg(
  prev: GenSidecarMessage[],
  updater: (stages: GenStage[]) => GenStage[]
): GenSidecarMessage[] {
  return prev.map(msg =>
    msg.id === TIMELINE_MSG_ID && msg.stages
      ? { ...msg, stages: updater(msg.stages) }
      : msg
  )
}

// =============================================================================
// SHIMMER BOARD — Placeholder columns before grouping options arrive
// =============================================================================

function ShimmerBoard() {
  const columns = [3, 4, 3, 4]
  return (
    <div className="p-5 pb-8 overflow-x-auto h-full">
      <div className="flex gap-6">
        {columns.map((taskCount, idx) => (
          <div
            key={idx}
            style={{ width: TASK.COLUMN_WIDTH, animationDelay: `${idx * 80}ms` }}
            className="flex-shrink-0 flex flex-col animate-in fade-in slide-in-from-bottom-2 duration-300"
          >
            {/* Shimmer column header */}
            <div className="flex items-center gap-2 mb-4 px-1">
              <div className="h-5 w-24 bg-muted/60 rounded animate-pulse" />
            </div>
            {/* Shimmer tasks */}
            {Array.from({ length: taskCount }).map((_, j) => (
              <div
                key={j}
                style={{ animationDelay: `${idx * 80 + j * 40}ms` }}
                className="mb-2 rounded-lg border border-border bg-card p-4 space-y-3 animate-pulse animate-in fade-in duration-300"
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
// GROUP PREVIEW BOARD — Labeled columns with shimmer tasks during confirmation
// =============================================================================

function GroupPreviewBoard({ options }: { options: AIOrganizationOption[] }) {
  return (
    <div className="p-5 pb-8 overflow-x-auto h-full">
      <div className="flex gap-6">
        {options.map((option, idx) => (
          <div
            key={idx}
            style={{ width: TASK.COLUMN_WIDTH, animationDelay: `${idx * 80}ms` }}
            className="flex-shrink-0 flex flex-col animate-in fade-in slide-in-from-bottom-2 duration-300"
          >
            {/* Column Header — real option label + color */}
            <div className="flex items-center gap-2 mb-4 px-1">
              <span
                className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded"
                style={{ color: option.color, backgroundColor: `${option.color}15` }}
              >
                {option.label}
              </span>
            </div>
            {/* Skeleton tasks */}
            {Array.from({ length: 3 + (idx % 2) }).map((_, j) => (
              <div
                key={j}
                style={{ animationDelay: `${idx * 80 + j * 40}ms` }}
                className="mb-2 rounded-lg border border-border bg-card p-4 space-y-3 animate-pulse animate-in fade-in duration-300"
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
// LIVE TASK CARD — Expandable card with metadata for live generation board
// =============================================================================

interface LiveTaskCardProps {
  task: LiveTask
  group: GroupColumn | undefined
  isExpanded: boolean
  isEnriched: boolean
  isEnriching: boolean
  onClick: () => void
}

function LiveTaskCard({ task, group, isExpanded, isEnriched, isEnriching, onClick }: LiveTaskCardProps) {
  const statusCfg = getStatusConfig(task.status || 'todo')
  const priorityCfg = getPriorityConfig(task.priority)
  // Tags come from SSE data but aren't in the Task type — safe cast
  const tags: string[] = (task as unknown as Record<string, unknown>).tags as string[] || []
  const visibleTags = tags.slice(0, 3)
  const overflowCount = tags.length - 3

  return (
    <div
      onClick={onClick}
      className={cn(
        "relative animate-card-entrance rounded-lg border bg-card cursor-pointer transition-all duration-200",
        isExpanded
          ? "ring-1 ring-primary/20 shadow-md border-border-hover"
          : "border-border hover:border-border-hover"
      )}
    >
      {/* Title — always visible */}
      <div className="p-4 pb-3">
        <h4 className="text-sm font-medium text-foreground leading-snug">
          {task.title}
        </h4>
      </div>

      {/* Expandable metadata area */}
      <div className={cn(
        'grid transition-[grid-template-rows] duration-200',
        isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
      )}>
        <div className="overflow-hidden">
          <div className="px-4 pb-3 space-y-2.5">
            {/* Group */}
            {group && (
              <div className="flex items-center gap-1.5">
                <span className="color-dot" style={{ backgroundColor: group.color }} />
                <span className="text-xs text-muted-foreground">{group.name}</span>
              </div>
            )}

            {/* Priority + Status row */}
            <div className="flex items-center gap-2">
              {priorityCfg && (
                <>
                  <div className="flex items-center gap-1.5">
                    <span className={cn('priority-dot', `priority-dot-${task.priority}`)} />
                    <span className={cn('text-xs', priorityCfg.className)}>{priorityCfg.label}</span>
                  </div>
                  <span className="text-muted-foreground/30 text-xs">&middot;</span>
                </>
              )}
              <span className={cn('status-badge', statusCfg.badgeClass)}>{statusCfg.label}</span>
            </div>

            {/* Tags */}
            {visibleTags.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {visibleTags.map(tag => (
                  <span key={tag} className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                    {tag}
                  </span>
                ))}
                {overflowCount > 0 && (
                  <span className="text-[10px] text-muted-foreground">+{overflowCount}</span>
                )}
              </div>
            )}

            {/* Enrichment indicator */}
            <div className="flex items-center gap-1.5">
              {isEnriched ? (
                <>
                  <CheckIcon size={10} className="text-success" />
                  <span className="text-[10px] text-success">Details added</span>
                </>
              ) : isEnriching ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-spin border border-primary border-t-transparent" />
                  <span className="text-[10px] text-primary">Enriching...</span>
                </>
              ) : (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40 animate-pulse" />
                  <span className="text-[10px] text-muted-foreground">Waiting...</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Glow overlay — layered effect: outer glow + border highlight + shimmer */}
      {isEnriched && (
        <>
          <div
            className="absolute inset-0 rounded-[inherit] pointer-events-none"
            style={{ animation: 'cardGlow 2.4s ease-out forwards' }}
          />
          <div
            className="absolute inset-0 rounded-[inherit] pointer-events-none"
            style={{
              border: '1.5px solid rgba(99, 102, 241, 0.5)',
              animation: 'cardGlowBorder 2.4s ease-out forwards',
            }}
          />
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
  )
}

// =============================================================================
// LIVE BOARD — Real columns + animated tasks during generation
// =============================================================================

interface LiveBoardProps {
  groups: GroupColumn[]
  tasks: LiveTask[]
  enrichedTitles: Set<string>
  enrichingTitles: Set<string>
  taskRefs: React.MutableRefObject<Map<string, HTMLDivElement>>
  isGenerating?: boolean
}

function LiveBoard({ groups, tasks, enrichedTitles, enrichingTitles, taskRefs, isGenerating }: LiveBoardProps) {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null)

  return (
    <div className="p-5 pb-8 overflow-x-auto h-full">
      <div className="flex gap-6">
        {groups.map((group, idx) => {
          const groupTasks = tasks.filter(c => c._groupOptionId === group.id)
          return (
            <div
              key={group.id}
              style={{ width: TASK.COLUMN_WIDTH, animationDelay: `${idx * 60}ms` }}
              className={cn(
                "flex-shrink-0 flex flex-col animate-in fade-in slide-in-from-bottom-2 duration-300 rounded-lg transition-shadow",
                groupTasks.length === 1 && "ring-1 ring-primary/10"
              )}
            >
              {/* Column Header */}
              <div className="flex items-center gap-2 mb-4 px-1">
                <span
                  className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded"
                  style={{ color: group.color, backgroundColor: `${group.color}15` }}
                >
                  {group.name}
                </span>
                <span
                  key={groupTasks.length}
                  className="text-sm text-muted-foreground animate-count-pop"
                >
                  {groupTasks.length}
                </span>
              </div>

              {/* Tasks or skeleton shimmers */}
              <div className="flex-1 space-y-2">
                {groupTasks.length === 0 && isGenerating ? (
                  Array.from({ length: 3 + (idx % 2) }).map((_, j) => (
                    <div
                      key={`skel-${j}`}
                      style={{ animationDelay: `${idx * 80 + j * 40}ms` }}
                      className="mb-2 rounded-lg border border-border bg-card p-4 space-y-3 animate-pulse animate-in fade-in duration-300"
                    >
                      <div className="h-4 w-3/4 bg-muted rounded" />
                      <div className="h-3 w-1/2 bg-muted/60 rounded" />
                      <div className="h-3 w-1/3 bg-muted/40 rounded" />
                    </div>
                  ))
                ) : (
                  groupTasks.map((task, taskIdx) => (
                    <div
                      key={task.id}
                      ref={(el) => { if (el) taskRefs.current.set(task.title, el) }}
                      style={{ animationDelay: `${taskIdx * 40}ms` }}
                    >
                      <LiveTaskCard
                        task={task}
                        group={group}
                        isExpanded={expandedTaskId === task.id}
                        isEnriched={enrichedTitles.has(task.title)}
                        isEnriching={enrichingTitles.has(task.title)}
                        onClick={() => setExpandedTaskId(prev => prev === task.id ? null : task.id)}
                      />
                    </div>
                  ))
                )}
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
  const { plotId: urlPlotId } = useParams<{ plotId?: string }>()

  const isMobile = useMobile()

  // Prevent double generation on React strict mode / fast refresh
  const generationStarted = useRef(false)

  // Unmount guard — prevents state updates after component unmounts
  // Note: must set `true` in setup (not just rely on initial ref value)
  // because React StrictMode runs cleanup between double-mounts,
  // leaving the ref as `false` if we only set it in the cleanup.
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  // Generation state
  const [state, setState] = useState<GenerationState>({
    status: 'idle',
    groupingOptions: [],
    tasks: [],
    taskTarget: 0,
    plotTitle: '',
    statusMessage: '',
    plotId: urlPlotId || null,
    plotKey: null,
    error: null,
  })

  // Resizable sidecar
  const [agentWidth, setAgentWidth] = useState<number>(AGENT_PANEL.DEFAULT_WIDTH)
  const [isResizing, setIsResizing] = useState(false)

  // Mobile: toggle between sidecar and board
  const [mobileTab, setMobileTab] = useState<'progress' | 'board'>('progress')

  // Organization confirmation state
  const [proposedOrganization, setProposedOrganization] = useState<AIOrganizationProposed | null>(null)
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false)

  // Chat-narrated sidecar state
  const [sidecarMessages, setSidecarMessages] = useState<GenSidecarMessage[]>([])
  const [isConfirmWaiting, setIsConfirmWaiting] = useState(false)
  const [currentStage, setCurrentStage] = useState<string | null>(null)
  const [activityCount, setActivityCount] = useState<string | null>(null)
  const [completionData, setCompletionData] = useState<CompletionData | null>(null)

  // Artifact generation tracking
  const [readyArtifacts, setReadyArtifacts] = useState<PlotReadyArtifact[]>([])
  const [artifactTotal, setArtifactTotal] = useState(0)
  const [showReadyView, setShowReadyView] = useState(false)
  const [showShareDialog, setShowShareDialog] = useState(false)

  const generationStartTimeRef = useRef<number>(Date.now())
  const orgProposedAtRef = useRef<number>(Date.now())
  const taskCountRef = useRef(0)
  const enrichedCountRef = useRef(0)
  const taskTargetRef = useRef(0)

  // Preview mode (anonymous try-before-signup)
  const isPreview = location.state?.isPreview === true
  const [previewToken, setPreviewToken] = useState<string | null>(null)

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

  // Track which task titles have been enriched (for glow animation)
  const [enrichedTitles, setEnrichedTitles] = useState<Set<string>>(new Set())

  // Track which task titles are currently being enriched (in-flight batch)
  const [enrichingTitles, setEnrichingTitles] = useState<Set<string>>(new Set())

  // Refs for task DOM elements (keyed by title) — used for auto-scroll
  const taskRefs = useRef<Map<string, HTMLDivElement>>(new Map())

  // Staggered task animation — reveal tasks one-by-one
  const [visibleTaskCount, setVisibleTaskCount] = useState(0)

  useEffect(() => {
    if (state.tasks.length > visibleTaskCount) {
      const timer = setTimeout(() => {
        setVisibleTaskCount(prev => prev + 1)
      }, 80)
      return () => clearTimeout(timer)
    }
  }, [state.tasks.length, visibleTaskCount])

  const visibleTasks = state.tasks.slice(0, visibleTaskCount)

  // Resize handler for sidecar panel
  useEffect(() => {
    if (!isResizing) return
    document.body.style.userSelect = 'none'

    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = e.clientX
      setAgentWidth(Math.min(AGENT_PANEL.MAX_WIDTH, Math.max(AGENT_PANEL.MIN_WIDTH, newWidth)))
    }
    const handleMouseUp = () => setIsResizing(false)

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    return () => {
      document.body.style.userSelect = ''
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isResizing])

  // Get params from location.state or session storage
  const getParams = useCallback((): GenerationParams | null => {
    if (location.state?.prompt) {
      const params: GenerationParams = {
        prompt: location.state.prompt,
        complexity: location.state.complexity,
        intent: location.state.intent,
        taskTarget: location.state.taskTarget,
        shape: location.state.shape,
      }
      saveToSession(params)
      return params
    }
    return loadFromSession()
  }, [location.state])

  // Update URL to include plotId without navigation
  const updateUrlWithPlotId = useCallback((plotId: string) => {
    const newPath = `/plots/${plotId}/generating`
    window.history.replaceState(null, '', newPath)
  }, [])

  // Poll plot status (for refresh recovery)
  const pollPlotStatus = useCallback(async (plotId: string) => {
    setState(prev => ({ ...prev, status: 'polling', plotId, statusMessage: 'Checking generation progress...' }))

    const poll = async () => {
      try {
        const result = await api.getPlotStatus(plotId)

        if (result.status === 'active') {
          setState(prev => ({
            ...prev,
            status: 'complete',
            plotId,
            statusMessage: 'Plot ready!',
          }))
          clearSession()
          return true
        }

        if (result.status === 'failed') {
          setState(prev => ({
            ...prev,
            status: 'error',
            error: 'Plot generation failed. Please try again.',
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
  }, [])

  // Start generation with SSE
  const startGeneration = useCallback(async (params: GenerationParams) => {
    setState(prev => ({ ...prev, status: 'generating', error: null, statusMessage: 'Starting...' }))
    setElapsed(0)
    generationStartTimeRef.current = Date.now()
    setSidecarMessages([{ id: 'loading-init', role: 'loading', content: 'Analyzing your plot...' }])
    setIsConfirmWaiting(false)
    taskCountRef.current = 0
    enrichedCountRef.current = 0

    const request: AIGeneratePlotRequest = {
      prompt: params.prompt,
      stream: true,
      complexity: params.complexity as AIGeneratePlotRequest['complexity'],
      intent: params.intent as AIGeneratePlotRequest['intent'],
      task_target: params.taskTarget,
      output_shape: params.shape,
    }

    try {
      const handleEvent = (event: { type: string; message?: string; data?: unknown }) => {
        if (!mountedRef.current) return // Guard against state updates after unmount
        const { type, data, message } = event as { type: string; data?: Record<string, unknown>; message?: string }

        switch (type) {
          case 'plot_created': {
            const newPlotId = data?.plot_id as string | undefined
            const newPlotKey = data?.key as string | undefined
            // Capture preview_token for anonymous generation
            const token = data?.preview_token as string | undefined
            if (token) {
              setPreviewToken(token)
              if (newPlotId) {
                savePreview({ token, plotId: newPlotId, prompt: params.prompt, createdAt: Date.now() })
              }
            }
            if (newPlotId) {
              setState(prev => ({ ...prev, plotId: newPlotId, plotKey: newPlotKey || prev.plotKey }))
              if (!isPreview) {
                updateUrlWithPlotId(newPlotId)
              }
              const sessionParams = loadFromSession()
              if (sessionParams) {
                saveToSession({ ...sessionParams, plotId: newPlotId })
              }
            }
            break
          }
          case 'status': {
            setState(prev => ({ ...prev, statusMessage: message || '' }))
            const msg = (message || '').toLowerCase()
            const statusText = message || ''
            // Advance timeline stages + footer stage label based on status keywords
            if (msg.includes('detail') || msg.includes('enrich')) {
              setSidecarMessages(prev => updateTimelineMsg(prev, stages => {
                const advanced = advanceToStage(stages, 'enriching')
                return updateStageFields(advanced, 'enriching', { actionText: statusText })
              }))
              setCurrentStage('Enriching descriptions & context')
            } else if (msg.includes('schedul') || msg.includes('timeline')) {
              setSidecarMessages(prev => updateTimelineMsg(prev, stages => {
                const advanced = advanceToStage(stages, 'scheduling')
                return updateStageFields(advanced, 'scheduling', { actionText: statusText })
              }))
              setCurrentStage('Planning timeline & dependencies')
            } else if (msg.includes('validat') || msg.includes('quality')) {
              setSidecarMessages(prev => updateTimelineMsg(prev, stages => {
                const advanced = advanceToStage(stages, 'validating')
                return updateStageFields(advanced, 'validating', { actionText: statusText })
              }))
              setCurrentStage('Quality check & validation')
            } else if (msg.includes('sav') || msg.includes('final')) {
              setSidecarMessages(prev => updateTimelineMsg(prev, stages => {
                const advanced = advanceToStage(stages, 'saving')
                return updateStageFields(advanced, 'saving', { actionText: statusText })
              }))
              setCurrentStage('Finalizing your plot')
            }
            break
          }
          case 'classification': {
            const target = (data?.task_target as number) || 0
            if (target) taskTargetRef.current = target
            setState(prev => ({
              ...prev,
              plotTitle: (data?.title as string) || prev.plotTitle,
              taskTarget: target || prev.taskTarget,
              statusMessage: 'Generating tasks...',
            }))
            break
          }
          case 'heartbeat':
            break
          case 'organization_proposed': {
            const proposed = data as unknown as AIOrganizationProposed
            setProposedOrganization(proposed)
            setAwaitingConfirmation(true)
            setIsConfirmWaiting(false)
            orgProposedAtRef.current = Date.now()
            const classification = proposed?.classification as { title?: string; summary: string; assumptions: string[]; output_shape: string } | undefined
            if (classification) {
              setState(prev => ({
                ...prev,
                plotTitle: classification.title || prev.plotTitle,
              }))
            }
            const assumptions = classification?.assumptions || []
            setSidecarMessages(prev => replaceLoadingMessage(prev, {
              id: `org-${Date.now()}`,
              role: 'assistant',
              content: `Here's the proposed structure:`,
              options: proposed?.primary?.options,
              assumptions: assumptions.length > 0 ? assumptions : undefined,
            }))
            break
          }
          case 'organization_confirmed': {
            const confirmedOptions = (data?.options as Array<{id: string; label: string; color: string}>) || []
            setAwaitingConfirmation(false)
            setProposedOrganization(null)
            setIsConfirmWaiting(false)
            // Populate state.groupingOptions atomically from confirmed data
            setState(prev => ({
              ...prev,
              groupingOptions: confirmedOptions.map(o => ({
                id: o.id,
                name: o.label,
                color: o.color || '#3B82F6',
              })),
            }))
            setSidecarMessages(prev => replaceLoadingMessage(prev, {
              id: TIMELINE_MSG_ID,
              role: 'assistant',
              content: '',
              stages: createTimelineStages(orgProposedAtRef.current),
            }))
            setCurrentStage('Building task breakdown')
            setActivityCount(null)
            break
          }
          case 'grouping_option':
            setState(prev => {
              // Skip if option already exists (populated from organization_confirmed)
              const optionId = data?.id as string
              if (prev.groupingOptions.some(o => o.id === optionId)) return prev
              return {
                ...prev,
                groupingOptions: [...prev.groupingOptions, {
                  id: optionId,
                  name: (data?.label as string) || (data?.name as string),
                  color: (data?.color as string) || '#3B82F6',
                }],
              }
            })
            break
          case 'task': {
            taskCountRef.current += 1
            const count = taskCountRef.current
            const taskOptionId = data?.grouping_option_id as string
            setState(prev => {
              // Defensive: if option doesn't match any known group, assign to first group
              const validOptionIds = new Set(prev.groupingOptions.map(o => o.id))
              const resolvedOptionId = validOptionIds.has(taskOptionId)
                ? taskOptionId
                : (prev.groupingOptions[0]?.id || taskOptionId)
              return {
                ...prev,
                tasks: [...prev.tasks, {
                  id: crypto.randomUUID(),
                  title: data?.title as string,
                  _groupOptionId: resolvedOptionId,
                  priority: (data?.priority as string) || null,
                  status: ((data?.status as string) || 'todo'),
                  order: prev.tasks.length,
                  sequence_number: (data?.sequence_number as number) || count,
                  key: (data?.key as string) || `${prev.plotKey || '?'}-${count}`,
                  tags: (data?.tags as string[]) || [],
                  plot_id: prev.plotId || '',
                  ai_generated: true,
                  ai_suggestions: {},
                  dependency_ids: [],
                  properties: {},
                  created_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                } as LiveTask],
              }
            })
            const taskTitle = data?.title as string
            setActivityCount(`${count} tasks`)
            setSidecarMessages(prev => updateTimelineMsg(prev, stages => {
              const taskStage = stages.find(s => s.id === 'tasks')
              const items = taskStage?.activityItems ? [...taskStage.activityItems, taskTitle].slice(-3) : [taskTitle]
              return updateStageFields(stages, 'tasks', {
                detail: `${count} tasks`,
                actionText: `Creating '${taskTitle}'...`,
                activityItems: items,
                progress: taskTargetRef.current > 0
                  ? { current: count, total: taskTargetRef.current }
                  : undefined,
              })
            }))
            break
          }
          case 'enrich_batch_started': {
            const batchTitles: string[] = (data?.titles as string[]) || []
            const batch = data?.batch as number
            const totalBatches = data?.total_batches as number
            // Track in-flight titles for task card indicator
            setEnrichingTitles(prev => {
              const next = new Set(prev)
              for (const t of batchTitles) next.add(t)
              return next
            })
            const firstName = batchTitles[0] || ''
            const othersCount = batchTitles.length - 1
            const actionLabel = othersCount > 0
              ? `Enriching '${firstName}' and ${othersCount} more...`
              : `Enriching '${firstName}'...`
            if (batch && totalBatches) {
              setSidecarMessages(prev => updateTimelineMsg(prev, stages =>
                updateStageFields(stages, 'enriching', {
                  detail: `Batch ${batch}/${totalBatches}`,
                  actionText: actionLabel,
                  progress: { current: enrichedCountRef.current, total: taskCountRef.current },
                })
              ))
            }
            break
          }
          case 'enrich_batch_retry': {
            const batch = data?.batch as number
            const attempt = data?.attempt as number
            const maxAttempts = data?.max_attempts as number
            if (batch && attempt && maxAttempts) {
              setSidecarMessages(prev => updateTimelineMsg(prev, stages =>
                updateTimelineDetail(stages, 'enriching', `Retrying batch ${batch} (attempt ${attempt}/${maxAttempts})`)
              ))
            }
            break
          }
          case 'task_enriched': {
            const titles: string[] = (data?.titles as string[]) || []
            if (titles.length > 0) {
              enrichedCountRef.current += titles.length
              const enriched = enrichedCountRef.current
              setEnrichedTitles(prev => {
                const next = new Set(prev)
                for (const t of titles) next.add(t)
                return next
              })
              // Clear enriching titles for this batch
              setEnrichingTitles(prev => {
                const next = new Set(prev)
                for (const t of titles) next.delete(t)
                return next
              })
              const firstTitle = titles[0]
              setTimeout(() => {
                const el = taskRefs.current.get(firstTitle)
                if (el) {
                  el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
                }
              }, 100)
              setActivityCount(`${enriched} / ${taskCountRef.current} enriched`)
              setSidecarMessages(prev => updateTimelineMsg(prev, stages => {
                const enrichStage = stages.find(s => s.id === 'enriching')
                const existingItems = enrichStage?.activityItems || []
                const newItems = [...existingItems, ...titles].slice(-3)
                return updateStageFields(stages, 'enriching', {
                  detail: `${enriched} / ${taskCountRef.current} tasks`,
                  activityItems: newItems,
                  progress: { current: enriched, total: taskCountRef.current },
                })
              }))
            }
            break
          }
          case 'complete': {
            const completePlotId = data?.plot_id as string | undefined
            const completePlotKey = data?.key as string | undefined
            if (completePlotId) {
              setState(prev => ({
                ...prev,
                status: 'complete',
                plotId: completePlotId,
                plotKey: completePlotKey || prev.plotKey,
                plotTitle: (data?.title as string) || prev.plotTitle,
                statusMessage: 'Plot ready!',
              }))
              clearSession()
              setCurrentStage(null)
              setActivityCount(null)

              const duration = Date.now() - generationStartTimeRef.current
              const totalTasks = taskCountRef.current

              // Complete all timeline stages, then append the completion message
              setSidecarMessages(prev => [
                ...updateTimelineMsg(prev, completeAllStages),
                {
                  id: `complete-${Date.now()}`,
                  role: 'assistant',
                  content: `Your plot is ready! ${totalTasks} tasks organized and scheduled.`,
                },
              ])
              setCompletionData({ totalTasks, duration })
            }
            break
          }
          case 'starter_artifact_started': {
            const total = (data?.total as number) || 0
            setArtifactTotal(total)
            setShowReadyView(true)
            break
          }
          case 'starter_artifact_complete': {
            const artifact: PlotReadyArtifact = {
              artifact_id: String(data?.artifact_id || ''),
              artifact_title: String(data?.artifact_title || 'Artifact'),
              artifact_type: String(data?.artifact_type || 'document'),
              type_label: String(data?.type_label || data?.artifact_type || 'Document'),
              type_color: String(data?.type_color || ''),
              task_title: String(data?.task_title || ''),
              preview_content: data?.preview_content as Record<string, unknown> | undefined,
            }
            setReadyArtifacts(prev => [...prev, artifact])
            break
          }
          case 'starter_artifact_failed':
            // Decrement expected total so progress stays accurate
            setArtifactTotal(prev => Math.max(0, prev - 1))
            break
          case 'starter_artifact_done':
            // All artifacts generated — total is finalized
            break
          case 'error':
            setState(prev => ({ ...prev, status: 'error', error: message || 'Generation failed' }))
            clearSession()
            break
        }
      }

      // Branch API call: preview (anonymous) vs authenticated
      if (isPreview) {
        await api.generatePreviewPlotAI(
          { prompt: params.prompt, intent: params.intent },
          handleEvent,
        )
      } else {
        await api.generatePlotAI(request, handleEvent)
      }

      // Stream ended — check if we got a complete event
      setState(prev => {
        if (prev.status === 'complete' || prev.plotId) return prev
        return { ...prev, status: 'error', error: 'Generation ended unexpectedly' }
      })
    } catch (err) {
      let friendly: string
      if (err instanceof ApiError) {
        const STATUS_MESSAGES: Record<number, string> = {
          402: 'You\'ve run out of credits. Please upgrade your plan to continue generating.',
          422: 'Your input couldn\'t be processed. Try shortening or simplifying your prompt.',
          429: 'Too many requests — please wait a moment and try again.',
        }
        friendly = STATUS_MESSAGES[err.status]
          ?? (err.status >= 500
            ? 'Our servers hit a snag. Please try again in a few seconds.'
            : err.message || 'Something unexpected happened. Please try again.')
      } else {
        friendly = err instanceof Error ? err.message : 'Something unexpected happened. Please try again.'
      }
      setState(prev => ({ ...prev, status: 'error', error: friendly }))
      clearSession()
    }
  }, [updateUrlWithPlotId, isPreview])

  // Initialize on mount
  useEffect(() => {
    if (generationStarted.current) return
    generationStarted.current = true

    // (B) Refresh with plotId in URL — check status
    if (urlPlotId) {
      pollPlotStatus(urlPlotId)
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

    // (C) Refresh without plotId — check session storage
    const sessionParams = loadFromSession()
    if (sessionParams?.plotId) {
      pollPlotStatus(sessionParams.plotId)
      return
    }

    if (sessionParams) {
      clearSession()
    }

    navigate('/', { replace: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Show PlotReadyView on completion (no auto-redirect — user clicks CTA)
  useEffect(() => {
    if (state.status === 'complete' && state.plotId && !isPreview) {
      // If no artifact events arrived after 3s, show ready view anyway (no artifacts to display)
      const timer = setTimeout(() => {
        setShowReadyView(true)
      }, 3000)
      return () => clearTimeout(timer)
    }
  }, [state.status, state.plotId, isPreview])

  // Sidecar callbacks
  const handleConfirm = useCallback(async () => {
    if (!state.plotId) return
    setSidecarMessages(prev => [
      ...prev,
      { id: `user-confirm-${Date.now()}`, role: 'user', content: 'Looks good, continue' },
      { id: `loading-confirm-${Date.now()}`, role: 'loading', content: 'Confirming...' },
    ])
    setIsConfirmWaiting(true)
    try {
      if (isPreview && previewToken) {
        await api.confirmPreviewOrganization(previewToken)
      } else {
        await api.confirmOrganization(state.plotId)
      }
    } catch (err) {
      console.error('[GeneratingPage] Confirm failed:', err)
      setSidecarMessages(prev => replaceLoadingMessage(prev, {
        id: `error-confirm-${Date.now()}`,
        role: 'assistant',
        content: 'Failed to confirm structure. Please try again.',
      }))
      setIsConfirmWaiting(false)
    }
  }, [state.plotId, isPreview, previewToken])

  const handleCorrection = useCallback(async (correction: string) => {
    if (!state.plotId) return
    setSidecarMessages(prev => [
      ...prev,
      { id: `user-correction-${Date.now()}`, role: 'user', content: correction },
      { id: `loading-correction-${Date.now()}`, role: 'loading', content: 'Adjusting structure...' },
    ])
    setIsConfirmWaiting(true)
    const confirmFn = (c?: string) =>
      isPreview && previewToken
        ? api.confirmPreviewOrganization(previewToken, c)
        : api.confirmOrganization(state.plotId!, c)
    try {
      await confirmFn(correction)
    } catch (err) {
      console.error('[GeneratingPage] Correction failed:', err)
      const isClientError = err instanceof ApiError && err.status >= 400 && err.status < 500
      if (!isClientError) {
        try {
          await new Promise(r => setTimeout(r, 1000))
          await confirmFn(correction)
          return
        } catch (retryErr) {
          console.error('[GeneratingPage] Retry also failed:', retryErr)
        }
      }
      setSidecarMessages(prev => replaceLoadingMessage(prev, {
        id: `error-correction-${Date.now()}`,
        role: 'assistant',
        content: 'Failed to adjust structure. Please try again.',
      }))
      setIsConfirmWaiting(false)
    }
  }, [state.plotId, isPreview, previewToken])

  // Get current params for display
  const params = getParams()
  const displayPrompt = state.plotTitle || params?.prompt || 'Your plot'

  // Progress computation — MUST be before early returns (React Rules of Hooks)
  const isComplete = state.status === 'complete'
  const totalTasks = state.tasks.length
  const hasBoard = state.groupingOptions.length > 0
  const enrichedCount = enrichedTitles.size
  const progressPercent = useMemo<number | null>(() => {
    if (isComplete) return 100
    if (state.status !== 'generating') return null
    if (enrichedCount > 0) {
      const target = totalTasks || state.taskTarget
      return target > 0 ? Math.round(30 + Math.min(65, (enrichedCount / target) * 65)) : 30
    }
    if (totalTasks > 0) {
      const frac = state.taskTarget > 0 ? totalTasks / state.taskTarget : 0.5
      return Math.round(15 + Math.min(15, frac * 15))
    }
    if (hasBoard) return 15
    if (awaitingConfirmation) return 10
    if (state.taskTarget > 0) return 5
    return null
  }, [isComplete, state.status, enrichedCount, totalTasks, state.taskTarget, hasBoard, awaitingConfirmation])

  // =============================================================================
  // RENDER: Error State
  // =============================================================================

  if (state.status === 'error') {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center px-6 bg-background safe-y">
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
              navigate('/')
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
      <div className="min-h-dvh flex flex-col items-center justify-center px-6 bg-background safe-y">
        <div className="text-center max-w-md">
          <Logo size={36} className="text-primary animate-spin-slow mx-auto mb-6" />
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
  // RENDER: Live generation — Sidecar LEFT + Board RIGHT
  // =============================================================================

  // Shared props for PlotReadyView — used in both mobile and desktop
  const plotReadyProps = state.plotId ? {
    plotId: state.plotId,
    plotTitle: state.plotTitle,
    totalTasks,
    groupNames: state.groupingOptions.map(o => o.name),
    durationDays: completionData?.duration ? Math.round(completionData.duration / 1000 / 60) : 0,
    artifactTotal,
    artifacts: readyArtifacts,
    durationSeconds: completionData?.duration ? Math.round(completionData.duration / 1000) : undefined,
    onShare: () => setShowShareDialog(true),
    onOpenPlan: () => {
      navigate(`/plots/${state.plotKey || state.plotId}?view=outline`, { replace: true })
    },
    onArtifactClick: () => {
      navigate(`/plots/${state.plotKey || state.plotId}?view=outline`, { replace: true })
    },
  } as const : null

  // Shared board content — used in both mobile and desktop
  const boardContent = isComplete && showReadyView && plotReadyProps ? (
    <PlotReadyView {...plotReadyProps} />
  ) : awaitingConfirmation && proposedOrganization ? (
    <GroupPreviewBoard options={proposedOrganization.primary.options} />
  ) : hasBoard ? (
    <LiveBoard
      groups={state.groupingOptions}
      tasks={visibleTasks}
      enrichedTitles={enrichedTitles}
      enrichingTitles={enrichingTitles}
      taskRefs={taskRefs}
      isGenerating={state.status === 'generating'}
    />
  ) : (
    <ShimmerBoard />
  )

  return (
    <div className="h-dvh flex flex-col bg-background">
      {/* Aurora progress bar — animated gradient with downward glow */}
      {!isComplete && (
        <div className="flex-shrink-0 relative">
          <div className="h-[3px] w-full bg-muted/30 overflow-hidden">
            {progressPercent !== null ? (
              <div
                className="h-full transition-[width] duration-700 ease-out relative overflow-hidden"
                style={{ width: `${progressPercent}%` }}
              >
                <div className="absolute inset-0 animate-aurora-flow" style={{
                  background: 'linear-gradient(90deg, #10b981, #06b6d4, #3b82f6, #10b981, #06b6d4)',
                  backgroundSize: '300% 100%',
                }} />
              </div>
            ) : (
              <div className="h-full w-full relative overflow-hidden">
                <div className="absolute inset-0 animate-aurora-flow" style={{
                  background: 'linear-gradient(90deg, #10b981, #06b6d4, #3b82f6, #10b981, #06b6d4)',
                  backgroundSize: '300% 100%',
                  mask: 'linear-gradient(90deg, transparent, black 20%, black 80%, transparent)',
                  WebkitMask: 'linear-gradient(90deg, transparent, black 20%, black 80%, transparent)',
                }} />
              </div>
            )}
          </div>
          <div
            className="h-2 w-full pointer-events-none transition-[width] duration-700 ease-out"
            style={{ width: progressPercent !== null ? `${progressPercent}%` : '100%' }}
          >
            <div className="h-full w-full animate-aurora-flow" style={{
              background: 'linear-gradient(90deg, #10b98140, #06b6d440, #3b82f640, #10b98140, #06b6d440)',
              backgroundSize: '300% 100%',
              filter: 'blur(4px)',
            }} />
          </div>
        </div>
      )}

      {/* Header */}
      <header className="border-b border-border px-3 md:px-6 h-12 md:h-14 flex items-center justify-between flex-shrink-0 gap-2">
        <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-1">
          <Logo size={isMobile ? 18 : 20} />
          <h1 className="text-sm font-medium text-foreground truncate min-w-0">
            {displayPrompt}
          </h1>
          {totalTasks > 0 && !isMobile && (
            <span className="text-xs text-muted-foreground tabular-nums flex-shrink-0">
              {totalTasks} task{totalTasks !== 1 ? 's' : ''}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 md:gap-3 flex-shrink-0">
          {isComplete ? (
            <div className="flex items-center gap-2 text-sm text-success animate-in fade-in duration-300">
              <CheckIcon size={14} />
              <span className="font-medium">Plot ready!</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 md:gap-3">
              {progressPercent !== null && (
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums hidden sm:block">
                  {progressPercent}%
                </span>
              )}
              {awaitingConfirmation ? (
                <div className="flex items-center gap-1.5 md:gap-2 px-2 md:px-3 py-1 md:py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20">
                  <div className="w-1.5 h-1.5 rounded-full bg-amber-500 flex-shrink-0" />
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
                    Review
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 md:gap-2 px-2 md:px-3 py-1 md:py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" />
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                    {isMobile
                      ? (elapsed > 0 ? formatElapsed(elapsed) : 'Generating')
                      : `Generating${elapsed > 0 ? ` (${formatElapsed(elapsed)})` : ''}`}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main content */}
      {isMobile ? (
        /* ── Mobile: tab switcher between progress + board ── */
        <div className="flex-1 overflow-hidden flex flex-col">
          {/* Tab bar — only show during generation, not after completion */}
          {!isComplete && (
            <div className="flex border-b border-border flex-shrink-0">
              <button
                onClick={() => setMobileTab('progress')}
                className={cn(
                  'flex-1 py-2.5 text-xs font-medium transition-colors',
                  mobileTab === 'progress'
                    ? 'text-foreground border-b-2 border-primary'
                    : 'text-muted-foreground'
                )}
              >
                Progress
              </button>
              <button
                onClick={() => setMobileTab('board')}
                className={cn(
                  'flex-1 py-2.5 text-xs font-medium transition-colors',
                  mobileTab === 'board'
                    ? 'text-foreground border-b-2 border-primary'
                    : 'text-muted-foreground'
                )}
              >
                Board
                {totalTasks > 0 && (
                  <span className="ml-1.5 text-muted-foreground">{totalTasks}</span>
                )}
              </button>
            </div>
          )}

          {/* Tab content */}
          <div className="flex-1 overflow-y-auto">
            {(isComplete && showReadyView && plotReadyProps) || mobileTab !== 'progress' ? (
              boardContent
            ) : (
              <GenerationSidecar
                messages={sidecarMessages}
                completionData={completionData}
                awaitingConfirmation={awaitingConfirmation}
                isWaiting={isConfirmWaiting}
                currentStage={currentStage}
                activityCount={activityCount}
                onConfirm={handleConfirm}
                onCorrection={handleCorrection}
              />
            )}
          </div>
        </div>
      ) : (
        /* ── Desktop: Sidecar LEFT + Board RIGHT ── */
        <div className="flex-1 overflow-hidden flex">
          {/* Sidecar */}
          <aside style={{ width: agentWidth }} className="flex-shrink-0 relative">
            {/* Resize Handle */}
            <div
              onMouseDown={() => setIsResizing(true)}
              className={cn(
                'absolute right-0 top-0 bottom-0 w-1 cursor-col-resize z-10',
                'hover:bg-primary/40 transition-colors',
                isResizing && 'bg-primary/40'
              )}
            />
            <GenerationSidecar
              messages={sidecarMessages}
              completionData={completionData}
              awaitingConfirmation={awaitingConfirmation}
              isWaiting={isConfirmWaiting}
              currentStage={currentStage}
              activityCount={activityCount}
              onConfirm={handleConfirm}
              onCorrection={handleCorrection}
            />
          </aside>

          {/* Board area / Plot Ready view */}
          <div className="flex-1 overflow-y-auto">
            {boardContent}
          </div>
        </div>
      )}

      {/* Signup CTA overlay — shown when preview generation completes */}
      {isPreview && isComplete && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 animate-in fade-in duration-300">
          <div className="bg-card border rounded-2xl p-6 md:p-8 max-w-md w-full text-center shadow-xl">
            <h2 className="text-xl md:text-2xl font-semibold mb-2">Your plot is ready!</h2>
            <p className="text-muted-foreground mb-6">
              Sign up to save it, edit tasks, and generate detailed content.
            </p>
            <Button size="lg" className="w-full" onClick={() => navigate('/signup')}>
              Create free account
            </Button>
            <p className="mt-3 text-xs text-muted-foreground">
              Already have an account?{' '}
              <Link to="/login" className="font-medium text-primary hover:underline">
                Log in
              </Link>
            </p>
          </div>
        </div>
      )}

      {/* Share dialog */}
      {showShareDialog && state.plotId && (
        <Suspense fallback={null}>
          <ShareDialog
            open={showShareDialog}
            onOpenChange={setShowShareDialog}
            plotId={state.plotId}
            plotName={state.plotTitle}
          />
        </Suspense>
      )}
    </div>
  )
}
