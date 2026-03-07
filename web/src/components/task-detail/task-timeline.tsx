// =============================================================================
// TASK TIMELINE — Unified timeline: comments + activities
// =============================================================================

import { useEffect, useRef, useCallback } from 'react'
import { cn } from '@/lib/utils'
import { MessageSquare, Activity, Bot, List, Loader2 } from 'lucide-react'
import { useCommentStore } from '@/stores/comment-store'
import { useAuthStore } from '@/stores/auth-store'
import { CommentItem } from './comment-item'
import { ActivityItem } from './activity-item'
import { CommentInput } from './comment-input'
import type { PlotCollaborator } from '@/types'

interface TaskTimelineProps {
  taskId: string
  plotId?: string
  isPlotOwner?: boolean
  collaborators?: PlotCollaborator[]
}

const FILTER_OPTIONS = [
  { value: 'all' as const, label: 'All' },
  { value: 'comments' as const, label: 'Comments' },
  { value: 'activity' as const, label: 'Activity' },
  { value: 'agent' as const, label: 'Agent' },
] as const

export function TaskTimeline({ taskId, isPlotOwner, collaborators }: TaskTimelineProps) {
  const {
    timeline,
    isLoading,
    hasMore,
    filter,
    fetchTimeline,
    addComment,
    updateComment,
    deleteComment,
    toggleReaction,
    setFilter,
  } = useCommentStore()

  const user = useAuthStore((s) => s.user)
  const scrollRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetchTimeline(taskId, true)
  }, [taskId, fetchTimeline])

  // Auto-scroll only after the user posts a comment (not on background refreshes)
  const shouldScrollRef = useRef(false)

  const handleSubmit = useCallback(async (data: {
    body: string
    mentioned_user_ids: string[]
    mentions_agent: boolean
    parent_comment_id?: string
  }) => {
    shouldScrollRef.current = true
    await addComment(taskId, data)
    // Scroll after the optimistic entry is rendered
    requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      shouldScrollRef.current = false
    })
  }, [taskId, addComment])

  const handleEdit = useCallback(async (commentId: string, body: string) => {
    await updateComment(commentId, { body })
  }, [updateComment])

  const handleDelete = useCallback(async (commentId: string) => {
    await deleteComment(commentId)
  }, [deleteComment])

  const handleToggleReaction = useCallback((commentId: string, emoji: string) => {
    if (user?.id) {
      toggleReaction(commentId, emoji, user.id)
    }
  }, [toggleReaction, user?.id])

  const entryCount = timeline.length
  const hasEntries = entryCount > 0

  const filterMeta: Record<string, { label: string; icon: typeof MessageSquare; emptyText: string }> = {
    all: { label: 'All', icon: List, emptyText: 'No activity yet — start a conversation' },
    comments: { label: 'Comments', icon: MessageSquare, emptyText: 'No comments yet — start a conversation' },
    activity: { label: 'Activity', icon: Activity, emptyText: 'No activity recorded yet' },
    agent: { label: 'Agent', icon: Bot, emptyText: 'No agent responses yet — mention @agent in a comment' },
  }

  const current = filterMeta[filter] || filterMeta.all
  const FilterIcon = current.icon

  return (
    <div className="flex flex-col border-t border-border/60 mt-1">
      {/* Section header */}
      <div className="flex items-center justify-between px-6 pt-5 pb-3">
        <div className="flex items-center gap-2.5">
          <FilterIcon size={15} className="text-muted-foreground/60" />
          <span className="text-sm font-medium text-foreground">{current.label}</span>
          {entryCount > 0 && (
            <span className="text-[11px] text-muted-foreground/40 tabular-nums font-medium">
              {entryCount}
            </span>
          )}
        </div>

        {/* Filter tabs */}
        <div className="flex items-center rounded-lg bg-muted/40 p-0.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setFilter(opt.value)}
              className={cn(
                'px-2.5 py-1 rounded-md text-[11px] font-medium transition-all',
                filter === opt.value
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground/50 hover:text-muted-foreground',
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Timeline entries */}
      <div ref={scrollRef} className="overflow-y-auto min-h-[80px] max-h-[500px]">
        {/* Loading state */}
        {isLoading && !hasEntries && (
          <div className="flex items-center justify-center py-10">
            <Loader2 size={18} className="animate-spin text-muted-foreground/30" />
          </div>
        )}

        {/* Empty state */}
        {!isLoading && !hasEntries && (
          <div className="flex flex-col items-center justify-center py-10 gap-2">
            <div className="w-10 h-10 rounded-full bg-muted/50 flex items-center justify-center">
              <FilterIcon size={18} className="text-muted-foreground/30" />
            </div>
            <p className="text-xs text-muted-foreground/40">
              {current.emptyText}
            </p>
          </div>
        )}

        {/* Entries */}
        {hasEntries && (
          <div className="px-5 pb-3 space-y-2.5">
            {hasMore && (
              <div className="flex justify-center py-1">
                <button
                  onClick={() => fetchTimeline(taskId)}
                  className="text-[11px] text-primary/70 hover:text-primary font-medium transition-colors px-3 py-1 rounded-md hover:bg-primary/5"
                >
                  Load earlier...
                </button>
              </div>
            )}

            {timeline.map((entry) => {
              if (entry.type === 'comment') {
                return (
                  <CommentItem
                    key={entry.id}
                    comment={entry}
                    currentUserId={user?.id}
                    isPlotOwner={isPlotOwner}
                    onSubmitReply={handleSubmit}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                    onToggleReaction={handleToggleReaction}
                  />
                )
              }
              if (entry.type === 'activity') {
                return <ActivityItem key={entry.id} activity={entry} />
              }
              return null
            })}

            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Comment input */}
      <CommentInput
        onSubmit={handleSubmit}
        collaborators={collaborators}
      />
    </div>
  )
}
