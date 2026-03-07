// =============================================================================
// COMMENT INPUT — Clean comment composer with @mention support
// =============================================================================

import { useState, useRef, useCallback } from 'react'
import { cn } from '@/lib/utils'
import { Send, AtSign, Bot, Loader2 } from 'lucide-react'
import type { PlotCollaborator } from '@/types'

interface CommentInputProps {
  onSubmit: (data: {
    body: string
    mentioned_user_ids: string[]
    mentions_agent: boolean
  }) => Promise<void>
  collaborators?: PlotCollaborator[]
  placeholder?: string
}

interface MentionOption {
  id: string
  label: string
  type: 'user' | 'agent'
}

export function CommentInput({
  onSubmit,
  collaborators = [],
  placeholder = 'Write a comment...',
}: CommentInputProps) {
  const [body, setBody] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showMentions, setShowMentions] = useState(false)
  const [mentionQuery, setMentionQuery] = useState('')
  const [mentionedIds, setMentionedIds] = useState<Set<string>>(new Set())
  const [mentionsAgent, setMentionsAgent] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const mentionOptions: MentionOption[] = [
    { id: '__agent__', label: 'Agent', type: 'agent' },
    ...collaborators
      .filter((c) => c.user)
      .map((c) => ({
        id: c.user_id || c.id,
        label: c.user?.full_name || c.user?.email || c.email,
        type: 'user' as const,
      })),
  ]

  const filteredMentions = mentionOptions.filter((m) =>
    m.label.toLowerCase().includes(mentionQuery.toLowerCase())
  )

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
    if (e.key === '@') {
      setShowMentions(true)
      setMentionQuery('')
    }
    if (e.key === 'Escape' && showMentions) {
      setShowMentions(false)
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value
    setBody(val)

    if (showMentions) {
      const lastAt = val.lastIndexOf('@')
      if (lastAt >= 0) {
        setMentionQuery(val.slice(lastAt + 1))
      } else {
        setShowMentions(false)
      }
    }

    // Auto-resize
    const el = e.target
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }

  const insertMention = useCallback((option: MentionOption) => {
    const lastAt = body.lastIndexOf('@')
    const before = body.slice(0, lastAt)
    const after = body.slice(lastAt + 1 + mentionQuery.length)
    const mention = `@${option.label}`
    setBody(before + mention + ' ' + after)
    setShowMentions(false)

    if (option.type === 'agent') {
      setMentionsAgent(true)
    } else {
      setMentionedIds((prev) => new Set([...prev, option.id]))
    }

    textareaRef.current?.focus()
  }, [body, mentionQuery])

  const handleSubmit = async () => {
    const trimmed = body.trim()
    if (!trimmed || isSubmitting) return

    // Detect @agent mention in text (case-insensitive) as fallback
    const hasAgentMention = mentionsAgent || /\b@agent\b/i.test(trimmed)

    setIsSubmitting(true)
    try {
      await onSubmit({
        body: trimmed,
        mentioned_user_ids: Array.from(mentionedIds),
        mentions_agent: hasAgentMention,
      })
      setBody('')
      setMentionedIds(new Set())
      setMentionsAgent(false)
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto'
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const hasContent = body.trim().length > 0

  return (
    <div className="px-5 pb-4 pt-2">
      {/* Mention autocomplete dropdown */}
      {showMentions && filteredMentions.length > 0 && (
        <div className="mb-2 bg-popover border border-border rounded-lg shadow-lg overflow-hidden">
          {filteredMentions.map((option) => (
            <button
              key={option.id}
              onClick={() => insertMention(option)}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm hover:bg-muted/60 transition-colors text-left"
            >
              {option.type === 'agent' ? (
                <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center">
                  <Bot size={11} className="text-primary" />
                </div>
              ) : (
                <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center">
                  <AtSign size={11} className="text-muted-foreground" />
                </div>
              )}
              <span className={cn(
                'text-[13px]',
                option.type === 'agent' ? 'text-primary font-medium' : 'text-foreground',
              )}>
                {option.label}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Input container */}
      <div className={cn(
        'flex items-end gap-1 rounded-xl border bg-background transition-all',
        hasContent
          ? 'border-primary/30 ring-1 ring-primary/10'
          : 'border-border/60 hover:border-border',
      )}>
        <textarea
          ref={textareaRef}
          value={body}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={1}
          className="flex-1 resize-none bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground/40 focus:outline-none min-h-[38px] max-h-[160px] py-2.5 pl-3.5 pr-1 leading-snug"
        />
        <button
          onClick={handleSubmit}
          disabled={!hasContent || isSubmitting}
          className={cn(
            'shrink-0 p-2 mr-1 mb-0.5 rounded-lg transition-all',
            hasContent
              ? 'text-primary hover:bg-primary/10'
              : 'text-muted-foreground/25',
            isSubmitting && 'opacity-50',
          )}
        >
          {isSubmitting ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Send size={16} />
          )}
        </button>
      </div>
    </div>
  )
}
