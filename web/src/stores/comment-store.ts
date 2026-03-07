// =============================================================================
// COMMENT STORE
// Manages comments and timeline for the active task
// =============================================================================

import { create } from 'zustand'
import { api, ApiError } from '@/lib/api'
import type { TimelineEntry, TimelineResponse, TaskComment, ReactionGroup } from '@/types'

interface CommentState {
  timeline: TimelineEntry[]
  isLoading: boolean
  hasMore: boolean
  cursor: string | null
  activeTaskId: string | null
  filter: 'all' | 'comments' | 'activity' | 'agent'
  _fetchId: number // tracks latest fetch to handle races
}

interface CommentActions {
  fetchTimeline: (taskId: string, reset?: boolean) => Promise<void>
  refreshTimeline: () => void
  addComment: (taskId: string, data: {
    body: string
    body_html?: string
    parent_comment_id?: string
    mentioned_user_ids?: string[]
    mentions_agent?: boolean
  }) => Promise<TaskComment | null>
  updateComment: (commentId: string, data: { body?: string; body_html?: string }) => Promise<boolean>
  deleteComment: (commentId: string) => Promise<boolean>
  toggleReaction: (commentId: string, emoji: string, currentUserId: string) => Promise<void>
  setFilter: (filter: CommentState['filter']) => void
  reset: () => void
}

function mergeOlderEntries(existing: TimelineEntry[], incoming: TimelineEntry[]): TimelineEntry[] {
  const existingKeys = new Set(existing.map((entry) => `${entry.type}:${entry.id}`))
  const dedupedIncoming = incoming.filter((entry) => !existingKeys.has(`${entry.type}:${entry.id}`))
  return [...dedupedIncoming, ...existing]
}

export const useCommentStore = create<CommentState & CommentActions>()(
  (set, get) => ({
    timeline: [],
    isLoading: false,
    hasMore: false,
    cursor: null,
    activeTaskId: null,
    filter: 'all',
    _fetchId: 0,

    fetchTimeline: async (taskId: string, reset = false) => {
      const isNewTask = taskId !== get().activeTaskId

      // Bump fetch ID — any in-flight fetch with an older ID will be discarded
      const fetchId = get()._fetchId + 1
      set({ _fetchId: fetchId })

      if (isNewTask) {
        set({ timeline: [], cursor: null, hasMore: false, activeTaskId: taskId })
      } else if (reset) {
        set({ cursor: null, hasMore: false })
      }

      set({ isLoading: true })
      try {
        const filterParam = get().filter === 'all' ? undefined : get().filter
        const cursor = (isNewTask || reset) ? undefined : (get().cursor ?? undefined)
        const response: TimelineResponse = await api.getTaskTimeline(taskId, {
          filter: filterParam,
          limit: 50,
          cursor,
        })

        // Discard if a newer fetch was started while we were waiting
        if (get()._fetchId !== fetchId) return

        set({
          timeline: (isNewTask || reset)
            ? response.entries
            : mergeOlderEntries(get().timeline, response.entries),
          hasMore: response.has_more,
          cursor: response.next_cursor ?? null,
          isLoading: false,
        })
      } catch (err) {
        if (get()._fetchId !== fetchId) return
        const message = err instanceof ApiError ? err.message : 'Failed to load timeline'
        console.error(message)
        set({ isLoading: false })
      }
    },

    refreshTimeline: () => {
      const taskId = get().activeTaskId
      if (taskId) {
        get().fetchTimeline(taskId, true)
      }
    },

    addComment: async (taskId, data) => {
      try {
        const comment = await api.createComment(taskId, data)
        // Optimistically add to timeline
        const entry = {
          id: comment.id,
          type: 'comment' as const,
          body: comment.body,
          body_html: comment.body_html,
          author_type: comment.author_type,
          content_type: comment.content_type,
          structured_data: comment.structured_data,
          mentioned_user_ids: comment.mentioned_user_ids,
          mentions_agent: comment.mentions_agent,
          parent_comment_id: comment.parent_comment_id,
          deleted_at: comment.deleted_at,
          task_id: comment.task_id,
          user_id: comment.user_id,
          author: comment.author,
          reply_count: 0,
          replies: [],
          reactions: comment.reactions || [],
          created_at: comment.created_at,
          updated_at: comment.updated_at,
        }
        // Only add top-level comments to timeline (replies are nested)
        if (!comment.parent_comment_id) {
          set((s) => ({ timeline: [...s.timeline, entry] }))
        } else {
          // For replies, update the parent comment's replies
          set((s) => ({
            timeline: s.timeline.map((e) => {
              if (e.type === 'comment' && e.id === comment.parent_comment_id) {
                return {
                  ...e,
                  reply_count: (e.reply_count || 0) + 1,
                  replies: [...(e.replies || []), comment],
                }
              }
              return e
            }),
          }))
        }
        // If @agent was mentioned, poll for the agent's reply.
        // Timers are guarded by activeTaskId so navigating away discards stale refreshes.
        if (data.mentions_agent) {
          const delays = [3000, 6000, 10000, 18000]
          for (const delay of delays) {
            setTimeout(() => {
              if (get().activeTaskId === taskId) {
                get().fetchTimeline(taskId, true)
              }
            }, delay)
          }
        }

        return comment
      } catch (err) {
        console.error('Failed to add comment:', err)
        return null
      }
    },

    updateComment: async (commentId, data) => {
      try {
        const updated = await api.updateComment(commentId, data)
        set((s) => ({
          timeline: s.timeline.map((e) => {
            if (e.type === 'comment' && e.id === commentId) {
              return { ...e, body: updated.body, body_html: updated.body_html, updated_at: updated.updated_at }
            }
            // Also check in replies
            if (e.type === 'comment' && e.replies?.length) {
              return {
                ...e,
                replies: e.replies.map((r) =>
                  r.id === commentId ? { ...r, body: updated.body, body_html: updated.body_html, updated_at: updated.updated_at } : r
                ),
              }
            }
            return e
          }),
        }))
        return true
      } catch {
        return false
      }
    },

    deleteComment: async (commentId) => {
      try {
        await api.deleteComment(commentId)
        set((s) => ({
          timeline: s.timeline.map((e) => {
            if (e.type === 'comment' && e.id === commentId) {
              return { ...e, body: '[deleted]', body_html: undefined, deleted_at: new Date().toISOString(), structured_data: undefined }
            }
            if (e.type === 'comment' && e.replies?.length) {
              return {
                ...e,
                replies: e.replies.map((r) =>
                  r.id === commentId ? { ...r, body: '[deleted]', body_html: undefined, deleted_at: new Date().toISOString() } : r
                ),
              }
            }
            return e
          }),
        }))
        return true
      } catch {
        return false
      }
    },

    toggleReaction: async (commentId, emoji, currentUserId) => {
      // Optimistic update helper
      const updateReactions = (reactions: ReactionGroup[] | undefined, add: boolean): ReactionGroup[] => {
        const current = reactions || []
        const idx = current.findIndex((r) => r.emoji === emoji)
        if (add) {
          if (idx >= 0) {
            return current.map((r, i) =>
              i === idx ? { ...r, count: r.count + 1, user_ids: [...r.user_ids, currentUserId], has_reacted: true } : r
            )
          }
          return [...current, { emoji, count: 1, user_ids: [currentUserId], has_reacted: true }]
        }
        // remove
        if (idx >= 0) {
          const g = current[idx]
          if (g.count <= 1) return current.filter((_, i) => i !== idx)
          return current.map((r, i) =>
            i === idx ? { ...r, count: r.count - 1, user_ids: r.user_ids.filter((uid) => uid !== currentUserId), has_reacted: false } : r
          )
        }
        return current
      }

      // Determine if we're adding or removing
      let isAdding = true
      set((s) => ({
        timeline: s.timeline.map((e) => {
          if (e.type !== 'comment') return e
          if (e.id === commentId) {
            const existing = (e.reactions || []).find((r) => r.emoji === emoji)
            isAdding = !existing?.has_reacted
            return { ...e, reactions: updateReactions(e.reactions, isAdding) }
          }
          // Check replies
          if (e.replies?.length) {
            return {
              ...e,
              replies: e.replies.map((r) => {
                if (r.id === commentId) {
                  const existing = (r.reactions || []).find((rx) => rx.emoji === emoji)
                  isAdding = !existing?.has_reacted
                  return { ...r, reactions: updateReactions(r.reactions, isAdding) }
                }
                return r
              }),
            }
          }
          return e
        }),
      }))

      try {
        const serverReactions = await api.toggleReaction(commentId, emoji)
        // Update with server truth
        set((s) => ({
          timeline: s.timeline.map((e) => {
            if (e.type !== 'comment') return e
            if (e.id === commentId) return { ...e, reactions: serverReactions }
            if (e.replies?.length) {
              return {
                ...e,
                replies: e.replies.map((r) =>
                  r.id === commentId ? { ...r, reactions: serverReactions } : r
                ),
              }
            }
            return e
          }),
        }))
      } catch {
        // Revert on error — refetch
        const taskId = get().activeTaskId
        if (taskId) get().fetchTimeline(taskId, true)
      }
    },

    setFilter: (filter) => {
      set({ filter })
      const taskId = get().activeTaskId
      if (taskId) {
        get().fetchTimeline(taskId, true)
      }
    },

    reset: () => {
      set({
        timeline: [],
        isLoading: false,
        hasMore: false,
        cursor: null,
        activeTaskId: null,
        filter: 'all',
        _fetchId: 0,
      })
    },
  })
)
