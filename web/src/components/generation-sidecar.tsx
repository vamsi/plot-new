// =============================================================================
// GENERATION SIDECAR — Chat-narrated progress during plan generation
// =============================================================================
//
// Shows AI-narrated messages as generation progresses. Phase confirmation
// becomes a natural conversation with full message history.
//

import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Logo, SendIcon, CheckIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import type { AIProposedPhase } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

export type GenStageStatus = 'pending' | 'active' | 'done'

export interface GenStage {
  id: string
  label: string
  status: GenStageStatus
  startedAt?: number
  completedAt?: number
  detail?: string
}

export interface GenSidecarMessage {
  id: string
  role: 'user' | 'assistant' | 'loading'
  content: string
  phases?: AIProposedPhase[]
  assumptions?: string[]
  stages?: GenStage[]
}

export interface CompletionData {
  totalTasks: number
  duration: number
  kitArtifactsGenerated?: number
}

interface GenerationSidecarProps {
  messages: GenSidecarMessage[]
  progressStatus: string | null
  completionData: CompletionData | null
  awaitingConfirmation: boolean
  isWaiting: boolean
  showTips: boolean
  onConfirm: () => void
  onCorrection: (correction: string) => void
}

// =============================================================================
// HELPERS
// =============================================================================

function formatDuration(ms: number): string {
  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(1)}s`
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds % 60)
  return `${m}m ${s}s`
}

// =============================================================================
// TIPS
// =============================================================================

const TIPS = [
  'You can invite collaborators to any plan via the Share button',
  'Use the timeline view to visualize task dependencies',
  'Tasks support rich markdown descriptions with checklists',
  'Pin important tasks to keep them visible at the top of your board',
  'Use the board view to drag and drop tasks between phases',
  'Every task has its own AI thread for detailed planning',
]

// =============================================================================
// STAGE TIMELINE — live-updating progress stages as a chat message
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

function formatStageTime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}m ${s}s`
}

function GenStageRow({ stage }: { stage: GenStage }) {
  const elapsed = useStageElapsed(stage)

  return (
    <div className="flex items-center gap-2.5 py-1.5">
      {/* Status indicator */}
      {stage.status === 'done' ? (
        <div className="w-4 h-4 rounded-full bg-emerald-500/15 flex items-center justify-center flex-shrink-0">
          <CheckIcon size={10} className="text-emerald-500" />
        </div>
      ) : stage.status === 'active' ? (
        <div className="w-4 h-4 flex items-center justify-center flex-shrink-0">
          <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
        </div>
      ) : (
        <div className="w-4 h-4 flex items-center justify-center flex-shrink-0">
          <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40" />
        </div>
      )}

      {/* Label */}
      <span
        className={cn(
          'text-sm flex-1 min-w-0',
          stage.status === 'done' && 'text-muted-foreground',
          stage.status === 'active' && 'text-foreground font-medium',
          stage.status === 'pending' && 'text-muted-foreground/60'
        )}
      >
        {stage.label}
      </span>

      {/* Detail + time */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {stage.detail && (
          <span className="text-xs text-muted-foreground">{stage.detail}</span>
        )}
        {elapsed !== null && (
          <span
            className={cn(
              'text-xs tabular-nums',
              stage.status === 'done' ? 'text-muted-foreground/60' : 'text-primary font-medium'
            )}
          >
            {formatStageTime(elapsed)}
          </span>
        )}
      </div>
    </div>
  )
}

function GenStageTimeline({ stages }: { stages: GenStage[] }) {
  return (
    <div className="flex gap-2.5">
      <div className="w-6 h-6 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
        <Logo size={14} className="text-primary" />
      </div>
      <div className="min-w-0 max-w-[85%]">
        <div className="bg-card border border-border rounded-xl rounded-bl-sm px-3.5 py-2.5">
          {stages.map(stage => (
            <GenStageRow key={stage.id} stage={stage} />
          ))}
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// GEN MESSAGE BUBBLE — renders user or assistant messages
// =============================================================================

function GenMessageBubble({ message }: { message: GenSidecarMessage }) {
  // Stage timeline message — render as timeline instead of text bubble
  if (message.stages) {
    return <GenStageTimeline stages={message.stages} />
  }

  const isUser = message.role === 'user'

  return (
    <div className={cn('flex gap-2.5', isUser ? 'flex-row-reverse' : 'flex-row')}>
      {!isUser && (
        <div className="w-6 h-6 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
          <Logo size={14} className="text-primary" />
        </div>
      )}
      <div className={cn('min-w-0 max-w-[85%]', isUser && 'text-right')}>
        <div
          className={cn(
            'inline-block rounded-xl px-3.5 py-2.5 text-sm leading-relaxed max-w-full wrap-break-word',
            isUser
              ? 'bg-primary text-primary-foreground rounded-br-sm'
              : 'bg-card border border-border rounded-bl-sm'
          )}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : (
            <MarkdownMessage content={message.content} />
          )}
        </div>

        {/* Phase list card */}
        {message.phases && message.phases.length > 0 && (
          <div className="mt-2 bg-card border border-border rounded-xl px-3.5 py-2.5 space-y-2 text-left">
            {message.phases.map((phase, j) => (
              <div key={j} className="flex items-start gap-2.5">
                <div
                  className="color-dot-lg mt-1"
                  style={{ backgroundColor: phase.color }}
                />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-foreground">{phase.name}</div>
                  <div className="text-xs text-muted-foreground leading-relaxed">{phase.description}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Assumptions block */}
        {message.assumptions && message.assumptions.length > 0 && (
          <div className="mt-2 bg-muted/30 border border-border rounded-xl px-3.5 py-2.5 text-left">
            <div className="text-xs font-medium text-muted-foreground mb-1.5">Assumptions</div>
            <ul className="text-xs text-muted-foreground space-y-1">
              {message.assumptions.map((a, j) => (
                <li key={j} className="flex gap-1.5">
                  <span className="text-muted-foreground/60 flex-shrink-0">•</span>
                  <span>{a}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// GEN LOADING MESSAGE — loading dots with label
// =============================================================================

function GenLoadingMessage({ content }: { content: string }) {
  return (
    <div className="flex gap-2.5">
      <div className="w-6 h-6 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
        <Logo size={14} className="text-primary" />
      </div>
      <div className="bg-card border border-border rounded-xl rounded-bl-sm px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <div className="flex gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: '0ms' }} />
            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: '150ms' }} />
            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: '300ms' }} />
          </div>
          <span className="text-sm text-muted-foreground">{content}</span>
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// GEN PROGRESS STATUS — thin bar with spinning logo + status text
// =============================================================================

function GenProgressStatus({ status }: { status: string }) {
  return (
    <div className="flex items-center gap-2 px-4 py-2.5 border-t border-border bg-muted/20">
      <Logo size={14} className="text-primary animate-spin-slow flex-shrink-0" />
      <span className="text-xs text-muted-foreground font-medium truncate">{status}</span>
    </div>
  )
}

// =============================================================================
// GEN TIP CARD — rotating platform feature tips
// =============================================================================

function GenTipCard() {
  const [tipIndex, setTipIndex] = useState(0)
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const interval = setInterval(() => {
      setVisible(false)
      setTimeout(() => {
        setTipIndex(prev => (prev + 1) % TIPS.length)
        setVisible(true)
      }, 300)
    }, 8000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="px-4 pb-3">
      <div className="bg-muted/30 border border-border rounded-xl px-3 py-2.5">
        <div className={cn(
          'flex items-start gap-2 transition-opacity duration-300',
          visible ? 'opacity-100' : 'opacity-0'
        )}>
          <span className="text-xs flex-shrink-0 mt-0.5">✨</span>
          <span className="text-xs text-muted-foreground leading-relaxed">{TIPS[tipIndex]}</span>
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// COMPLETION SUMMARY
// =============================================================================

function CompletionSummary({ data }: { data: CompletionData }) {
  return (
    <div className="flex gap-2.5">
      <div className="w-6 h-6 rounded-md bg-emerald-500/15 flex items-center justify-center flex-shrink-0 mt-0.5">
        <CheckIcon size={14} className="text-emerald-500" />
      </div>
      <div className="min-w-0 max-w-[85%]">
        <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-xl rounded-bl-sm px-3.5 py-3 space-y-2.5">
          <span className="text-sm font-semibold text-foreground">Plan ready!</span>
          <div className="flex items-center gap-4">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-0.5">Tasks</div>
              <div className="text-base font-semibold text-foreground tabular-nums">{data.totalTasks}</div>
            </div>
            <div className="w-px h-8 bg-emerald-500/15" />
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-0.5">Duration</div>
              <div className="text-base font-semibold text-foreground tabular-nums">{formatDuration(data.duration)}</div>
            </div>
            {data.kitArtifactsGenerated != null && data.kitArtifactsGenerated > 0 && (
              <>
                <div className="w-px h-8 bg-emerald-500/15" />
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-0.5">Artifacts</div>
                  <div className="text-base font-semibold text-foreground tabular-nums">{data.kitArtifactsGenerated}</div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// GEN INPUT FOOTER — confirm button + correction textarea + send
// =============================================================================

function GenInputFooter({
  isWaiting,
  onConfirm,
  onCorrection,
}: {
  isWaiting: boolean
  onConfirm: () => void
  onCorrection: (text: string) => void
}) {
  const [input, setInput] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const handleSend = () => {
    const text = input.trim()
    if (!text) return
    setInput('')
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
    onCorrection(text)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="px-3 pb-3 pt-2 flex-shrink-0 border-t border-border space-y-2">
      <Button
        onClick={onConfirm}
        disabled={isWaiting}
        className="w-full"
        size="sm"
      >
        <CheckIcon size={14} className="mr-1.5" />
        Looks good, continue
      </Button>

      <div className="flex items-end gap-2 bg-secondary rounded-xl border border-transparent focus-within:border-border-hover transition-colors">
        <textarea
          ref={textareaRef}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Suggest changes..."
          disabled={isWaiting}
          rows={1}
          className={cn(
            'flex-1 py-2.5 pl-3.5 pr-1 bg-transparent text-sm text-foreground leading-relaxed',
            'placeholder:text-muted-foreground/60',
            'outline-hidden resize-none',
            'disabled:opacity-50',
            'min-h-[40px] max-h-[80px]'
          )}
          onInput={(e) => {
            const target = e.target as HTMLTextAreaElement
            target.style.height = 'auto'
            target.style.height = Math.min(target.scrollHeight, 80) + 'px'
          }}
        />
        <Button
          size="icon"
          variant={input.trim() ? 'default' : 'ghost'}
          className="h-8 w-8 mr-1.5 mb-1.5 flex-shrink-0"
          onClick={handleSend}
          disabled={!input.trim() || isWaiting}
        >
          <SendIcon size={14} />
        </Button>
      </div>
    </div>
  )
}

// =============================================================================
// GENERATION SIDECAR (main export)
// =============================================================================

export function GenerationSidecar({
  messages,
  progressStatus,
  completionData,
  awaitingConfirmation,
  isWaiting,
  showTips,
  onConfirm,
  onCorrection,
}: GenerationSidecarProps) {
  const scrollRef = useRef<HTMLDivElement>(null)

  const isComplete = !!completionData

  // Auto-scroll when messages change
  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, progressStatus])

  return (
    <div className="h-full flex flex-col bg-background border-r border-border overflow-hidden">
      {/* Header */}
      <header className="flex items-center gap-2 px-3 h-12 border-b border-border flex-shrink-0">
        <Logo size={16} className="text-primary flex-shrink-0" />
        <span className="text-xs font-medium text-foreground">
          {isComplete ? 'Complete' : 'Generating'}
        </span>
      </header>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto min-h-0">
        <div className="p-4 space-y-4">
          {messages.map(message =>
            message.role === 'loading' ? (
              <GenLoadingMessage key={message.id} content={message.content} />
            ) : (
              <GenMessageBubble key={message.id} message={message} />
            )
          )}

          {/* Completion summary at end of messages */}
          {completionData && (
            <CompletionSummary data={completionData} />
          )}

          <div ref={scrollRef} />
        </div>
      </div>

      {/* Progress status bar */}
      {progressStatus && !isComplete && (
        <GenProgressStatus status={progressStatus} />
      )}

      {/* Tip card */}
      {showTips && progressStatus && !isComplete && !awaitingConfirmation && (
        <GenTipCard />
      )}

      {/* Input footer — only during phase confirmation */}
      {awaitingConfirmation && (
        <GenInputFooter
          isWaiting={isWaiting}
          onConfirm={onConfirm}
          onCorrection={onCorrection}
        />
      )}
    </div>
  )
}
