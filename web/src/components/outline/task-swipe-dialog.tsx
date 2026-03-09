// =============================================================================
// TASK SWIPE DIALOG — Tinder-style task review mode
// =============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ArtifactEditorModal } from '@/components/artifacts'
import { InlineTaskDetail } from '@/components/task-detail'
import { useSwipeGesture } from '@/hooks/use-swipe-gesture'
import { TaskSwipeCard } from './task-swipe-card'
import { StatusIcon, STATUS_LABELS } from './outline-shared'
import { cn } from '@/lib/utils'
import type { Task, Artifact, TaskStatus } from '@/types'

// Statuses available for the left-swipe action (everything except done — that's the right swipe)
const LEFT_ACTION_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'review']

interface TaskSwipeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  tasks: Task[]
  artifactsByTask: Map<string, Artifact[]>
  onTaskUpdate: (taskId: string, updates: Partial<Task>) => Promise<void>
  onArtifactsChanged?: () => void
  plotId?: string
}

export function TaskSwipeDialog({
  open,
  onOpenChange,
  tasks,
  artifactsByTask,
  onTaskUpdate,
  onArtifactsChanged,
  plotId,
}: TaskSwipeDialogProps) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [animatingOut, setAnimatingOut] = useState<'left' | 'right' | null>(null)
  const [openArtifact, setOpenArtifact] = useState<Artifact | null>(null)
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null)
  const [leftAction, setLeftAction] = useState<TaskStatus>('in_progress')
  const [showStatusPicker, setShowStatusPicker] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)

  // Snapshot reviewable tasks when the dialog opens so the list doesn't shift
  // as optimistic updates filter tasks out mid-session (which causes double-advance skipping)
  const [reviewableTasks, setReviewableTasks] = useState<Task[]>([])
  const prevOpen = useRef(false)
  const tasksRef = useRef(tasks)
  tasksRef.current = tasks
  const animTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Clean up animation timeouts on unmount
  useEffect(() => {
    return () => {
      if (animTimeoutRef.current) clearTimeout(animTimeoutRef.current)
    }
  }, [])

  // Reset state when dialog opens (snapshot on closed→open transition only)
  useEffect(() => {
    if (open && !prevOpen.current) {
      setReviewableTasks(tasksRef.current.filter((t) => t.status !== 'done' && t.status !== 'cancelled'))
      setCurrentIndex(0)
      setAnimatingOut(null)
      setOpenArtifact(null)
      setDetailTaskId(null)
      setShowStatusPicker(false)
    }
    prevOpen.current = open
  }, [open])

  // Close status picker on outside click
  useEffect(() => {
    if (!showStatusPicker) return
    const handler = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setShowStatusPicker(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [showStatusPicker])

  const currentTask = reviewableTasks[currentIndex]
  const isComplete = currentIndex >= reviewableTasks.length
  const showDetail = !!detailTaskId

  const swipeRef = useRef<{ reset: () => void }>({ reset: () => {} })

  const advance = useCallback(() => {
    setAnimatingOut(null)
    setDetailTaskId(null)
    swipeRef.current.reset()
    setCurrentIndex((i) => i + 1)
  }, [])

  const handleDone = useCallback(() => {
    if (!currentTask || animatingOut) return
    setAnimatingOut('right')
    setDetailTaskId(null)
    setShowStatusPicker(false)
    onTaskUpdate(currentTask.id, { status: 'done' }).catch(() => {})
    animTimeoutRef.current = setTimeout(advance, 350)
  }, [currentTask, animatingOut, onTaskUpdate, advance])

  const handleLeftAction = useCallback(() => {
    if (!currentTask || animatingOut) return
    setAnimatingOut('left')
    setDetailTaskId(null)
    setShowStatusPicker(false)
    // Apply the chosen status (skip if it's the same as current)
    if (currentTask.status !== leftAction) {
      onTaskUpdate(currentTask.id, { status: leftAction }).catch(() => {})
    }
    animTimeoutRef.current = setTimeout(advance, 350)
  }, [currentTask, animatingOut, leftAction, onTaskUpdate, advance])

  const swipe = useSwipeGesture({
    onSwipeRight: handleDone,
    onSwipeLeft: handleLeftAction,
    threshold: 120,
    enabled: !openArtifact && !animatingOut && !showDetail && !showStatusPicker,
  })
  swipeRef.current = swipe

  // Keyboard shortcuts
  useEffect(() => {
    if (!open || isComplete || openArtifact) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showDetail) {
        e.preventDefault()
        e.stopPropagation()
        setDetailTaskId(null)
        return
      }
      if (e.key === 'Escape' && showStatusPicker) {
        e.preventDefault()
        setShowStatusPicker(false)
        return
      }
      if (showDetail || showStatusPicker) return
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault()
        handleDone()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        handleLeftAction()
      }
    }
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [open, isComplete, openArtifact, showDetail, showStatusPicker, handleDone, handleLeftAction])

  const reviewed = currentIndex
  const total = reviewableTasks.length
  const progressPct = total > 0 ? (reviewed / total) * 100 : 0

  const leftLabel = STATUS_LABELS[leftAction] || leftAction

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-2xl h-[85vh] flex flex-col gap-0 p-0 overflow-hidden">
          <DialogTitle className="sr-only">Review Tasks</DialogTitle>

          {/* Progress bar — z-40 to stay above cards */}
          <div className="px-5 pt-4 pb-2 flex-shrink-0 relative z-40 bg-card">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-muted-foreground">
                {reviewed}/{total} reviewed
              </span>
              <span className="text-xs text-muted-foreground">
                {total - reviewed} remaining
              </span>
            </div>
            <div className="h-1 bg-border rounded-full overflow-hidden">
              <div
                className="h-full bg-status-done rounded-full transition-all duration-500 ease-out"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Main content area */}
          <div className="flex-1 overflow-hidden relative flex flex-col min-h-0">
            {isComplete ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-4 px-5">
                <div className="w-16 h-16 rounded-full bg-status-done/15 flex items-center justify-center">
                  <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
                    <path d="M8 16.5l6 6 10-11" stroke="var(--status-done)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-foreground mb-1">All caught up!</h3>
                  <p className="text-sm text-muted-foreground">
                    You've reviewed all {total} task{total !== 1 ? 's' : ''}.
                  </p>
                </div>
                <button
                  onClick={() => onOpenChange(false)}
                  className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity"
                >
                  Close
                </button>
              </div>
            ) : detailTaskId ? (
              <InlineTaskDetail
                taskId={detailTaskId}
                onBack={() => setDetailTaskId(null)}
                onTaskClick={(id) => setDetailTaskId(id)}
                plotId={plotId}
                onArtifactCreated={onArtifactsChanged}
              />
            ) : (
              <div className="h-full px-5 py-4 relative">
                {[2, 1, 0].map((offset) => {
                  const idx = currentIndex + offset
                  const task = reviewableTasks[idx]
                  if (!task) return null
                  const isTop = offset === 0
                  const cardArtifacts = artifactsByTask.get(task.id) ?? []

                  return (
                    <TaskSwipeCard
                      key={task.id}
                      task={task}
                      artifacts={cardArtifacts}
                      stackIndex={offset}
                      isTop={isTop}
                      style={isTop ? (animatingOut ? {
                        transform: animatingOut === 'right'
                          ? 'translate(150%, 0) rotate(20deg)'
                          : 'translate(-150%, 0) rotate(-20deg)',
                        opacity: 0,
                        transition: 'transform 0.35s ease, opacity 0.35s ease',
                      } : swipe.style) : undefined}
                      swipeDirection={isTop ? (animatingOut ?? swipe.direction) : null}
                      swipeProgress={isTop ? (animatingOut ? 1 : swipe.progress) : 0}
                      isDragging={isTop ? swipe.isDragging : false}
                      handlers={isTop && !animatingOut ? swipe.handlers : undefined}
                      onArtifactClick={(a) => setOpenArtifact(a)}
                      onCardClick={() => setDetailTaskId(task.id)}
                      leftActionLabel={leftLabel}
                    />
                  )
                })}
              </div>
            )}
          </div>

          {/* Action buttons — z-40 to stay above cards */}
          {!isComplete && (
            <div className="px-5 pb-5 pt-2 flex items-center justify-center gap-3 flex-shrink-0 relative z-40 bg-card">
              {/* Left action — status picker */}
              <div className="relative" ref={pickerRef}>
                <div className="flex items-stretch">
                  {/* Main action button */}
                  <button
                    onClick={handleLeftAction}
                    disabled={!!animatingOut}
                    className="flex items-center gap-2 pl-4 pr-3 py-2.5 rounded-l-lg border border-border text-sm font-medium text-muted-foreground hover:bg-muted/50 transition-colors disabled:opacity-50"
                  >
                    <StatusIcon status={leftAction} />
                    {leftLabel}
                  </button>
                  {/* Dropdown toggle */}
                  <button
                    onClick={() => setShowStatusPicker((v) => !v)}
                    className="flex items-center px-2 rounded-r-lg border border-l-0 border-border text-muted-foreground hover:bg-muted/50 transition-colors"
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <path d="M3 5l3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>

                {/* Status dropdown */}
                {showStatusPicker && (
                  <div className="absolute bottom-full mb-1 left-0 bg-popover border border-border rounded-lg shadow-lg py-1 min-w-[160px] z-50">
                    {LEFT_ACTION_STATUSES.map((status) => (
                      <button
                        key={status}
                        onClick={() => {
                          setLeftAction(status)
                          setShowStatusPicker(false)
                        }}
                        className={cn(
                          'w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left hover:bg-muted/50 transition-colors',
                          leftAction === status && 'bg-muted/30 font-medium',
                        )}
                      >
                        <StatusIcon status={status} />
                        <span>{STATUS_LABELS[status]}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Right action — Done */}
              <button
                onClick={handleDone}
                disabled={!!animatingOut}
                className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-status-done text-white text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path d="M4 8.5l3 3 5-5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Done
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Artifact editor overlay */}
      {openArtifact && (
        <ArtifactEditorModal
          artifact={openArtifact}
          open={!!openArtifact}
          onClose={() => setOpenArtifact(null)}
        />
      )}
    </>
  )
}
