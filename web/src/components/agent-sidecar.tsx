import { useState, useRef, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  SparkIcon,
  SendIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  ListIcon,
  CheckIcon,
} from '@/components/icons'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/providers/workspace-provider'
import { api } from '@/lib/api'
import type { Thread, Message as APIMessage } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
}

interface AgentTask {
  id: string
  title: string
  completed: boolean
}

interface AgentSidecarProps {
  onClose: () => void
  planName?: string
  cardId?: string
}

// =============================================================================
// CONSTANTS
// =============================================================================

const QUICK_ACTIONS = [
  { label: 'Optimize timeline', prompt: 'Help me optimize the timeline for this task' },
  { label: 'Break it down', prompt: 'Help me break this task into smaller steps' },
  { label: 'Risk analysis', prompt: 'What are the potential risks or blockers for this task?' },
  { label: 'Best practices', prompt: 'What are the best practices I should follow?' },
] as const

// =============================================================================
// MESSAGE BUBBLE
// =============================================================================

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === 'user'

  return (
    <div className={cn('flex gap-3', isUser ? 'flex-row-reverse' : 'flex-row')}>
      {!isUser && (
        <div className="w-7 h-7 rounded-lg bg-secondary flex items-center justify-center flex-shrink-0">
          <SparkIcon size={14} className="text-muted-foreground" />
        </div>
      )}
      <div
        className={cn(
          'max-w-[85%] rounded-xl px-4 py-3',
          isUser ? 'bg-primary text-primary-foreground' : 'bg-secondary'
        )}
      >
        <p className="text-sm leading-relaxed whitespace-pre-line">{message.content}</p>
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
      <div className="w-7 h-7 rounded-lg bg-secondary flex items-center justify-center flex-shrink-0">
        <SparkIcon size={14} className="text-muted-foreground" />
      </div>
      <div className="bg-secondary rounded-xl px-4 py-3">
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce [animation-delay:-0.3s]" />
          <span className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce [animation-delay:-0.15s]" />
          <span className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce" />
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
      {/* Header - Always visible */}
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

      {/* Task List - Expandable */}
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
                  {/* Checkbox */}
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

                  {/* Task text */}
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
// AGENT SIDECAR (Main Export)
// =============================================================================

export function AgentSidecar({ onClose, planName = 'Your Plan', cardId }: AgentSidecarProps) {
  const { workspaceSlug } = useWorkspace()
  const [messages, setMessages] = useState<Message[]>([
    { id: '1', role: 'assistant', content: 'How can I help with your plan?' },
  ])
  const [input, setInput] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const [tasks, setTasks] = useState<AgentTask[]>([])
  const [thread, setThread] = useState<Thread | null>(null)
  const [isLoadingThread, setIsLoadingThread] = useState(false)

  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Focus input on mount
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 100)
    return () => clearTimeout(timer)
  }, [])

  // Scroll to bottom on new messages
  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Load or create thread when cardId changes
  useEffect(() => {
    if (!cardId || !workspaceSlug) {
      setThread(null)
      return
    }

    const loadThread = async () => {
      setIsLoadingThread(true)
      try {
        // Get existing threads for this card
        const threads = await api.getThreads(workspaceSlug, cardId)

        if (threads.length > 0) {
          // Use the primary thread or first available
          const primaryThread = threads.find(t => t.is_primary) || threads[0]
          setThread(primaryThread)

          // Load existing messages
          const existingMessages = await api.getMessages(workspaceSlug, primaryThread.id)
          if (existingMessages.length > 0) {
            setMessages(existingMessages.map((m: APIMessage) => ({
              id: m.id,
              role: m.role as 'user' | 'assistant',
              content: m.content,
            })))
          }
        } else {
          // Create a new thread
          const newThread = await api.createThread(workspaceSlug, cardId)
          setThread(newThread)
          setMessages([
            { id: '1', role: 'assistant', content: 'How can I help with this task?' },
          ])
        }
      } catch (err) {
        console.error('Failed to load thread:', err)
      } finally {
        setIsLoadingThread(false)
      }
    }

    loadThread()
  }, [cardId, workspaceSlug])

  const sendMessage = useCallback(async (text?: string) => {
    const content = (text || input).trim()
    if (!content || isTyping) return

    // Add user message immediately
    const userMessage: Message = { id: `user-${Date.now()}`, role: 'user', content }
    setMessages(prev => [...prev, userMessage])
    setInput('')
    setIsTyping(true)

    try {
      if (thread && workspaceSlug) {
        // Real API call when thread exists
        const response = await api.chatAI(workspaceSlug, thread.id, { message: content })
        const aiMessage: Message = {
          id: response.id,
          role: 'assistant',
          content: response.content,
        }
        setMessages(prev => [...prev, aiMessage])
      } else {
        // Fallback for when no card is selected - provide helpful guidance
        await new Promise(resolve => setTimeout(resolve, 800))
        const aiMessage: Message = {
          id: `ai-${Date.now()}`,
          role: 'assistant',
          content: 'To get AI assistance for specific tasks, please select a card from the plan. I can then help you with that specific task, including breaking it down, identifying risks, and suggesting best practices.',
        }
        setMessages(prev => [...prev, aiMessage])
      }
    } catch (err) {
      console.error('Chat error:', err)
      const errorMessage: Message = {
        id: `error-${Date.now()}`,
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please try again.',
      }
      setMessages(prev => [...prev, errorMessage])
    } finally {
      setIsTyping(false)
    }
  }, [input, isTyping, thread, workspaceSlug])

  const handleToggleTask = (taskId: string) => {
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, completed: !t.completed } : t))
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  return (
    <div className="h-full flex flex-col bg-background border-l border-border">
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-4 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center">
            <SparkIcon size={16} className="text-muted-foreground" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Agent</h2>
            <p className="text-xs text-muted-foreground">{planName}</p>
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose}>
          <ChevronRightIcon size={16} />
        </Button>
      </header>

      {/* Quick Actions */}
      <div className="px-4 py-3 border-b border-border flex-shrink-0">
        <div className="flex flex-wrap gap-2">
          {QUICK_ACTIONS.map(action => (
            <button
              key={action.label}
              onClick={() => sendMessage(action.prompt)}
              disabled={isTyping || isLoadingThread}
              className={cn(
                'text-xs px-3 py-1.5 rounded-lg',
                'bg-secondary text-muted-foreground',
                'hover:bg-accent hover:text-foreground',
                'transition-colors',
                'disabled:opacity-50 disabled:cursor-not-allowed'
              )}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1">
        <div className="p-4 space-y-4">
          {isLoadingThread ? (
            <div className="flex items-center justify-center py-8">
              <div className="text-sm text-muted-foreground">Loading conversation...</div>
            </div>
          ) : (
            <>
              {messages.map(message => (
                <MessageBubble key={message.id} message={message} />
              ))}
              {isTyping && <TypingIndicator />}
            </>
          )}
          <div ref={scrollRef} />
        </div>
      </ScrollArea>

      {/* Task Panel */}
      <TaskPanel tasks={tasks} onToggleTask={handleToggleTask} />

      {/* Input */}
      <div className="p-4 border-t border-border flex-shrink-0">
        <div className="flex items-center gap-3">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={cardId ? "Ask anything about this task..." : "Select a card to chat..."}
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
