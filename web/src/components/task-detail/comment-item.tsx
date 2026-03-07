// =============================================================================
// COMMENT ITEM — Card-based renderer for human + agent comments
// Three-dot menu, always-visible reply box, emoji reactions
// =============================================================================

import { useState, useRef, useCallback, lazy, Suspense } from 'react'
import { cn } from '@/lib/utils'
import { Bot, MoreHorizontal, Pencil, Trash2, Check, X, Send, Loader2, SmilePlus } from 'lucide-react'
import { MarkdownMessage } from '@/components/markdown-message'
import { AgentCommentCard } from './agent-comment-card'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { useThemeStore } from '@/stores/theme-store'
import type { TaskComment, TimelineComment, AuthorType, ReactionGroup } from '@/types'

const Picker = lazy(() => import('emoji-picker-react'))

interface CommentItemProps {
  comment: TaskComment | TimelineComment
  currentUserId?: string
  isPlotOwner?: boolean
  onSubmitReply?: (data: {
    body: string
    mentioned_user_ids: string[]
    mentions_agent: boolean
    parent_comment_id: string
  }) => Promise<unknown>
  onEdit?: (commentId: string, body: string) => void
  onDelete?: (commentId: string) => void
  onToggleReaction?: (commentId: string, emoji: string) => void
  isReply?: boolean
}

function formatTimeAgo(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  if (diffMins < 1) return 'just now'
  if (diffMins < 60) return `${diffMins}m ago`
  const diffHours = Math.floor(diffMins / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function AuthorAvatar({ authorType, name, size = 'md' }: { authorType: AuthorType; name: string; size?: 'sm' | 'md' }) {
  const dims = size === 'sm' ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs'
  const iconSize = size === 'sm' ? 12 : 14

  if (authorType === 'agent') {
    return (
      <div className={cn(dims, 'rounded-full bg-primary/10 flex items-center justify-center shrink-0')}>
        <Bot size={iconSize} className="text-primary" />
      </div>
    )
  }
  const initial = name?.[0]?.toUpperCase() || 'U'
  return (
    <div className={cn(dims, 'rounded-full bg-muted flex items-center justify-center shrink-0 font-medium text-muted-foreground')}>
      {initial}
    </div>
  )
}

// =============================================================================
// REACTION PILLS (display only — rendered below comment body)
// =============================================================================

function ReactionPills({
  reactions,
  onToggle,
  commentId,
  compact = false,
}: {
  reactions: ReactionGroup[]
  onToggle?: (commentId: string, emoji: string) => void
  commentId: string
  compact?: boolean
}) {
  if (!reactions || reactions.length === 0) return null

  return (
    <div className="flex items-center flex-wrap gap-1 mt-1.5">
      {reactions.map((r) => (
        <button
          key={r.emoji}
          onClick={() => onToggle?.(commentId, r.emoji)}
          className={cn(
            'inline-flex items-center gap-1 rounded-full border transition-colors',
            compact ? 'px-1.5 py-0 text-[11px]' : 'px-2 py-0.5 text-xs',
            r.has_reacted
              ? 'bg-primary/10 border-primary/30 text-primary'
              : 'bg-muted/50 border-border/40 text-muted-foreground hover:border-border',
          )}
        >
          <span>{r.emoji}</span>
          <span className="tabular-nums font-medium">{r.count}</span>
        </button>
      ))}
    </div>
  )
}

// =============================================================================
// ADD REACTION BUTTON (emoji picker — rendered in header row)
// =============================================================================

function AddReactionButton({
  commentId,
  onToggle,
  size = 14,
}: {
  commentId: string
  onToggle: (commentId: string, emoji: string) => void
  size?: number
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const { theme } = useThemeStore()
  const pickerTheme = theme === 'dark' ? 'dark' : theme === 'light' ? 'light' : 'auto'

  return (
    <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
      <PopoverTrigger asChild>
        <button
          className="p-1 rounded-md transition-colors text-muted-foreground/50 hover:text-foreground hover:bg-muted/60"
        >
          <SmilePlus size={size} />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[352px] p-0 overflow-hidden" align="end" sideOffset={8}>
        <Suspense
          fallback={
            <div className="h-[350px] flex items-center justify-center">
              <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          }
        >
          <Picker
            onEmojiClick={(emojiData: { emoji: string }) => {
              onToggle(commentId, emojiData.emoji)
              setPickerOpen(false)
            }}
            emojiStyle={"native" as never}
            theme={pickerTheme as never}
            searchPlaceholder="Search emoji..."
            previewConfig={{ showPreview: false }}
            height={350}
            width="100%"
            lazyLoadEmojis
          />
        </Suspense>
      </PopoverContent>
    </Popover>
  )
}

// =============================================================================
// COMPACT REPLY INPUT (always visible)
// =============================================================================

function CompactReplyInput({
  commentId,
  isAgent,
  onSubmit,
}: {
  commentId: string
  isAgent: boolean
  onSubmit?: (data: {
    body: string
    mentioned_user_ids: string[]
    mentions_agent: boolean
    parent_comment_id: string
  }) => Promise<unknown>
}) {
  const [body, setBody] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)

  const handleSubmit = useCallback(async () => {
    const trimmed = body.trim()
    if (!trimmed || isSubmitting || !onSubmit) return
    setIsSubmitting(true)
    try {
      await onSubmit({
        body: trimmed,
        mentioned_user_ids: [],
        mentions_agent: isAgent || /\b@agent\b/i.test(trimmed),
        parent_comment_id: commentId,
      })
      setBody('')
      if (ref.current) {
        ref.current.style.height = 'auto'
      }
    } finally {
      setIsSubmitting(false)
    }
  }, [body, isSubmitting, onSubmit, isAgent, commentId])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
    if (e.key === 'Escape') {
      setBody('')
      ref.current?.blur()
    }
  }, [handleSubmit])

  return (
    <div className={cn(
      'flex items-end gap-1 rounded-lg border bg-background transition-all',
      body.trim()
        ? 'border-primary/30 ring-1 ring-primary/10'
        : 'border-border/40',
    )}>
      <textarea
        ref={ref}
        value={body}
        onChange={(e) => {
          setBody(e.target.value)
          e.target.style.height = 'auto'
          e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'
        }}
        onKeyDown={handleKeyDown}
        placeholder={isAgent ? 'Reply to Agent...' : 'Reply...'}
        rows={1}
        className="flex-1 resize-none bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground/30 focus:outline-none min-h-[32px] max-h-[120px] py-1.5 pl-3 pr-1 leading-snug"
      />
      <button
        onClick={handleSubmit}
        disabled={!body.trim() || isSubmitting}
        className={cn(
          'p-1.5 rounded-md transition-all mr-0.5 mb-0.5',
          body.trim()
            ? 'text-primary hover:bg-primary/10'
            : 'text-muted-foreground/20',
          isSubmitting && 'opacity-50',
        )}
      >
        {isSubmitting ? (
          <Loader2 size={14} className="animate-spin" />
        ) : (
          <Send size={14} />
        )}
      </button>
    </div>
  )
}

// =============================================================================
// MAIN COMMENT ITEM
// =============================================================================

export function CommentItem({
  comment,
  currentUserId,
  isPlotOwner,
  onSubmitReply,
  onEdit,
  onDelete,
  onToggleReaction,
  isReply = false,
}: CommentItemProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [editBody, setEditBody] = useState(comment.body)

  const isDeleted = !!comment.deleted_at
  const isOwn = comment.user_id === currentUserId
  const canEdit = !isDeleted && isOwn && comment.author_type === 'user'
  const canDelete = !isDeleted && ((comment.author_type === 'user' && isOwn) || !!isPlotOwner)
  const isAgent = comment.author_type === 'agent'
  const isEdited = !isDeleted && comment.updated_at && comment.created_at
    && Math.abs(new Date(comment.updated_at).getTime() - new Date(comment.created_at).getTime()) > 2000

  const authorName = isAgent
    ? 'Agent'
    : comment.author?.full_name || comment.author?.email || 'User'

  const handleSaveEdit = () => {
    if (editBody.trim() && editBody.trim() !== comment.body) {
      onEdit?.(comment.id, editBody.trim())
    }
    setIsEditing(false)
  }

  const hasHeaderActions = !isDeleted && (onToggleReaction || canEdit || canDelete)

  // Reply rendering — compact, no card
  if (isReply) {
    return (
      <div className="group relative flex gap-2.5 pl-1">
        {/* Action bar for replies */}
        {hasHeaderActions && (
          <div className="absolute top-0 right-0 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
            <div className="flex items-center gap-0.5 rounded-md border border-border/60 bg-background shadow-sm px-0.5 py-0.5">
              {onToggleReaction && (
                <AddReactionButton commentId={comment.id} onToggle={onToggleReaction} size={12} />
              )}
              {(canEdit || canDelete) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="p-1 rounded text-muted-foreground/50 hover:text-foreground hover:bg-muted/60 transition-colors">
                      <MoreHorizontal size={12} />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[120px]">
                    {canEdit && (
                      <DropdownMenuItem onClick={() => { setEditBody(comment.body); setIsEditing(true) }}>
                        <Pencil size={12} className="mr-2" />
                        Edit
                      </DropdownMenuItem>
                    )}
                    {canDelete && (
                      <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => onDelete?.(comment.id)}>
                        <Trash2 size={12} className="mr-2" />
                        Delete
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>
        )}
        <AuthorAvatar authorType={comment.author_type} name={authorName} size="sm" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className={cn('text-xs font-medium', isAgent ? 'text-primary' : 'text-foreground')}>
              {authorName}
            </span>
            <span className="text-[10px] text-muted-foreground/40">{formatTimeAgo(comment.created_at)}</span>
            {isEdited && <span className="text-[10px] text-muted-foreground/30 italic">(edited)</span>}
          </div>
          {isDeleted ? (
            <p className="text-xs text-muted-foreground/30 italic mt-0.5">[deleted]</p>
          ) : isEditing ? (
            <div className="space-y-2 mt-1">
              <textarea
                autoFocus
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs resize-none min-h-[60px] focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-shadow"
              />
              <div className="flex gap-1.5">
                <button
                  onClick={handleSaveEdit}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary text-primary-foreground text-[11px] font-medium hover:bg-primary/90 transition-colors"
                >
                  <Check size={10} /> Save
                </button>
                <button
                  onClick={() => { setEditBody(comment.body); setIsEditing(false) }}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] text-muted-foreground hover:bg-muted transition-colors"
                >
                  <X size={10} /> Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="text-[13px] text-foreground/80 leading-relaxed mt-0.5">
              <MarkdownMessage content={comment.body} />
            </div>
          )}
          {/* Reaction pills on replies */}
          {!isDeleted && !isEditing && (
            <ReactionPills
              reactions={comment.reactions || []}
              onToggle={onToggleReaction}
              commentId={comment.id}
              compact
            />
          )}
        </div>
      </div>
    )
  }

  return (
    <div className={cn(
      'group relative rounded-xl transition-colors',
      isAgent
        ? 'bg-primary/[0.03] ring-1 ring-primary/10'
        : 'bg-muted/30 ring-1 ring-border/40',
      !isDeleted && 'hover:ring-border/60',
    )}>
      {/* Action bar — top-right inside card */}
      {hasHeaderActions && (
        <div className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="flex items-center gap-0.5 rounded-lg border border-border/60 bg-background shadow-sm px-1 py-0.5">
            {onToggleReaction && (
              <AddReactionButton commentId={comment.id} onToggle={onToggleReaction} />
            )}
            {(canEdit || canDelete) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="p-1 rounded-md text-muted-foreground/50 hover:text-foreground hover:bg-muted/60 transition-colors">
                    <MoreHorizontal size={14} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-[120px]">
                  {canEdit && (
                    <DropdownMenuItem onClick={() => { setEditBody(comment.body); setIsEditing(true) }}>
                      <Pencil size={12} className="mr-2" />
                      Edit
                    </DropdownMenuItem>
                  )}
                  {canDelete && (
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => onDelete?.(comment.id)}>
                      <Trash2 size={12} className="mr-2" />
                      Delete
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      )}

      <div className="px-4 py-3">
        {/* Header row */}
        <div className="flex items-center gap-2.5 mb-2">
          <AuthorAvatar authorType={comment.author_type} name={authorName} />
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className={cn(
              'text-[13px] font-semibold truncate',
              isAgent ? 'text-primary' : 'text-foreground',
            )}>
              {authorName}
            </span>
            {isAgent && (
              <span className="text-[9px] uppercase tracking-wider px-1.5 py-px rounded-full bg-primary/10 text-primary font-bold shrink-0">
                AI
              </span>
            )}
            <span className="text-[11px] text-muted-foreground/40 shrink-0">
              {formatTimeAgo(comment.created_at)}
            </span>
            {isEdited && <span className="text-[11px] text-muted-foreground/30 italic shrink-0">(edited)</span>}
          </div>
        </div>

        {/* Body */}
        <div className="ml-[42px]">
          {isDeleted ? (
            <p className="text-sm text-muted-foreground/30 italic">[deleted]</p>
          ) : isEditing ? (
            <div className="space-y-2">
              <textarea
                autoFocus
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-sm resize-none min-h-[80px] focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-shadow"
              />
              <div className="flex gap-1.5">
                <button
                  onClick={handleSaveEdit}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors"
                >
                  <Check size={12} />
                  Save
                </button>
                <button
                  onClick={() => { setEditBody(comment.body); setIsEditing(false) }}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs text-muted-foreground hover:bg-muted transition-colors"
                >
                  <X size={12} />
                  Cancel
                </button>
              </div>
            </div>
          ) : isAgent && comment.content_type !== 'text' ? (
            <AgentCommentCard
              contentType={comment.content_type}
              body={comment.body}
              structuredData={comment.structured_data}
            />
          ) : (
            <div className="text-[13px] text-foreground/90 leading-relaxed">
              <MarkdownMessage content={comment.body} />
            </div>
          )}

          {/* Reaction pills */}
          {!isDeleted && !isEditing && (
            <ReactionPills
              reactions={comment.reactions || []}
              onToggle={onToggleReaction}
              commentId={comment.id}
            />
          )}
        </div>
      </div>

      {/* Nested replies + always-visible reply input */}
      {!isReply && (
        <div className="border-t border-border/30 py-2.5">
          <div className="pl-[58px] pr-4 space-y-2.5">
          {comment.replies?.map((reply) => (
            <CommentItem
              key={reply.id}
              comment={reply}
              currentUserId={currentUserId}
              isPlotOwner={isPlotOwner}
              onEdit={onEdit}
              onDelete={onDelete}
              onToggleReaction={onToggleReaction}
              isReply
            />
          ))}

          {/* Always-visible compact reply input */}
          {!isDeleted && onSubmitReply && (
            <CompactReplyInput
              commentId={comment.id}
              isAgent={isAgent}
              onSubmit={onSubmitReply}
            />
          )}
          </div>
        </div>
      )}
    </div>
  )
}
