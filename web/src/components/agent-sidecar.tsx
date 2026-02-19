import { useState, useRef, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import {
  Logo,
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
  CopyIcon,
  TextIcon,
  SaveIcon,
  ExpandIcon,
  BoardIcon,
  TrashIcon,
  PlugIcon,
} from '@/components/icons'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { usePlanStore } from '@/stores/plan-store'
import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { ATTACHMENT_ICONS } from '@/constants'
import type { AttachmentIconType } from '@/constants'
import { AttachmentProgress } from '@/components/plan'
import type { Thread, Message as APIMessage, TaskChange, Attachment } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

export interface AgentContext {
  planId: string
  planName: string
  taskId: string | null
  taskTitle: string | null
}

interface ChatActionResult {
  action: string
  title?: string
  old?: string
  new?: string
  checked?: boolean
  [key: string]: unknown
}

interface SidecarMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at?: string
  attachment_ids?: string[]
  actions?: ChatActionResult[]
  tokens_used?: { input: number; output: number; total?: number }
  taskChanges?: {
    added: TaskChange[]
    modified: TaskChange[]
    removed: TaskChange[]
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
  onHighlightTask?: (taskId: string | null) => void
  onTaskClick?: (taskId: string) => void
  onTaskUpdated?: () => void
  onAttachmentCreated?: () => void
  attachments?: Attachment[]
  onAttachmentClick?: (id: string) => void
  // Batch attachment progress
  showBatchProgress?: boolean
  onBatchClose?: () => void
  onBatchComplete?: () => void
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
// MESSAGE ACTIONS
// =============================================================================

interface MessageActionsProps {
  content: string
  taskId: string
  onExpand?: () => void
  onTaskUpdated?: () => void
  onAttachmentCreated?: () => void
}

function MessageActions({ content, taskId, onExpand, onTaskUpdated, onAttachmentCreated }: MessageActionsProps) {
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content)
      toast.success('Copied!')
    } catch {
      toast.error('Failed to copy')
    }
  }

  const handleUseAsDescription = async () => {
    try {
      await api.updateTask(taskId, { description: content })
      onTaskUpdated?.()
      toast.success('Description updated')
    } catch {
      toast.error('Failed to update description')
    }
  }

  const handleSaveAsAttachment = async () => {
    const title = stripMarkdown(content.split('\n')[0]).slice(0, 80) || 'Untitled'
    try {
      await api.createAttachment(taskId, {
        title,
        attachment_type: 'document',
        content: { body: content },
        type_label: 'Document',
        type_color: '#3B82F6',
        icon: 'file-text',
      })
      onAttachmentCreated?.()
      toast.success('Saved as attachment')
    } catch {
      toast.error('Failed to save attachment')
    }
  }

  return (
    <div className="flex items-center gap-0.5">
      <button
        onClick={onExpand}
        className="p-1 rounded hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
        title="Expand"
      >
        <ExpandIcon size={13} />
      </button>
      <button
        onClick={handleCopy}
        className="p-1 rounded hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
        title="Copy"
      >
        <CopyIcon size={13} />
      </button>
      <button
        onClick={handleUseAsDescription}
        className="p-1 rounded hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
        title="Use as description"
      >
        <TextIcon size={13} />
      </button>
      <button
        onClick={handleSaveAsAttachment}
        className="p-1 rounded hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
        title="Save as attachment"
      >
        <SaveIcon size={13} />
      </button>
    </div>
  )
}

// =============================================================================
// TASK CHANGE CHIP
// =============================================================================

interface TaskChangeChipProps {
  task: TaskChange
  type: 'added' | 'modified' | 'removed'
  onHover: (taskId: string | null) => void
  onClick: (taskId: string) => void
}

function TaskChangeChip({ task, type, onHover, onClick }: TaskChangeChipProps) {
  const styles = {
    added: 'border-l-emerald-500/50 text-emerald-300/80 hover:text-emerald-300',
    modified: 'border-l-amber-500/50 text-amber-300/80 hover:text-amber-300',
    removed: 'border-l-red-500/50 text-red-400/60 line-through',
  }

  return (
    <button
      className={cn(
        'block w-full px-2.5 py-1 rounded-r-md text-[11px]',
        'border-l-2 hover:bg-muted/30',
        'transition-colors duration-150 cursor-pointer text-left truncate',
        styles[type]
      )}
      onMouseEnter={() => type !== 'removed' && onHover(task.id)}
      onMouseLeave={() => onHover(null)}
      onClick={() => type !== 'removed' && onClick(task.id)}
    >
      {task.title}
    </button>
  )
}

// =============================================================================
// ACTION CHIPS
// =============================================================================

const ACTION_LABELS: Record<string, (a: ChatActionResult) => string> = {
  update_status: (a) => `Status → ${a.new || '?'}`,
  update_priority: (a) => `Priority → ${a.new || '?'}`,
  toggle_checklist_item: (a) => `${a.checked ? '☑' : '☐'} ${a.title || 'Checklist'}`,
  add_checklist_item: (a) => `+ ${a.title || 'Checklist item'}`,
  update_description: () => 'Description updated',
  generate_attachment: (a) => `Generated: ${a.title || 'Attachment'}`,
  update_due_date: (a) => `Due → ${a.new || '?'}`,
}

function ActionChips({ actions }: { actions: ChatActionResult[] }) {
  if (actions.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1 mt-1.5">
      {actions.map((a, i) => {
        // Integration actions
        if (a.action?.startsWith('integration.')) {
          const parts = a.action.split('.')
          const provider = parts[1] || ''
          const actionKey = parts[2] || ''
          const label = `${provider}: ${actionKey}`
          return (
            <span
              key={i}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] font-medium"
            >
              <PlugIcon size={9} />
              {label}
            </span>
          )
        }
        const labelFn = ACTION_LABELS[a.action]
        const label = labelFn ? labelFn(a) : a.action
        return (
          <span
            key={i}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium"
          >
            <CheckIcon size={9} />
            {label}
          </span>
        )
      })}
    </div>
  )
}

// =============================================================================
// MESSAGE BUBBLE
// =============================================================================

interface MessageBubbleProps {
  message: SidecarMessage
  isTaskContext: boolean
  taskId?: string | null
  attachments?: Attachment[]
  onHighlightTask?: (taskId: string | null) => void
  onTaskClick?: (taskId: string) => void
  onAttachmentClick?: (id: string) => void
  onTaskUpdated?: () => void
  onAttachmentCreated?: () => void
}

function MessageBubble({
  message,
  isTaskContext,
  taskId,
  attachments,
  onHighlightTask,
  onTaskClick,
  onAttachmentClick,
  onTaskUpdated,
  onAttachmentCreated,
}: MessageBubbleProps) {
  const isUser = message.role === 'user'
  const [expanded, setExpanded] = useState(false)
  const hasChanges = message.taskChanges && (
    message.taskChanges.added.length > 0 ||
    message.taskChanges.modified.length > 0 ||
    message.taskChanges.removed.length > 0
  )

  return (
    <>
      <div className={cn('flex gap-2.5 group', isUser ? 'flex-row-reverse' : 'flex-row')}>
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
            {!isUser ? (
              <MarkdownMessage content={message.content} />
            ) : (
              <p className="whitespace-pre-wrap">{message.content}</p>
            )}
          </div>

          {/* Task change chips */}
          {hasChanges && message.taskChanges && (
            <div className="mt-2 space-y-0.5 min-w-0">
              {message.taskChanges.added.map(task => (
                <TaskChangeChip key={task.id} task={task} type="added" onHover={onHighlightTask || (() => {})} onClick={onTaskClick || (() => {})} />
              ))}
              {message.taskChanges.modified.map(task => (
                <TaskChangeChip key={task.id} task={task} type="modified" onHover={onHighlightTask || (() => {})} onClick={onTaskClick || (() => {})} />
              ))}
              {message.taskChanges.removed.map(task => (
                <TaskChangeChip key={task.id} task={task} type="removed" onHover={onHighlightTask || (() => {})} onClick={onTaskClick || (() => {})} />
              ))}
            </div>
          )}

          {/* Action chips (from task-level chat actions) */}
          {message.actions && message.actions.length > 0 && (
            <ActionChips actions={message.actions} />
          )}

          {/* Attachment chips */}
          {message.attachment_ids && message.attachment_ids.length > 0 && attachments && (
            <div className={cn('flex gap-1.5 mt-2 flex-wrap', isUser && 'justify-end')}>
              {message.attachment_ids.map((aid) => {
                const attachment = attachments.find((x) => x.id === aid)
                if (!attachment) return null
                const iconKey = capitalize(attachment.attachment_type) as AttachmentIconType
                const Icon = ATTACHMENT_ICONS[iconKey] || ATTACHMENT_ICONS.Document
                return (
                  <button
                    key={aid}
                    onClick={() => onAttachmentClick?.(aid)}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-card border border-border hover:border-border-hover text-xs transition-colors"
                  >
                    <Icon size={11} style={{ color: attachment.type_color || '#6B7280' }} />
                    <span className="font-medium">{attachment.title}</span>
                    <ExternalIcon size={9} className="text-muted-foreground" />
                  </button>
                )
              })}
            </div>
          )}

          {/* Timestamp + token count + actions */}
          <div className={cn('flex items-center gap-1.5 mt-1', isUser && 'justify-end')}>
            {message.created_at && (
              <span className="text-[10px] text-muted-foreground/60">{formatTime(message.created_at)}</span>
            )}
            {!isUser && message.tokens_used && (message.tokens_used.total || message.tokens_used.input + message.tokens_used.output) > 0 && (
              <span className="text-[10px] text-muted-foreground/40" title={`In: ${message.tokens_used.input} / Out: ${message.tokens_used.output}`}>
                {message.tokens_used.total || (message.tokens_used.input + message.tokens_used.output)} tokens
              </span>
            )}
            {!isUser && isTaskContext && taskId && (
              <MessageActions
                content={message.content}
                taskId={taskId}
                onExpand={() => setExpanded(true)}
                onTaskUpdated={onTaskUpdated}
                onAttachmentCreated={onAttachmentCreated}
              />
            )}
          </div>
        </div>
      </div>

      {/* Expanded message modal */}
      {expanded && (
        <Dialog open={expanded} onOpenChange={setExpanded}>
          <DialogContent className="sm:max-w-4xl h-[85vh] flex flex-col gap-0 p-0">
            <div className="px-5 pt-5 pb-3 pr-10">
              <DialogTitle className="text-base font-semibold">Message</DialogTitle>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4 border-t border-border">
              <div className="text-sm leading-relaxed prose prose-sm dark:prose-invert max-w-none">
                <MarkdownMessage content={message.content} />
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

// =============================================================================
// TYPING INDICATOR
// =============================================================================

function TypingIndicator() {
  return (
    <div className="flex gap-2.5">
      <div className="w-6 h-6 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
        <Logo size={14} className="text-primary" />
      </div>
      <div className="bg-card border border-border rounded-xl rounded-bl-sm px-3.5 py-2.5">
        <div className="flex gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: '0ms' }} />
          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: '150ms' }} />
          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: '300ms' }} />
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
    <div className="border-t border-border">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          <ListIcon size={14} className="text-muted-foreground" />
          <span className="text-xs text-muted-foreground">
            {completedCount}/{totalCount} tasks
          </span>
        </div>
        {isExpanded ? (
          <ChevronDownIcon size={14} className="text-muted-foreground" />
        ) : (
          <ChevronUpIcon size={14} className="text-muted-foreground" />
        )}
      </button>

      <div className={cn(
        'overflow-hidden transition-all duration-200',
        isExpanded ? 'max-h-60' : 'max-h-0'
      )}>
        <div className="border-t border-border/50 px-4 py-2 space-y-0.5">
          {tasks.map((task, index) => (
            <div
              key={task.id}
              onClick={() => onToggleTask?.(task.id)}
              className="flex items-center gap-2.5 py-1.5 px-1 rounded hover:bg-muted/30 transition-colors cursor-pointer"
            >
              <div className={cn(
                'w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center flex-shrink-0 transition-colors',
                task.completed
                  ? 'bg-primary/10 border-primary/50 text-primary'
                  : 'border-border hover:border-muted-foreground'
              )}>
                {task.completed && <CheckIcon size={8} />}
              </div>
              <span className={cn(
                'text-xs transition-colors',
                task.completed ? 'text-muted-foreground line-through' : 'text-foreground'
              )}>
                {index + 1}. {task.title}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// THREAD SELECTOR
// =============================================================================

interface ThreadSelectorProps {
  threads: Thread[]
  activeThread: Thread | null
  messages: SidecarMessage[]
  onSwitch: (thread: Thread) => void
  onNew: () => void
  onDelete: (threadId: string) => void
  onRename: (threadId: string, title: string) => void
}

function ThreadSelector({ threads, activeThread, messages, onSwitch, onNew, onDelete, onRename }: ThreadSelectorProps) {
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const titleInputRef = useRef<HTMLInputElement>(null)

  const startEditing = () => {
    if (!activeThread) return
    setEditTitle(activeThread.title || '')
    setIsEditingTitle(true)
    setTimeout(() => titleInputRef.current?.focus(), 0)
  }

  const saveTitle = () => {
    setIsEditingTitle(false)
    const trimmed = editTitle.trim()
    if (!trimmed || !activeThread || trimmed === (activeThread.title || '')) return
    onRename(activeThread.id, trimmed)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-muted/50 transition-colors text-muted-foreground hover:text-foreground min-w-0 max-w-[180px]">
          <MessageIcon size={13} className="flex-shrink-0" />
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
              className="text-xs bg-transparent border-b border-primary outline-hidden min-w-0 flex-1 text-foreground"
            />
          ) : (
            <span
              className="text-xs truncate min-w-0"
              onDoubleClick={(e) => { e.stopPropagation(); startEditing() }}
              title={activeThread?.title || 'New chat'}
            >
              {activeThread?.title || 'New chat'}
            </span>
          )}
          <ChevronDownIcon size={11} className="flex-shrink-0 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {threads.map((t) => (
          <DropdownMenuItem
            key={t.id}
            onClick={() => onSwitch(t)}
            className={cn(
              'flex items-center justify-between',
              activeThread?.id === t.id && 'bg-accent'
            )}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <MessageIcon size={12} className="text-muted-foreground flex-shrink-0" />
              <span className="truncate">{t.title || 'Chat'}</span>
              <span className="text-muted-foreground text-[10px] flex-shrink-0">
                {activeThread?.id === t.id ? messages.length : t.message_count}
              </span>
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(t.id) }}
              className="p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive text-muted-foreground transition-all flex-shrink-0 [div:hover>&]:opacity-100"
            >
              <TrashIcon size={11} />
            </button>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onNew}>
          <PlusIcon size={13} className="mr-2" />
          New thread
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// AGENT SIDECAR
// =============================================================================

export function AgentSidecar({
  onClose,
  agentContext,
  onContextChange,
  onHighlightTask,
  onTaskClick,
  onTaskUpdated,
  onAttachmentCreated,
  attachments,
  onAttachmentClick,
  showBatchProgress,
  onBatchClose,
  onBatchComplete,
}: AgentSidecarProps) {
  const planChatAI = usePlanStore((state) => state.planChatAI)
  const isTaskContext = !!agentContext.taskId

  // Messages
  const [messages, setMessages] = useState<SidecarMessage[]>([])
  const [input, setInput] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const [tasks, setTasks] = useState<AgentTask[]>([])

  // Threads
  const [threads, setThreads] = useState<Thread[]>([])
  const [activeThread, setActiveThread] = useState<Thread | null>(null)
  const [isLoadingThread, setIsLoadingThread] = useState(false)

  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const prevTaskIdRef = useRef<string | null>(null)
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

  // Load plan threads on initial mount
  useEffect(() => {
    if (!agentContext.taskId && !initialPlanLoadRef.current) {
      initialPlanLoadRef.current = true
      loadPlanThreads(agentContext.planId)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Handle context changes between plan and task mode
  useEffect(() => {
    const prevTaskId = prevTaskIdRef.current
    const currentTaskId = agentContext.taskId

    if (prevTaskId === currentTaskId) return

    if (currentTaskId && !prevTaskId) {
      setMessages([])
      loadTaskThreads(currentTaskId)
    } else if (!currentTaskId && prevTaskId) {
      setMessages([])
      loadPlanThreads(agentContext.planId)
    } else if (currentTaskId && prevTaskId && currentTaskId !== prevTaskId) {
      setMessages([])
      loadTaskThreads(currentTaskId)
    }

    prevTaskIdRef.current = currentTaskId
  }, [agentContext.taskId]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadTaskThreads = async (taskId: string) => {
    setIsLoadingThread(true)
    try {
      const threadsData = await api.getThreads(taskId)
      setThreads(threadsData)
      setActiveThread(threadsData.length > 0
        ? (threadsData.find(t => t.is_primary) || threadsData[0])
        : null)
    } catch {
      toast.error('Failed to load threads')
      setMessages([{ id: 'error', role: 'assistant', content: 'Failed to connect. Please try again.' }])
    } finally {
      setIsLoadingThread(false)
    }
  }

  const loadPlanThreads = async (planId: string) => {
    setIsLoadingThread(true)
    try {
      const threadsData = await api.getPlanThreads(planId)
      setThreads(threadsData)
      setActiveThread(threadsData.length > 0
        ? (threadsData.find(t => t.is_primary) || threadsData[0])
        : null)
    } catch {
      toast.error('Failed to load threads')
      setMessages([{ id: 'error', role: 'assistant', content: 'Failed to connect. Please try again.' }])
    } finally {
      setIsLoadingThread(false)
    }
  }

  // Load messages when active thread changes
  useEffect(() => {
    if (!activeThread) {
      if (!skipNextLoadRef.current) setMessages([])
      return
    }

    if (skipNextLoadRef.current) {
      skipNextLoadRef.current = false
      return
    }

    const loadMessages = async () => {
      setIsLoadingThread(true)
      try {
        const msgs = await api.getMessages(activeThread.id)
        setMessages(msgs.map((m: APIMessage) => {
          const meta = m.metadata || {}
          const taskChanges = meta.task_changes as { added?: TaskChange[]; modified?: TaskChange[]; removed?: TaskChange[] } | undefined
          return {
            id: m.id,
            role: m.role as 'user' | 'assistant',
            content: m.content,
            created_at: m.created_at,
            attachment_ids: m.attachment_ids,
            tokens_used: m.tokens_used || undefined,
            taskChanges: taskChanges ? {
              added: taskChanges.added || [],
              modified: taskChanges.modified || [],
              removed: taskChanges.removed || [],
            } : undefined,
          }
        }))
      } catch {
        toast.error('Failed to load messages')
      } finally {
        setIsLoadingThread(false)
      }
    }

    loadMessages()
  }, [activeThread?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const updateThreadTitle = (threadId: string, title: string) => {
    setActiveThread(prev => prev && prev.id === threadId ? { ...prev, title } : prev)
    setThreads(prev => prev.map(t => t.id === threadId ? { ...t, title } : t))
  }

  const sendMessage = useCallback(async (text?: string) => {
    const content = (text || input).trim()
    if (!content || isTyping) return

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
      let thread = activeThread
      if (!thread) {
        if (agentContext.taskId) {
          thread = await api.createThread(agentContext.taskId)
        } else {
          thread = await api.createPlanThread(agentContext.planId)
        }
        setThreads(prev => [thread!, ...prev])
        skipNextLoadRef.current = true
        setActiveThread(thread)
      }

      if (isTaskContext) {
        const response = await api.chatAI(thread.id, { message: content })
        const responseActions = (response as { actions?: ChatActionResult[] }).actions || []
        setMessages(prev => [...prev, {
          id: response.id,
          role: 'assistant',
          content: response.content,
          created_at: response.created_at || new Date().toISOString(),
          actions: responseActions.length > 0 ? responseActions : undefined,
        }])
        if (response.thread_title) {
          updateThreadTitle(thread.id, response.thread_title)
        }
        // Refresh task detail and attachments if actions were executed
        if (responseActions.length > 0) {
          onTaskUpdated?.()
          if (responseActions.some(a => a.action === 'generate_attachment')) {
            onAttachmentCreated?.()
          }
        }
      } else {
        const result = await planChatAI(agentContext.planId, thread.id, content)
        if (result) {
          const msg = result.message
          const changes = msg.extra_data?.task_changes
          setMessages(prev => [...prev, {
            id: msg.id,
            role: 'assistant',
            content: msg.content,
            created_at: msg.created_at || new Date().toISOString(),
            taskChanges: changes ? {
              added: changes.added || [],
              modified: changes.modified || [],
              removed: changes.removed || [],
            } : undefined,
          }])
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
  }, [input, isTyping, isTaskContext, activeThread, agentContext.planId, agentContext.taskId, planChatAI])

  const handleToggleTask = (taskId: string) => {
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, completed: !t.completed } : t))
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const handleRemoveTask = () => {
    onContextChange({ ...agentContext, taskId: null, taskTitle: null })
  }

  const handleRenameThread = async (threadId: string, title: string) => {
    try {
      await api.updateThread(threadId, { title })
      updateThreadTitle(threadId, title)
    } catch {
      toast.error('Failed to rename thread')
    }
  }

  const deleteThread = async (threadId: string) => {
    try {
      await api.deleteThread(threadId)
      const remaining = threads.filter(t => t.id !== threadId)
      setThreads(remaining)
      if (activeThread?.id === threadId) {
        setActiveThread(remaining.length > 0 ? remaining[0] : null)
        if (remaining.length === 0) setMessages([])
      }
    } catch {
      toast.error('Failed to delete thread')
    }
  }

  const createNewThread = () => {
    setActiveThread(null)
    setMessages([])
  }

  const placeholderText = isTaskContext
    ? 'Ask about this task...'
    : 'Tell me how to modify the plan...'

  return (
    <div className="h-full flex flex-col bg-background border-r border-border overflow-hidden">
      {/* Header — compact single row */}
      <header className="flex items-center gap-2 px-3 h-12 border-b border-border flex-shrink-0">
        <Logo size={16} className="text-primary flex-shrink-0" />
        <span className="text-xs font-medium text-foreground">Agent</span>
        <div className="w-px h-4 bg-border flex-shrink-0" />

        {/* Thread selector */}
        <ThreadSelector
          threads={threads}
          activeThread={activeThread}
          messages={messages}
          onSwitch={(t) => setActiveThread(t)}
          onNew={createNewThread}
          onDelete={deleteThread}
          onRename={handleRenameThread}
        />

        <div className="flex-1" />

        {/* New thread shortcut */}
        <button
          onClick={createNewThread}
          className="p-1 rounded-md hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
          title="New thread"
        >
          <PlusIcon size={14} />
        </button>

        <button
          onClick={onClose}
          className="p-1 rounded-md hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronLeftIcon size={14} />
        </button>
      </header>

      {/* Batch Attachment Progress Banner */}
      {showBatchProgress && agentContext.planId && (
        <AttachmentProgress
          planId={agentContext.planId}
          onClose={() => onBatchClose?.()}
          onComplete={() => onBatchComplete?.()}
        />
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto min-h-0">
        <div className="p-4 space-y-4">
          {isLoadingThread ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
            </div>
          ) : messages.length === 0 && !isTyping ? (
            /* Empty state — minimal and inviting */
            <div className="flex flex-col items-center justify-center pt-24 pb-12">
              <Logo size={28} className="text-primary mb-4" />
              <p className="text-sm text-muted-foreground mb-1">
                {isTaskContext ? 'Ask about this task' : 'Ask about this plan'}
              </p>
              <p className="text-xs text-muted-foreground/60">
                {isTaskContext
                  ? 'Get help with details, descriptions, or strategy'
                  : 'Modify tasks, add phases, or refine scope'}
              </p>
            </div>
          ) : (
            <>
              {messages.map(message => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  isTaskContext={isTaskContext}
                  taskId={agentContext.taskId}
                  attachments={attachments}
                  onHighlightTask={onHighlightTask}
                  onTaskClick={onTaskClick}
                  onAttachmentClick={onAttachmentClick}
                  onTaskUpdated={onTaskUpdated}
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

      {/* Input area */}
      <div className="px-3 pb-3 pt-2 flex-shrink-0 border-t border-border">
        {/* Context chips — above the input so it's clearly visible */}
        <div className="flex items-center gap-1.5 mb-2 flex-wrap">
          <span className="text-[10px] text-muted-foreground/60 uppercase tracking-wider mr-0.5">Context</span>
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-primary/8 text-primary text-[11px] font-medium">
            <BoardIcon size={11} />
            <span className="truncate max-w-[120px]">{agentContext.planName}</span>
          </span>
          {agentContext.taskId && agentContext.taskTitle && (
            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted text-foreground text-[11px] font-medium">
              <CheckIcon size={10} className="text-muted-foreground" />
              <span className="truncate max-w-[120px]">{agentContext.taskTitle}</span>
              <button
                onClick={handleRemoveTask}
                className="p-0.5 rounded hover:bg-muted-foreground/20 text-muted-foreground hover:text-foreground transition-colors"
              >
                <XIcon size={9} />
              </button>
            </span>
          )}
        </div>

        {/* Textarea */}
        <div className="flex items-end gap-2 bg-secondary rounded-xl border border-transparent focus-within:border-border-hover transition-colors">
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholderText}
            disabled={isTyping || isLoadingThread}
            rows={2}
            className={cn(
              'flex-1 py-2.5 pl-3.5 pr-1 bg-transparent text-sm text-foreground leading-relaxed',
              'placeholder:text-muted-foreground/60',
              'outline-hidden resize-none',
              'disabled:opacity-50',
              'min-h-[56px] max-h-[120px]'
            )}
            onInput={(e) => {
              const target = e.target as HTMLTextAreaElement
              target.style.height = 'auto'
              target.style.height = Math.min(target.scrollHeight, 120) + 'px'
            }}
          />
          <Button
            size="icon"
            variant={input.trim() ? 'default' : 'ghost'}
            disabled={!input.trim() || isTyping || isLoadingThread}
            onClick={() => sendMessage()}
            className="h-8 w-8 mr-1.5 mb-1.5 flex-shrink-0"
          >
            <SendIcon size={14} />
          </Button>
        </div>
      </div>
    </div>
  )
}
