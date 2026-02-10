// =============================================================================
// AGENT PANEL COMPONENT
// Resizable chat panel for interacting with the AI agent
// =============================================================================

import { useState, useEffect, useRef, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  SparkIcon,
  SendIcon,
  MessageIcon,
  PlusIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ExternalIcon,
  MoreIcon,
  CopyIcon,
  TextIcon,
  DocumentIcon,
} from '@/components/icons'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { AGENT_PANEL, ATTACHMENT_ICONS } from '@/constants'
import { useWorkspace } from '@/providers/workspace-provider'
import { api } from '@/lib/api'
import { MarkdownMessage } from './MarkdownMessage'
import type { Thread, Message, Attachment } from '@/types'
import type { AttachmentIconType } from '@/constants'

// =============================================================================
// PROPS
// =============================================================================

interface AgentPanelProps {
  cardId: string
  attachments: Attachment[]
  onAttachmentClick: (attachmentId: string) => void
  isOpen?: boolean
  onToggle?: (isOpen: boolean) => void
  onCardUpdated?: () => void
  onAttachmentCreated?: () => void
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

// =============================================================================
// MESSAGE ACTIONS
// =============================================================================

function stripMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .trim()
}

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
// COMPONENT
// =============================================================================

export function AgentPanel({ cardId, attachments, onAttachmentClick, isOpen: controlledIsOpen, onToggle, onCardUpdated, onAttachmentCreated }: AgentPanelProps) {
  const { workspaceSlug } = useWorkspace()

  // State - support both controlled and uncontrolled modes
  const [internalIsOpen, setInternalIsOpen] = useState(true)
  const isOpen = controlledIsOpen !== undefined ? controlledIsOpen : internalIsOpen
  const setIsOpen = (value: boolean) => {
    if (onToggle) {
      onToggle(value)
    } else {
      setInternalIsOpen(value)
    }
  }
  const [height, setHeight] = useState<number>(AGENT_PANEL.DEFAULT_HEIGHT)
  const [isDragging, setIsDragging] = useState(false)
  const [input, setInput] = useState('')
  const [showThreadDropdown, setShowThreadDropdown] = useState(false)

  // Thread / message state
  const [threads, setThreads] = useState<Thread[]>([])
  const [activeThread, setActiveThread] = useState<Thread | null>(null)
  const [currentMessages, setCurrentMessages] = useState<Message[]>([])
  const [isLoadingThreads, setIsLoadingThreads] = useState(false)
  const [isLoadingMessages, setIsLoadingMessages] = useState(false)
  const [isTyping, setIsTyping] = useState(false)

  // Refs
  const chatEndRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // Scroll to bottom when messages change
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [currentMessages, isTyping])

  // Load threads on mount / cardId change
  useEffect(() => {
    if (!cardId || !workspaceSlug) return

    const loadThreads = async () => {
      setIsLoadingThreads(true)
      try {
        const threadsData = await api.getThreads(workspaceSlug, cardId)

        if (threadsData.length > 0) {
          setThreads(threadsData)
          const primary = threadsData.find(t => t.is_primary) || threadsData[0]
          setActiveThread(primary)
        } else {
          // Create a new thread
          const newThread = await api.createThread(workspaceSlug, cardId)
          setThreads([newThread])
          setActiveThread(newThread)
        }
      } catch (err) {
        console.error('Failed to load threads:', err)
      } finally {
        setIsLoadingThreads(false)
      }
    }

    loadThreads()
  }, [cardId, workspaceSlug])

  // Load messages when active thread changes
  useEffect(() => {
    if (!activeThread || !workspaceSlug) {
      setCurrentMessages([])
      return
    }

    const loadMessages = async () => {
      setIsLoadingMessages(true)
      try {
        const msgs = await api.getMessages(workspaceSlug, activeThread.id)
        setCurrentMessages(msgs)
      } catch (err) {
        console.error('Failed to load messages:', err)
      } finally {
        setIsLoadingMessages(false)
      }
    }

    loadMessages()
  }, [activeThread?.id, workspaceSlug])

  // Handle drag resize
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  useEffect(() => {
    if (!isDragging) return

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return
      const containerRect = containerRef.current.getBoundingClientRect()
      const newHeight = containerRect.bottom - e.clientY
      setHeight(Math.min(AGENT_PANEL.MAX_HEIGHT, Math.max(AGENT_PANEL.MIN_HEIGHT, newHeight)))
    }

    const handleMouseUp = () => setIsDragging(false)

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isDragging])

  // Handlers
  const sendMessage = useCallback(async () => {
    const content = input.trim()
    if (!content || isTyping || !activeThread || !workspaceSlug) return

    // Optimistically add user message
    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content,
      attachment_ids: [],
      metadata: {},
      thread_id: activeThread.id,
      created_at: new Date().toISOString(),
    }
    setCurrentMessages(prev => [...prev, userMessage])
    setInput('')
    setIsTyping(true)

    try {
      const response = await api.chatAI(workspaceSlug, activeThread.id, { message: content })
      const aiMessage: Message = {
        id: response.id,
        role: 'assistant',
        content: response.content,
        model: response.model,
        attachment_ids: [],
        metadata: {},
        thread_id: activeThread.id,
        created_at: response.created_at || new Date().toISOString(),
      }
      setCurrentMessages(prev => [...prev, aiMessage])
    } catch (err) {
      console.error('Failed to send message:', err)
      setCurrentMessages(prev => [...prev, {
        id: `error-${Date.now()}`,
        role: 'assistant',
        content: 'Failed to get a response. Please check your connection and try again.',
        attachment_ids: [],
        metadata: {},
        thread_id: activeThread.id,
        created_at: new Date().toISOString(),
      }])
    } finally {
      setIsTyping(false)
    }
  }, [input, isTyping, activeThread, workspaceSlug])

  const switchThread = (thread: Thread) => {
    setActiveThread(thread)
    setShowThreadDropdown(false)
  }

  const createNewThread = async () => {
    if (!workspaceSlug || !cardId) return
    try {
      const newThread = await api.createThread(workspaceSlug, cardId)
      setThreads(prev => [...prev, newThread])
      setActiveThread(newThread)
      setShowThreadDropdown(false)
    } catch (err) {
      console.error('Failed to create thread:', err)
    }
  }

  return (
    <div
      ref={containerRef}
      style={{ height: isOpen ? height : AGENT_PANEL.COLLAPSED_HEIGHT }}
      className={cn(
        'flex flex-col border-t border-border bg-card/50 transition-all duration-200',
        isDragging && 'select-none'
      )}
    >
      {/* Header with resize handle */}
      <div
        onMouseDown={isOpen ? handleMouseDown : undefined}
        className={cn(
          'h-11 px-4 flex items-center gap-3 border-b border-border flex-shrink-0',
          isOpen && 'cursor-ns-resize hover:bg-muted/30',
          isDragging && 'bg-primary/10'
        )}
      >
        <SparkIcon size={14} className="text-primary" />
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Agent</span>

        {isOpen && (
          <>
            <div className="w-px h-4 bg-border" />
            {/* Thread Dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowThreadDropdown(!showThreadDropdown)}
                className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-muted/50 transition-colors"
              >
                <MessageIcon size={14} className="text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">
                  {activeThread?.title || 'Chat'}
                </span>
                <Badge variant="secondary" className="text-xs">
                  {currentMessages.length}
                </Badge>
                <ChevronDownIcon size={14} className="text-muted-foreground" />
              </button>
              {showThreadDropdown && (
                <div className="absolute bottom-full left-0 mb-1 w-64 bg-card border border-border rounded-xl shadow-lg z-50 py-1">
                  {threads.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => switchThread(t)}
                      className={cn(
                        'w-full text-left px-3 py-2.5 text-sm hover:bg-muted/50 transition-colors',
                        activeThread?.id === t.id && 'bg-primary/5'
                      )}
                    >
                      <span className="font-medium">{t.title || 'Chat'}</span>
                      <span className="text-muted-foreground ml-2">({activeThread?.id === t.id ? currentMessages.length : t.message_count})</span>
                    </button>
                  ))}
                  <div className="border-t border-border mt-1 pt-1">
                    <button
                      onClick={createNewThread}
                      className="w-full text-left px-3 py-2.5 text-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 flex items-center gap-2 transition-colors"
                    >
                      <PlusIcon size={14} /> New thread
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* Toggle Button */}
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="ml-auto p-1.5 rounded-lg hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
        >
          {isOpen ? <ChevronDownIcon size={16} /> : <ChevronUpIcon size={16} />}
        </button>
      </div>

      {/* Content (only when open) */}
      {isOpen && (
        <>
          {/* Messages */}
          <ScrollArea className="flex-1">
            <div className="p-4 space-y-4">
              {isLoadingThreads || isLoadingMessages ? (
                <div className="flex items-center justify-center py-8">
                  <div className="flex items-center gap-2 text-muted-foreground text-sm">
                    <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
                    Loading...
                  </div>
                </div>
              ) : (
                <>
                  {currentMessages.map((msg) => (
                    <div key={msg.id} className={cn('flex gap-3 group', msg.role === 'user' && 'flex-row-reverse')}>
                      <div
                        className={cn(
                          'w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0',
                          msg.role === 'assistant' ? 'bg-primary/10' : 'bg-muted'
                        )}
                      >
                        {msg.role === 'assistant' ? (
                          <SparkIcon size={14} className="text-primary" />
                        ) : (
                          <span className="text-xs font-medium text-muted-foreground">U</span>
                        )}
                      </div>
                      <div className={cn('max-w-[75%]', msg.role === 'user' && 'text-right')}>
                        <div
                          className={cn(
                            'inline-block rounded-xl px-4 py-2.5 text-sm leading-relaxed',
                            msg.role === 'assistant' ? 'bg-card border border-border' : 'bg-primary text-primary-foreground'
                          )}
                        >
                          {msg.role === 'assistant' ? <MarkdownMessage content={msg.content} /> : msg.content}
                        </div>
                        {msg.attachment_ids && msg.attachment_ids.length > 0 && (
                          <div className={cn('flex gap-2 mt-2 flex-wrap', msg.role === 'user' && 'justify-end')}>
                            {msg.attachment_ids.map((aid) => {
                              const attachment = attachments.find((x) => x.id === aid)
                              if (!attachment) return null
                              const iconKey = capitalize(attachment.attachment_type) as AttachmentIconType
                              const Icon = ATTACHMENT_ICONS[iconKey] || ATTACHMENT_ICONS.Document
                              return (
                                <button
                                  key={aid}
                                  onClick={() => onAttachmentClick(aid)}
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
                        <div className="flex items-center gap-2 mt-1.5">
                          <p className="text-xs text-muted-foreground">
                            {formatTime(msg.created_at)}
                          </p>
                          {msg.role === 'assistant' && (
                            <MessageActions
                              content={msg.content}
                              cardId={cardId}
                              workspaceSlug={workspaceSlug}
                              onCardUpdated={onCardUpdated}
                              onAttachmentCreated={onAttachmentCreated}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* Typing indicator */}
                  {isTyping && (
                    <div className="flex gap-3">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 bg-primary/10">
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
                  )}
                </>
              )}
              <div ref={chatEndRef} />
            </div>
          </ScrollArea>

          {/* Input */}
          <div className="p-3 border-t border-border flex-shrink-0">
            <div className="flex items-center gap-3">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && sendMessage()}
                placeholder="Ask about this task..."
                disabled={isTyping || isLoadingThreads}
                className="flex-1 h-10 px-4 rounded-xl bg-secondary text-sm text-foreground placeholder:text-muted-foreground border-none outline-none disabled:opacity-50"
              />
              <Button
                size="icon"
                variant={input.trim() ? 'default' : 'secondary'}
                disabled={!input.trim() || isTyping || isLoadingThreads}
                onClick={sendMessage}
                className="h-10 w-10"
              >
                <SendIcon size={16} />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
