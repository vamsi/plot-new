import { useState, useRef, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import {
  SparkIcon,
  SendIcon,
  ChevronLeftIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  ListIcon,
  CheckIcon,
  MessageIcon,
  PlusIcon,
  XIcon,
  ExternalIcon,
  MoreIcon,
  CopyIcon,
  TextIcon,
  DocumentIcon,
  BoardIcon,
  TrashIcon,
} from '@/components/icons'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/providers/workspace-provider'
import { api } from '@/lib/api'
import { usePlanStore } from '@/stores/plan-store'
import { MarkdownMessage } from '@/components/card-detail/MarkdownMessage'
import { ATTACHMENT_ICONS } from '@/constants'
import type { AttachmentIconType } from '@/constants'
import type { Thread, Message as APIMessage, CardChange, Attachment } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

export interface AgentContext {
  planId: string
  planName: string
  cardId: string | null
  cardTitle: string | null
}

interface SidecarMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at?: string
  attachment_ids?: string[]
  cardChanges?: {
    added: CardChange[]
    modified: CardChange[]
    removed: CardChange[]
  }
}

interface AgentTask {
  id: string
  title: string
  completed: boolean
}

interface AgentSidecarProps {
  onClose: () => void
  agentContext: AgentContext
  onContextChange: (context: AgentContext) => void
  onHighlightCard?: (cardId: string | null) => void
  onCardClick?: (cardId: string) => void
  onCardUpdated?: () => void
  onAttachmentCreated?: () => void
  attachments?: Attachment[]
  onAttachmentClick?: (id: string) => void
}

// =============================================================================
// HELPERS
// =============================================================================

function formatTime(dateStr: string): string {
  try {
    const date = new Date(dateStr)
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function stripMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .trim()
}

// =============================================================================
// MESSAGE ACTIONS (for card-context assistant messages)
// =============================================================================

interface MessageActionsProps {
  content: string
  cardId: string
  workspaceSlug: string
  onCardUpdated?: () => void
  onAttachmentCreated?: () => void
}

function MessageActions({ content, cardId, workspaceSlug, onCardUpdated, onAttachmentCreated }: MessageActionsProps) {
  const [feedback, setFeedback] = useState<string | null>(null)
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
    }
  }, [])

  const showFeedback = (text: string) => {
    setFeedback(text)
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
    feedbackTimer.current = setTimeout(() => setFeedback(null), 2000)
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content)
      showFeedback('Copied!')
    } catch {
      showFeedback('Failed')
    }
  }

  const handleUseAsDescription = async () => {
    try {
      await api.updateCard(workspaceSlug, cardId, { description: content })
      onCardUpdated?.()
      showFeedback('Saved')
    } catch (err) {
      console.error('Failed to update card description:', err)
      showFeedback('Failed')
    }
  }

  const handleSaveAsAttachment = async () => {
    const title = stripMarkdown(content.split('\n')[0]).slice(0, 80) || 'Untitled'

    try {
      await api.createAttachment(workspaceSlug, cardId, {
        title,
        attachment_type: 'document',
        content: { body: content },
        type_label: 'Document',
        type_color: '#3B82F6',
        icon: 'file-text',
      })
      onAttachmentCreated?.()
      showFeedback('Saved')
    } catch (err) {
      console.error('Failed to create attachment:', err)
      showFeedback('Failed')
    }
  }

  if (feedback) {
    return (
      <span className="text-xs text-primary font-medium animate-in fade-in duration-200">{feedback}</span>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-all">
          <MoreIcon size={14} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuItem onClick={handleCopy}>
          <CopyIcon size={14} className="mr-2" />
          Copy
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleUseAsDescription}>
          <TextIcon size={14} className="mr-2" />
          Use as Description
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleSaveAsAttachment}>
          <DocumentIcon size={14} className="mr-2" />
          Save as Attachment
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// CARD CHANGE CHIP
// =============================================================================

interface CardChangeChipProps {
  card: CardChange
  type: 'added' | 'modified' | 'removed'
  onHover: (cardId: string | null) => void
  onClick: (cardId: string) => void
}

function CardChangeChip({ card, type, onHover, onClick }: CardChangeChipProps) {
  const styles = {
    added: 'border-l-emerald-500/50 text-emerald-300/80 hover:text-emerald-300',
    modified: 'border-l-amber-500/50 text-amber-300/80 hover:text-amber-300',
    removed: 'border-l-red-500/50 text-red-400/60 line-through',
  }

  return (
    <button
      className={cn(
        'block w-full px-2.5 py-1 rounded-r-md text-[11px]',
        'border-l-[2px] hover:bg-muted/30',
        'transition-colors duration-150 cursor-pointer text-left',
        'truncate',
        styles[type]
      )}
      onMouseEnter={() => type !== 'removed' && onHover(card.id)}
      onMouseLeave={() => onHover(null)}
      onClick={() => type !== 'removed' && onClick(card.id)}
    >
      {card.title}
    </button>
  )
}

// =============================================================================
// MESSAGE BUBBLE
// =============================================================================

interface MessageBubbleProps {
  message: SidecarMessage
  isCardContext: boolean
  cardId?: string | null
  workspaceSlug: string
  attachments?: Attachment[]
  onHighlightCard?: (cardId: string | null) => void
  onCardClick?: (cardId: string) => void
  onAttachmentClick?: (id: string) => void
  onCardUpdated?: () => void
  onAttachmentCreated?: () => void
}

function MessageBubble({
  message,
  isCardContext,
  cardId,
  workspaceSlug,
  attachments,
  onHighlightCard,
  onCardClick,
  onAttachmentClick,
  onCardUpdated,
  onAttachmentCreated,
}: MessageBubbleProps) {
  const isUser = message.role === 'user'
  const hasChanges = message.cardChanges && (
    message.cardChanges.added.length > 0 ||
    message.cardChanges.modified.length > 0 ||
    message.cardChanges.removed.length > 0
  )

  return (
    <div className={cn('flex gap-2.5 group', isUser ? 'flex-row-reverse' : 'flex-row')}>
      {!isUser && (
        <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
          <SparkIcon size={14} className="text-primary" />
        </div>
      )}
      <div className={cn('min-w-0 max-w-[85%]', isUser && 'text-right')}>
        <div
          className={cn(
            'inline-block rounded-xl px-4 py-2.5 text-sm leading-relaxed max-w-full break-words',
            isUser ? 'bg-primary text-primary-foreground' : 'bg-card border border-border'
          )}
        >
          {!isUser && isCardContext ? (
            <MarkdownMessage content={message.content} />
          ) : (
            <p className="whitespace-pre-wrap">{message.content}</p>
          )}
        </div>

        {/* Card change chips (plan mode) */}
        {hasChanges && message.cardChanges && (
          <div className="mt-2 space-y-1 min-w-0">
            {message.cardChanges.added.map(card => (
              <CardChangeChip
                key={card.id}
                card={card}
                type="added"
                onHover={onHighlightCard || (() => {})}
                onClick={onCardClick || (() => {})}
              />
            ))}
            {message.cardChanges.modified.map(card => (
              <CardChangeChip
                key={card.id}
                card={card}
                type="modified"
                onHover={onHighlightCard || (() => {})}
                onClick={onCardClick || (() => {})}
              />
            ))}
            {message.cardChanges.removed.map(card => (
              <CardChangeChip
                key={card.id}
                card={card}
                type="removed"
                onHover={onHighlightCard || (() => {})}
                onClick={onCardClick || (() => {})}
              />
            ))}
          </div>
        )}

        {/* Attachment reference chips (card mode) */}
        {message.attachment_ids && message.attachment_ids.length > 0 && attachments && (
          <div className={cn('flex gap-2 mt-2 flex-wrap', isUser && 'justify-end')}>
            {message.attachment_ids.map((aid) => {
              const attachment = attachments.find((x) => x.id === aid)
              if (!attachment) return null
              const iconKey = capitalize(attachment.attachment_type) as AttachmentIconType
              const Icon = ATTACHMENT_ICONS[iconKey] || ATTACHMENT_ICONS.Document
              return (
                <button
                  key={aid}
                  onClick={() => onAttachmentClick?.(aid)}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-card border border-border hover:border-primary/50 text-xs transition-colors"
                >
                  <Icon size={12} style={{ color: attachment.type_color || '#6B7280' }} />
                  <span className="font-medium">{attachment.title}</span>
                  <ExternalIcon size={10} className="text-muted-foreground" />
                </button>
              )
            })}
          </div>
        )}

        {/* Timestamp and actions */}
        <div className="flex items-center gap-2 mt-1.5">
          {message.created_at && (
            <p className="text-xs text-muted-foreground">{formatTime(message.created_at)}</p>
          )}
          {!isUser && isCardContext && cardId && (
            <MessageActions
              content={message.content}
              cardId={cardId}
              workspaceSlug={workspaceSlug}
              onCardUpdated={onCardUpdated}
              onAttachmentCreated={onAttachmentCreated}
            />
          )}
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// TYPING INDICATOR
// =============================================================================

function TypingIndicator() {
  return (
    <div className="flex gap-3">
      <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
        <SparkIcon size={14} className="text-primary" />
      </div>
      <div className="bg-card border border-border rounded-xl px-4 py-2.5">
        <div className="flex gap-1.5">
          <span className="w-2 h-2 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: '0ms' }} />
          <span className="w-2 h-2 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: '150ms' }} />
          <span className="w-2 h-2 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: '300ms' }} />
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// TASK PANEL
// =============================================================================

interface TaskPanelProps {
  tasks: AgentTask[]
  onToggleTask?: (taskId: string) => void
}

function TaskPanel({ tasks, onToggleTask }: TaskPanelProps) {
  const [isExpanded, setIsExpanded] = useState(false)

  const completedCount = tasks.filter(t => t.completed).length
  const totalCount = tasks.length

  if (totalCount === 0) return null

  return (
    <div className="border-t border-border bg-card/50">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className={cn(
          'w-full flex items-center justify-between px-4 py-3',
          'hover:bg-card-hover transition-colors'
        )}
      >
        <div className="flex items-center gap-3">
          <ListIcon size={16} className="text-muted-foreground" />
          <span className="text-sm text-foreground">
            {completedCount} of {totalCount} tasks completed
          </span>
        </div>
        {isExpanded ? (
          <ChevronDownIcon size={16} className="text-muted-foreground" />
        ) : (
          <ChevronUpIcon size={16} className="text-muted-foreground" />
        )}
      </button>

      <div
        className={cn(
          'overflow-hidden transition-all duration-200 ease-out',
          isExpanded ? 'max-h-80' : 'max-h-0'
        )}
      >
        <div className="border-t border-border/50">
          <ScrollArea className="max-h-72">
            <div className="px-4 py-2 space-y-1">
              {tasks.map((task, index) => (
                <div
                  key={task.id}
                  onClick={() => onToggleTask?.(task.id)}
                  className={cn(
                    'flex items-center gap-3 py-2 px-1 rounded',
                    'hover:bg-card-hover transition-colors cursor-pointer'
                  )}
                >
                  <div
                    className={cn(
                      'w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors',
                      task.completed
                        ? 'bg-primary/10 border-primary/50 text-primary'
                        : 'border-border hover:border-muted-foreground'
                    )}
                  >
                    {task.completed && <CheckIcon size={10} />}
                  </div>
                  <span
                    className={cn(
                      'text-sm transition-colors',
                      task.completed
                        ? 'text-muted-foreground line-through'
                        : 'text-foreground'
                    )}
                  >
                    {index + 1}. {task.title}
                  </span>
                </div>
              ))}
            </div>
          </ScrollArea>
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// IN-CONTEXT SECTION
// =============================================================================

interface InContextProps {
  agentContext: AgentContext
  onRemoveCard: () => void
}

function InContext({ agentContext, onRemoveCard }: InContextProps) {
  return (
    <div className="px-4 py-2.5 border-t border-border flex-shrink-0">
      <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-1.5">In Context</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Plan chip - always shown, not removable */}
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-xs font-medium">
          <BoardIcon size={12} />
          <span className="truncate max-w-[140px]">{agentContext.planName}</span>
        </span>

        {/* Card chip - shown when card in context, removable */}
        {agentContext.cardId && agentContext.cardTitle && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-secondary text-foreground text-xs font-medium">
            <CheckIcon size={10} />
            <span className="truncate max-w-[140px]">{agentContext.cardTitle}</span>
            <button
              onClick={onRemoveCard}
              className="ml-0.5 p-0.5 rounded hover:bg-muted-foreground/20 transition-colors"
            >
              <XIcon size={10} />
            </button>
          </span>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// AGENT SIDECAR (Main Export)
// =============================================================================

export function AgentSidecar({
  onClose,
  agentContext,
  onContextChange,
  onHighlightCard,
  onCardClick,
  onCardUpdated,
  onAttachmentCreated,
  attachments,
  onAttachmentClick,
}: AgentSidecarProps) {
  const { workspaceSlug } = useWorkspace()
  const planChatAI = usePlanStore((state) => state.planChatAI)

  const isCardContext = !!agentContext.cardId

  // Messages state
  const [messages, setMessages] = useState<SidecarMessage[]>([])
  const [input, setInput] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const [tasks, setTasks] = useState<AgentTask[]>([])

  // Thread state (for both card and plan modes)
  const [threads, setThreads] = useState<Thread[]>([])
  const [activeThread, setActiveThread] = useState<Thread | null>(null)
  const [isLoadingThread, setIsLoadingThread] = useState(false)
  const [showThreadDropdown, setShowThreadDropdown] = useState(false)

  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const prevCardIdRef = useRef<string | null>(null)
  const initialPlanLoadRef = useRef(false)
  const skipNextLoadRef = useRef(false)

  // Focus input on mount
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 100)
    return () => clearTimeout(timer)
  }, [])

  // Scroll to bottom on new messages
  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isTyping])

  // Load plan threads on initial mount (plan mode)
  useEffect(() => {
    if (!agentContext.cardId && !initialPlanLoadRef.current && workspaceSlug) {
      initialPlanLoadRef.current = true
      loadPlanThreads(agentContext.planId)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Handle context changes between plan and card mode
  useEffect(() => {
    const prevCardId = prevCardIdRef.current
    const currentCardId = agentContext.cardId

    // No change
    if (prevCardId === currentCardId) return

    if (currentCardId && !prevCardId) {
      // Switching from plan → card: load card threads
      setMessages([])
      loadCardThreads(currentCardId)
    } else if (!currentCardId && prevCardId) {
      // Switching from card → plan: load plan threads
      setMessages([])
      loadPlanThreads(agentContext.planId)
    } else if (currentCardId && prevCardId && currentCardId !== prevCardId) {
      // Switching between cards: load new card thread
      setMessages([])
      loadCardThreads(currentCardId)
    }

    prevCardIdRef.current = currentCardId
  }, [agentContext.cardId]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadCardThreads = async (cardId: string) => {
    if (!workspaceSlug) return
    setIsLoadingThread(true)
    try {
      const threadsData = await api.getThreads(workspaceSlug, cardId)
      setThreads(threadsData)
      setActiveThread(threadsData.length > 0
        ? (threadsData.find(t => t.is_primary) || threadsData[0])
        : null)
    } catch (err) {
      console.error('Failed to load threads:', err)
      setMessages([{
        id: 'error',
        role: 'assistant',
        content: 'Failed to connect to AI. Please check your connection and try again.',
      }])
    } finally {
      setIsLoadingThread(false)
    }
  }

  const loadPlanThreads = async (planId: string) => {
    if (!workspaceSlug) return
    setIsLoadingThread(true)
    try {
      const threadsData = await api.getPlanThreads(workspaceSlug, planId)
      setThreads(threadsData)
      setActiveThread(threadsData.length > 0
        ? (threadsData.find(t => t.is_primary) || threadsData[0])
        : null)
    } catch (err) {
      console.error('Failed to load plan threads:', err)
      setMessages([{
        id: 'error',
        role: 'assistant',
        content: 'Failed to connect to AI. Please check your connection and try again.',
      }])
    } finally {
      setIsLoadingThread(false)
    }
  }

  // Load messages when active thread changes
  useEffect(() => {
    if (!activeThread || !workspaceSlug) {
      // Only clear if not mid-send (lazy creation sets activeThread during send)
      if (!skipNextLoadRef.current) {
        setMessages([])
      }
      return
    }

    // Skip loading if thread was just created by sendMessage (messages already in state)
    if (skipNextLoadRef.current) {
      skipNextLoadRef.current = false
      return
    }

    const loadMessages = async () => {
      setIsLoadingThread(true)
      try {
        const msgs = await api.getMessages(workspaceSlug, activeThread.id)
        setMessages(msgs.map((m: APIMessage) => {
          const meta = m.metadata || {}
          const cardChanges = meta.card_changes as { added?: CardChange[]; modified?: CardChange[]; removed?: CardChange[] } | undefined
          return {
            id: m.id,
            role: m.role as 'user' | 'assistant',
            content: m.content,
            created_at: m.created_at,
            attachment_ids: m.attachment_ids,
            cardChanges: cardChanges ? {
              added: cardChanges.added || [],
              modified: cardChanges.modified || [],
              removed: cardChanges.removed || [],
            } : undefined,
          }
        }))
      } catch (err) {
        console.error('Failed to load messages:', err)
      } finally {
        setIsLoadingThread(false)
      }
    }

    loadMessages()
  }, [activeThread?.id, workspaceSlug]) // eslint-disable-line react-hooks/exhaustive-deps

  const updateThreadTitle = (threadId: string, title: string) => {
    setActiveThread(prev => prev && prev.id === threadId ? { ...prev, title } : prev)
    setThreads(prev => prev.map(t => t.id === threadId ? { ...t, title } : t))
  }

  const sendMessage = useCallback(async (text?: string) => {
    const content = (text || input).trim()
    if (!content || isTyping || !workspaceSlug) return

    const userMessage: SidecarMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content,
      created_at: new Date().toISOString(),
    }
    setMessages(prev => [...prev, userMessage])
    setInput('')
    setIsTyping(true)

    try {
      // Lazy thread creation: create on first message if no active thread
      let thread = activeThread
      if (!thread) {
        if (agentContext.cardId) {
          thread = await api.createThread(workspaceSlug, agentContext.cardId)
        } else {
          thread = await api.createPlanThread(workspaceSlug, agentContext.planId)
        }
        setThreads(prev => [thread!, ...prev])
        // Skip the loadMessages effect — we already have the user message in state
        skipNextLoadRef.current = true
        setActiveThread(thread)
      }

      if (isCardContext) {
        // Card-level chat - use thread-based AI
        const response = await api.chatAI(workspaceSlug, thread.id, { message: content })
        setMessages(prev => [...prev, {
          id: response.id,
          role: 'assistant',
          content: response.content,
          created_at: response.created_at || new Date().toISOString(),
        }])
        // Update thread title if returned
        if (response.thread_title) {
          updateThreadTitle(thread.id, response.thread_title)
        }
      } else {
        // Plan-level chat - persisted via thread
        const result = await planChatAI(workspaceSlug, agentContext.planId, thread.id, content)

        if (result) {
          const msg = result.message
          const changes = msg.extra_data?.card_changes
          setMessages(prev => [...prev, {
            id: msg.id,
            role: 'assistant',
            content: msg.content,
            created_at: msg.created_at || new Date().toISOString(),
            cardChanges: changes ? {
              added: changes.added || [],
              modified: changes.modified || [],
              removed: changes.removed || [],
            } : undefined,
          }])
          // Update thread title if returned
          if (msg.thread_title) {
            updateThreadTitle(thread.id, msg.thread_title)
          }
        } else {
          setMessages(prev => [...prev, {
            id: `error-${Date.now()}`,
            role: 'assistant',
            content: 'Failed to update the plan. Please try again.',
            created_at: new Date().toISOString(),
          }])
        }
      }
    } catch (err) {
      console.error('Chat error:', err)
      setMessages(prev => [...prev, {
        id: `error-${Date.now()}`,
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please try again.',
        created_at: new Date().toISOString(),
      }])
    } finally {
      setIsTyping(false)
    }
  }, [input, isTyping, isCardContext, activeThread, workspaceSlug, agentContext.planId, agentContext.cardId, planChatAI])

  const handleToggleTask = (taskId: string) => {
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, completed: !t.completed } : t))
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const handleRemoveCard = () => {
    onContextChange({ ...agentContext, cardId: null, cardTitle: null })
  }

  const switchThread = (thread: Thread) => {
    setActiveThread(thread)
    setShowThreadDropdown(false)
  }

  const createNewThread = () => {
    setActiveThread(null)
    setMessages([])
    setShowThreadDropdown(false)
  }

  const deleteThread = async (threadId: string) => {
    if (!workspaceSlug) return
    try {
      await api.deleteThread(workspaceSlug, threadId)
      const remaining = threads.filter(t => t.id !== threadId)
      setThreads(remaining)
      if (activeThread?.id === threadId) {
        setActiveThread(remaining.length > 0 ? remaining[0] : null)
        if (remaining.length === 0) setMessages([])
      }
    } catch (err) {
      console.error('Failed to delete thread:', err)
    }
  }

  // Editable thread title state
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const titleInputRef = useRef<HTMLInputElement>(null)

  const startEditingTitle = () => {
    if (!activeThread) return
    setEditTitle(activeThread.title || '')
    setIsEditingTitle(true)
    setTimeout(() => titleInputRef.current?.focus(), 0)
  }

  const saveTitle = async () => {
    if (!activeThread || !workspaceSlug) return
    const trimmed = editTitle.trim()
    setIsEditingTitle(false)
    if (!trimmed || trimmed === (activeThread.title || '')) return
    try {
      await api.updateThread(workspaceSlug, activeThread.id, { title: trimmed })
      updateThreadTitle(activeThread.id, trimmed)
    } catch (err) {
      console.error('Failed to update thread title:', err)
    }
  }

  const placeholderText = isCardContext
    ? 'Ask about this task...'
    : 'Tell me how to modify the plan...'

  return (
    <div className="h-full flex flex-col bg-background border-r border-border overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-4 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
            <SparkIcon size={16} className="text-primary" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Agent</h2>
            <p className="text-xs text-muted-foreground">{agentContext.planName}</p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {/* Thread dropdown (both card and plan modes) */}
          <div className="relative">
            <button
              onClick={() => setShowThreadDropdown(!showThreadDropdown)}
              className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg hover:bg-muted/50 transition-colors text-muted-foreground hover:text-foreground max-w-[160px]"
            >
              <MessageIcon size={14} className="flex-shrink-0" />
              {isEditingTitle ? (
                <input
                  ref={titleInputRef}
                  value={editTitle}
                  onChange={e => setEditTitle(e.target.value)}
                  onBlur={saveTitle}
                  onKeyDown={e => {
                    if (e.key === 'Enter') saveTitle()
                    if (e.key === 'Escape') setIsEditingTitle(false)
                    e.stopPropagation()
                  }}
                  onClick={e => e.stopPropagation()}
                  className="text-xs font-medium bg-transparent border-b border-primary outline-none min-w-0 flex-1"
                />
              ) : (
                <span
                  className="text-xs font-medium truncate min-w-0"
                  onDoubleClick={(e) => { e.stopPropagation(); startEditingTitle() }}
                  title={activeThread?.title || 'New chat'}
                >
                  {activeThread?.title || 'New chat'}
                </span>
              )}
              <ChevronDownIcon size={12} className="flex-shrink-0" />
            </button>
            {showThreadDropdown && (
              <div className="absolute top-full right-0 mt-1 w-56 bg-card border border-border rounded-xl shadow-lg z-50 py-1">
                {threads.map((t) => (
                  <div
                    key={t.id}
                    className={cn(
                      'flex items-center justify-between px-3 py-2 text-sm hover:bg-muted/50 transition-colors',
                      activeThread?.id === t.id && 'bg-primary/5'
                    )}
                  >
                    <button
                      onClick={() => switchThread(t)}
                      className="flex-1 text-left truncate"
                    >
                      <span className="font-medium">{t.title || 'Chat'}</span>
                      <span className="text-muted-foreground ml-2">
                        ({activeThread?.id === t.id ? messages.length : t.message_count})
                      </span>
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); deleteThread(t.id) }}
                      className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-red-500/10 hover:text-red-400 text-muted-foreground transition-all flex-shrink-0 [div:hover>&]:opacity-100"
                    >
                      <TrashIcon size={12} />
                    </button>
                  </div>
                ))}
                <div className="border-t border-border mt-1 pt-1">
                  <button
                    onClick={createNewThread}
                    className="w-full text-left px-3 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 flex items-center gap-2 transition-colors"
                  >
                    <PlusIcon size={14} /> New thread
                  </button>
                </div>
              </div>
            )}
          </div>

          <Button variant="ghost" size="icon-sm" onClick={onClose}>
            <ChevronLeftIcon size={16} />
          </Button>
        </div>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto min-h-0">
        <div className="p-4 space-y-4">
          {isLoadingThread ? (
            <div className="flex items-center justify-center py-8">
              <div className="flex items-center gap-2 text-muted-foreground text-sm">
                <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
                Loading...
              </div>
            </div>
          ) : messages.length === 0 && !isTyping ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-4">
                <SparkIcon size={24} className="text-primary" />
              </div>
              <p className="text-sm text-muted-foreground">
                Ask anything about this {isCardContext ? 'task' : 'plan'}
              </p>
            </div>
          ) : (
            <>
              {messages.map(message => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  isCardContext={isCardContext}
                  cardId={agentContext.cardId}
                  workspaceSlug={workspaceSlug}
                  attachments={attachments}
                  onHighlightCard={onHighlightCard}
                  onCardClick={onCardClick}
                  onAttachmentClick={onAttachmentClick}
                  onCardUpdated={onCardUpdated}
                  onAttachmentCreated={onAttachmentCreated}
                />
              ))}
              {isTyping && <TypingIndicator />}
            </>
          )}
          <div ref={scrollRef} />
        </div>
      </div>

      {/* Task Panel */}
      <TaskPanel tasks={tasks} onToggleTask={handleToggleTask} />

      {/* In Context */}
      <InContext agentContext={agentContext} onRemoveCard={handleRemoveCard} />

      {/* Input */}
      <div className="p-4 border-t border-border flex-shrink-0">
        <div className="flex items-center gap-3">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholderText}
            disabled={isTyping || isLoadingThread}
            className={cn(
              'flex-1 h-10 px-4 rounded-lg',
              'bg-secondary text-foreground text-sm',
              'placeholder:text-muted-foreground',
              'border border-transparent',
              'focus:outline-none focus:border-border-hover',
              'disabled:opacity-50',
              'transition-colors'
            )}
          />
          <Button
            size="icon"
            variant={input.trim() ? 'default' : 'secondary'}
            disabled={!input.trim() || isTyping || isLoadingThread}
            onClick={() => sendMessage()}
            className="h-10 w-10"
          >
            <SendIcon size={16} />
          </Button>
        </div>
      </div>
    </div>
  )
}
