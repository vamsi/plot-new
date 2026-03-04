// =============================================================================
// AGENT ORCHESTRA TIMELINE
// =============================================================================
//
// Vertical spine timeline where each generation stage is a named AI agent.
//
// Layout: thin vertical line on the left, node dots on the spine,
// content to the right. One animation per state — nothing competes.
//
//   ● Architect                    2s     done: green dot, muted text
//   │
//   ◉ Task Builder                 5s     active: orbit ring, expanded
//   │  Creating 'Homepage'...
//   │  ████████░░ 12/25
//   ┊
//   ○ Timeline Planner                    pending: hollow dot, dim
//   ┊
//   ○ Finalizer
//

import { useState, useEffect, useRef } from 'react'
import {
  GridIcon,
  BoardIcon,
  SparkIcon,
  TimelineIcon,
  SearchIcon,
  FlagIcon,
  CheckIcon,
} from '@/components/icons'
import { cn } from '@/lib/utils'
import type { GenStage } from '@/components/generation-sidecar'

// =============================================================================
// HOOKS
// =============================================================================

function useStageElapsed(stage: GenStage): number | null {
  const [elapsed, setElapsed] = useState<number | null>(null)

  useEffect(() => {
    if (stage.status === 'active' && stage.startedAt) {
      const tick = () => setElapsed(Math.floor((Date.now() - stage.startedAt!) / 1000))
      tick()
      const id = setInterval(tick, 1000)
      return () => clearInterval(id)
    }
    if (stage.status === 'done' && stage.startedAt && stage.completedAt) {
      setElapsed(Math.floor((stage.completedAt - stage.startedAt) / 1000))
    } else {
      setElapsed(null)
    }
  }, [stage.status, stage.startedAt, stage.completedAt])

  return elapsed
}

function formatTime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}m ${s}s`
}

// =============================================================================
// ICON MAPPING
// =============================================================================

const ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  grid: GridIcon,
  board: BoardIcon,
  spark: SparkIcon,
  timeline: TimelineIcon,
  search: SearchIcon,
  flag: FlagIcon,
}

// =============================================================================
// NODE DOT — the circle on the spine for each stage
// =============================================================================

function NodeDot({ status }: { status: GenStage['status'] }) {
  if (status === 'done') {
    return (
      <div className="relative w-5 h-5 flex items-center justify-center z-10">
        <div className="w-5 h-5 rounded-full bg-emerald-500/15 flex items-center justify-center animate-agent-check">
          <CheckIcon size={9} className="text-emerald-500" />
        </div>
      </div>
    )
  }

  if (status === 'active') {
    return (
      <div className="relative w-5 h-5 flex items-center justify-center z-10">
        {/* Amber arc loader — spins around the center dot */}
        <svg
          className="absolute inset-0 w-5 h-5 animate-agent-orbit pointer-events-none"
          viewBox="0 0 20 20"
          fill="none"
        >
          <circle
            cx="10"
            cy="10"
            r="7.5"
            stroke="rgb(251 191 36 / 0.12)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle
            cx="10"
            cy="10"
            r="7.5"
            stroke="rgb(251 191 36 / 0.75)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="14 33"
          />
        </svg>
        {/* Center dot */}
        <div className="w-2 h-2 rounded-full bg-primary relative z-10" />
      </div>
    )
  }

  // pending
  return (
    <div className="relative w-5 h-5 flex items-center justify-center z-10">
      <div className="w-[7px] h-[7px] rounded-full border border-muted-foreground/25" />
    </div>
  )
}

// =============================================================================
// SPINE CONNECTOR — short vertical line threading between cards
// =============================================================================

function SpineConnector({ from, to }: { from: GenStage['status']; to: GenStage['status'] }) {
  const done = from === 'done' && (to === 'done' || to === 'active')

  return (
    <div className="pl-[19px] py-px">
      <div
        className={cn(
          'w-px min-h-[8px]',
          done
            ? 'bg-emerald-500/20'
            : 'border-l border-dashed border-muted-foreground/12',
        )}
      />
    </div>
  )
}

// =============================================================================
// STAGE CARD — one card of the timeline
// =============================================================================

function StageCard({ stage }: { stage: GenStage }) {
  const elapsed = useStageElapsed(stage)
  const agent = stage.agent
  const prevStatusRef = useRef(stage.status)
  const [fresh, setFresh] = useState(false)

  useEffect(() => {
    if (prevStatusRef.current !== stage.status && stage.status === 'done') {
      setFresh(true)
      const t = setTimeout(() => setFresh(false), 600)
      prevStatusRef.current = stage.status
      return () => clearTimeout(t)
    }
    prevStatusRef.current = stage.status
  }, [stage.status])

  if (!agent) return null

  const Icon = ICONS[agent.iconId] || GridIcon
  const isDone = stage.status === 'done'
  const isActive = stage.status === 'active'
  const isPending = stage.status === 'pending'

  return (
    <div
      className={cn(
        'rounded-lg animate-agent-fade-in',
        isDone && 'border border-border/40',
        isActive && 'bg-card border border-border shadow-[0_1px_4px_rgba(0,0,0,0.05)]',
        isPending && 'border border-dashed border-muted-foreground/10',
        fresh && 'transition-colors duration-300',
      )}
    >
      {/* ── Header row ── */}
      <div className="flex items-center gap-2.5 px-2.5 min-h-[36px]">
        <NodeDot status={stage.status} />

        {isActive && (
          <div className="w-5 h-5 rounded-md bg-primary/8 flex items-center justify-center flex-shrink-0">
            <Icon size={11} className="text-primary/70" />
          </div>
        )}

        <span
          className={cn(
            'text-[13px] flex-1 min-w-0 truncate',
            isDone && 'text-muted-foreground/70',
            isActive && 'text-foreground font-medium',
            isPending && 'text-muted-foreground/35',
          )}
        >
          {agent.agentName}
        </span>

        {stage.detail && isDone && (
          <span className="text-[10px] text-muted-foreground/40 tabular-nums flex-shrink-0">
            {stage.detail}
          </span>
        )}
        {elapsed !== null && (
          <span
            className={cn(
              'text-[10px] tabular-nums flex-shrink-0',
              isDone ? 'text-muted-foreground/30' : 'text-primary/60',
            )}
          >
            {formatTime(elapsed)}
          </span>
        )}
      </div>

      {/* ── Active expansion ── */}
      {isActive && (
        <div className="pl-10 pr-3 pb-2.5 space-y-2">
          {stage.actionText && (
            <p className="text-[11px] text-muted-foreground/60 leading-relaxed line-clamp-2">
              {stage.actionText}
            </p>
          )}

          {stage.progress && stage.progress.total > 0 && (
            <div className="flex items-center gap-2">
              <div className="flex-1 h-[3px] bg-muted/50 rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary/50 rounded-full transition-all duration-500 ease-out"
                  style={{ width: `${Math.min(100, (stage.progress.current / stage.progress.total) * 100)}%` }}
                />
              </div>
              <span className="text-[10px] text-muted-foreground/40 tabular-nums flex-shrink-0">
                {stage.progress.current}/{stage.progress.total}
              </span>
            </div>
          )}

          {stage.activityItems && stage.activityItems.length > 0 && (
            <div className="space-y-px">
              {stage.activityItems.slice(-3).map((item, i) => (
                <div
                  key={`${item}-${i}`}
                  className="flex items-center gap-1.5 animate-agent-item-in"
                  style={{ animationDelay: `${i * 40}ms` }}
                >
                  <div className="w-[3px] h-[3px] rounded-full bg-primary/25 flex-shrink-0" />
                  <span className="text-[10px] text-muted-foreground/45 truncate leading-tight">{item}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// AGENT TIMELINE (main export)
// =============================================================================

export function AgentTimeline({ stages }: { stages: GenStage[] }) {
  return (
    <div className="w-full py-0.5 space-y-0.5 select-none">
      {stages.map((stage, i) => (
        <div key={stage.id}>
          <StageCard stage={stage} />
          {i < stages.length - 1 && (
            <SpineConnector from={stage.status} to={stages[i + 1].status} />
          )}
        </div>
      ))}
    </div>
  )
}
