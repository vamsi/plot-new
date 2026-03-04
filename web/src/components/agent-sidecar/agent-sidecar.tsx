import { useState, useRef, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { api, InsufficientCreditsError } from '@/lib/api'
// useAIGenerationStore is available for non-streaming fallback if needed
import { useActivePlotStore } from '@/stores/active-plot-store'
import { useAuthStore } from '@/stores/auth-store'
import {
  Logo,
  SendIcon,
  ChevronLeftIcon,
  PlusIcon,
  XIcon,
  CheckIcon,
  BoardIcon,
} from '@/components/icons'
import { ArtifactProgress } from '@/components/plot'
import type { Thread, Message as APIMessage, TaskChange, Artifact } from '@/types'
import { MessageBubble } from './message-bubble'
import { TypingIndicator } from './typing-indicator'
import { ThreadSelector } from './thread-selector'
import type { AgentContext, ChatActionResult, SidecarMessage } from './types'

interface AgentSidecarProps {
  onClose: () => void
  agentContext: AgentContext
  onContextChange: (context: AgentContext) => void
  onHighlightTask?: (taskId: string | null) => void
  onTaskClick?: (taskId: string) => void
  onTaskUpdated?: () => void
  onArtifactCreated?: () => void
  artifacts?: Artifact[]
  onArtifactClick?: (id: string) => void
  // Batch artifact progress
  showBatchProgress?: boolean
  onBatchClose?: () => void
  onBatchComplete?: () => void
  // Group-scoped refinement
  groupScope?: { slug: string; label: string } | null
  prefillMessage?: string
  onGroupScopeClear?: () => void
}

export function AgentSidecar({
  onClose,
  agentContext,
  onContextChange,
  onHighlightTask,
  onTaskClick,
  onTaskUpdated,
  onArtifactCreated,
  artifacts,
  onArtifactClick,
  showBatchProgress,
  onBatchClose,
  onBatchComplete,
  groupScope,
  prefillMessage,
  onGroupScopeClear,
}: AgentSidecarProps) {
  const isTaskContext = !!agentContext.taskId
  const [proposalLoading, setProposalLoading] = useState(false)

  // Messages
  const [messages, setMessages] = useState<SidecarMessage[]>([])
  const [input, setInput] = useState(prefillMessage || '')
  const [isTyping, setIsTyping] = useState(false)
  // Threads
  const [threads, setThreads] = useState<Thread[]>([])
  const [activeThread, setActiveThread] = useState<Thread | null>(null)
  const [isLoadingThread, setIsLoadingThread] = useState(false)

  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const prevTaskIdRef = useRef<string | null>(null)
  const initialPlotLoadRef = useRef(false)
  const skipNextLoadRef = useRef(false)

  // Prefill input when group refinement is triggered
  useEffect(() => {
    if (prefillMessage) {
      setInput(prefillMessage)
      inputRef.current?.focus()
    }
  }, [prefillMessage])

  // Focus input on mount
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 100)
    return () => clearTimeout(timer)
  }, [])

  // Scroll to bottom on new messages
  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isTyping])

  // Load plot threads on initial mount
  useEffect(() => {
    if (!agentContext.taskId && !initialPlotLoadRef.current) {
      initialPlotLoadRef.current = true
      loadPlotThreads(agentContext.plotId)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Handle context changes between plot and task mode
  useEffect(() => {
    const prevTaskId = prevTaskIdRef.current
    const currentTaskId = agentContext.taskId

    if (prevTaskId === currentTaskId) return

    if (currentTaskId && !prevTaskId) {
      setMessages([])
      loadTaskThreads(currentTaskId)
    } else if (!currentTaskId && prevTaskId) {
      setMessages([])
      loadPlotThreads(agentContext.plotId)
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

  const loadPlotThreads = async (plotId: string) => {
    setIsLoadingThread(true)
    try {
      const threadsData = await api.getPlotThreads(plotId)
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
          const responseType = meta.response_type as 'read' | 'proposal' | 'clarification' | 'skill_result' | undefined
          const taskChanges = meta.task_changes as { added?: TaskChange[]; modified?: TaskChange[]; removed?: TaskChange[] } | undefined

          const sidecarMsg: SidecarMessage = {
            id: m.id,
            role: m.role as 'user' | 'assistant',
            content: m.content,
            created_at: m.created_at,
            artifact_ids: m.artifact_ids,
            tokens_used: m.tokens_used || undefined,
            responseType,
          }

          // Populate proposal data from metadata
          if (responseType === 'proposal' && meta.proposal) {
            const p = meta.proposal as Record<string, unknown>
            sidecarMsg.proposal = {
              proposalId: (meta.proposal_id as string) || m.id,
              summary: p.summary as string,
              changeType: p.change_type as string,
              removedTitles: (p.removed_titles as string[]) || [],
              modifiedTasks: ((p.modified_tasks as Array<Record<string, unknown>>) || []).map(mod => ({
                originalTitle: mod.original_title as string,
                title: mod.title as string,
                description: mod.description as string,
                groupingValue: mod.grouping_value as string,
              })),
              newTasks: ((p.new_tasks as Array<Record<string, unknown>>) || []).map(nt => ({
                title: nt.title as string,
                description: nt.description as string,
                groupingValue: nt.grouping_value as string,
                estimateHours: nt.estimate_hours as number,
              })),
              applied: meta.applied as boolean | undefined,
              rejected: meta.rejected as boolean | undefined,
            }
          } else if (responseType === 'clarification' && meta.clarification) {
            const c = meta.clarification as Record<string, unknown>
            sidecarMsg.clarification = {
              question: c.question as string,
              options: c.options as Array<{ label: string; value: string }>,
            }
          } else if (responseType === 'skill_result' && meta.skill_result) {
            sidecarMsg.skillResult = meta.skill_result as SidecarMessage['skillResult']
          } else if (taskChanges) {
            // Legacy backward compat
            sidecarMsg.taskChanges = {
              added: taskChanges.added || [],
              modified: taskChanges.modified || [],
              removed: taskChanges.removed || [],
            }
          }

          return sidecarMsg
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

    // Create a placeholder streaming message
    const streamingId = `streaming-${Date.now()}`
    const addStreamingPlaceholder = () => {
      setMessages(prev => [...prev, {
        id: streamingId,
        role: 'assistant' as const,
        content: '',
        isStreaming: true,
        created_at: new Date().toISOString(),
      }])
    }

    try {
      let thread = activeThread
      if (!thread) {
        if (agentContext.taskId) {
          thread = await api.createThread(agentContext.taskId)
        } else {
          thread = await api.createPlotThread(agentContext.plotId)
        }
        setThreads(prev => [thread!, ...prev])
        skipNextLoadRef.current = true
        setActiveThread(thread)
      }

      if (isTaskContext) {
        // Task-level chat — stream text progressively
        addStreamingPlaceholder()
        const response = await api.chatAIStream(
          thread.id,
          { message: content },
          (delta) => {
            // Update streaming message with accumulated text
            setMessages(prev => prev.map(m =>
              m.id === streamingId ? { ...m, content: m.content + delta } : m
            ))
          },
          (actions) => {
            // Attach actions to the streaming message
            setMessages(prev => prev.map(m =>
              m.id === streamingId
                ? { ...m, actions: actions as ChatActionResult[] }
                : m
            ))
            // Refresh task detail if actions were executed
            if (actions.length > 0) {
              onTaskUpdated?.()
              if (actions.some((a: { action: string }) => a.action === 'generate_artifact')) {
                onArtifactCreated?.()
              }
            }
          },
        )

        // Replace placeholder with final persisted message
        setMessages(prev => prev.map(m =>
          m.id === streamingId
            ? {
                ...m,
                id: response.id,
                content: response.content,
                created_at: response.created_at || m.created_at,
                isStreaming: false,
              }
            : m
        ))
        if (response.thread_title) {
          updateThreadTitle(thread.id, response.thread_title)
        }
      } else {
        // Plot-level chat — stream READ responses, receive others atomically
        addStreamingPlaceholder()
        let receivedAtomicResponse = false

        const result = await api.plotChatAIStream(
          agentContext.plotId,
          thread.id,
          content,
          {
            onDelta: (delta) => {
              setMessages(prev => prev.map(m =>
                m.id === streamingId ? { ...m, content: m.content + delta } : m
              ))
            },
            onResponse: (event) => {
              // Non-streamable response (proposal, clarification, skill, etc.)
              receivedAtomicResponse = true
              const responseType = event.response_type as SidecarMessage['responseType']
              const sidecarMsg: SidecarMessage = {
                id: streamingId,
                role: 'assistant',
                content: (event.content as string) || '',
                created_at: new Date().toISOString(),
                responseType,
                isStreaming: false,
              }

              if (responseType === 'proposal' && event.proposal) {
                const p = event.proposal as Record<string, unknown>
                sidecarMsg.proposal = {
                  proposalId: (event.proposal_id as string) || streamingId,
                  summary: p.summary as string,
                  changeType: p.change_type as string,
                  removedTitles: (p.removed_titles as string[]) || [],
                  modifiedTasks: ((p.modified_tasks as Array<Record<string, unknown>>) || []).map(mod => ({
                    originalTitle: mod.original_title as string,
                    title: mod.title as string,
                    description: mod.description as string,
                    groupingValue: mod.grouping_value as string,
                  })),
                  newTasks: ((p.new_tasks as Array<Record<string, unknown>>) || []).map(nt => ({
                    title: nt.title as string,
                    description: nt.description as string,
                    groupingValue: nt.grouping_value as string,
                    estimateHours: nt.estimate_hours as number,
                  })),
                }
              } else if (responseType === 'clarification' && event.clarification) {
                const c = event.clarification as Record<string, unknown>
                sidecarMsg.clarification = {
                  question: c.question as string,
                  options: c.options as Array<{ label: string; value: string }>,
                }
              } else if (responseType === 'skill_result' && event.skill_result) {
                sidecarMsg.skillResult = event.skill_result as SidecarMessage['skillResult']
              }

              setMessages(prev => prev.map(m => m.id === streamingId ? sidecarMsg : m))
            },
          },
          groupScope?.slug,
        )

        if (result) {
          const msg = result.message
          const extraData = msg.extra_data

          // Replace placeholder with final persisted message
          setMessages(prev => prev.map(m => {
            if (m.id !== streamingId) return m

            const finalMsg: SidecarMessage = {
              ...m,
              id: msg.id,
              content: msg.content,
              created_at: msg.created_at || m.created_at,
              isStreaming: false,
              responseType: extraData?.response_type,
            }

            // If we got an atomic response, re-attach proposal/clarification data
            if (receivedAtomicResponse && extraData) {
              if (extraData.response_type === 'proposal' && extraData.proposal) {
                const p = extraData.proposal
                finalMsg.proposal = {
                  proposalId: extraData.proposal_id || msg.id,
                  summary: p.summary,
                  changeType: p.change_type,
                  removedTitles: p.removed_titles || [],
                  modifiedTasks: (p.modified_tasks || []).map((mod: Record<string, unknown>) => ({
                    originalTitle: mod.original_title as string,
                    title: mod.title as string,
                    description: mod.description as string,
                    groupingValue: mod.grouping_value as string,
                  })),
                  newTasks: (p.new_tasks || []).map((nt: Record<string, unknown>) => ({
                    title: nt.title as string,
                    description: nt.description as string,
                    groupingValue: nt.grouping_value as string,
                    estimateHours: nt.estimate_hours as number,
                  })),
                }
              } else if (extraData.response_type === 'clarification' && extraData.clarification) {
                finalMsg.clarification = {
                  question: extraData.clarification.question,
                  options: extraData.clarification.options,
                }
              } else if (extraData.response_type === 'skill_result' && extraData.skill_result) {
                finalMsg.skillResult = extraData.skill_result as SidecarMessage['skillResult']
              }
            }

            return finalMsg
          }))

          if (msg.thread_title) {
            updateThreadTitle(thread.id, msg.thread_title)
          }
        }
      }
    } catch (err) {
      console.error('Chat error:', err)
      // Determine error message
      const errorMsg = err instanceof InsufficientCreditsError
        ? `You're out of credits. Please purchase more to continue using AI features.`
        : 'Sorry, I encountered an error. Please try again.'

      // Replace streaming placeholder with error, or add new error message
      setMessages(prev => {
        const hasStreaming = prev.some(m => m.id === streamingId)
        if (hasStreaming) {
          return prev.map(m =>
            m.id === streamingId
              ? { ...m, content: errorMsg, isStreaming: false }
              : m
          )
        }
        return [...prev, {
          id: `error-${Date.now()}`,
          role: 'assistant' as const,
          content: errorMsg,
          created_at: new Date().toISOString(),
        }]
      })
    } finally {
      setIsTyping(false)
      // Refresh credit balance in header after AI operation
      useAuthStore.getState().refreshCredits()
    }
  }, [input, isTyping, isTaskContext, activeThread, agentContext.plotId, agentContext.taskId, groupScope?.slug, onTaskUpdated, onArtifactCreated])

  const refreshPlotData = useCallback(async () => {
    const active = useActivePlotStore.getState()
    if (active.currentPlot?.id === agentContext.plotId) {
      const [plot, tasks] = await Promise.all([
        api.getPlot(agentContext.plotId),
        api.getTasks(agentContext.plotId),
      ])
      const activeNow = useActivePlotStore.getState()
      activeNow.setCurrentPlot(plot)
      activeNow.setTasks(tasks)
    }
  }, [agentContext.plotId])

  const handleAcceptProposal = useCallback(async (proposalId: string) => {
    setProposalLoading(true)
    try {
      await api.applyPlotChanges(agentContext.plotId, { proposal_id: proposalId })
      setMessages(prev => prev.map(m =>
        m.proposal?.proposalId === proposalId
          ? { ...m, proposal: { ...m.proposal!, applied: true } }
          : m
      ))
      await refreshPlotData()
      toast.success('Changes applied')
    } catch {
      toast.error('Failed to apply changes')
    } finally {
      setProposalLoading(false)
    }
  }, [agentContext.plotId, refreshPlotData])

  const handleAcceptProposalSelected = useCallback(async (proposalId: string, indices: number[]) => {
    setProposalLoading(true)
    try {
      await api.applyPlotChanges(agentContext.plotId, { proposal_id: proposalId, accepted_indices: indices })
      setMessages(prev => prev.map(m =>
        m.proposal?.proposalId === proposalId
          ? { ...m, proposal: { ...m.proposal!, applied: true } }
          : m
      ))
      await refreshPlotData()
      toast.success('Selected changes applied')
    } catch {
      toast.error('Failed to apply changes')
    } finally {
      setProposalLoading(false)
    }
  }, [agentContext.plotId, refreshPlotData])

  const handleRejectProposal = useCallback(async (proposalId: string) => {
    try {
      await api.rejectPlotChanges(agentContext.plotId, { proposal_id: proposalId })
      setMessages(prev => prev.map(m =>
        m.proposal?.proposalId === proposalId
          ? { ...m, proposal: { ...m.proposal!, rejected: true } }
          : m
      ))
    } catch {
      toast.error('Failed to reject changes')
    }
  }, [agentContext.plotId])

  const handleClarificationSelect = useCallback((value: string) => {
    sendMessage(value)
  }, [sendMessage])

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
    : 'Ask a question or request changes...'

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
          aria-label="New thread"
        >
          <PlusIcon size={14} />
        </button>

        <button
          onClick={onClose}
          className="p-1 rounded-md hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
          aria-label="Close agent panel"
        >
          <ChevronLeftIcon size={14} />
        </button>
      </header>

      {/* Batch Artifact Progress Banner */}
      {showBatchProgress && agentContext.plotId && (
        <ArtifactProgress
          plotId={agentContext.plotId}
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
                {isTaskContext ? 'Ask about this task' : 'Ask about this plot'}
              </p>
              <p className="text-xs text-muted-foreground/60">
                {isTaskContext
                  ? 'Get help with details, descriptions, or strategy'
                  : 'Ask questions, modify tasks, or refine scope'}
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
                  artifacts={artifacts}
                  onHighlightTask={onHighlightTask}
                  onTaskClick={onTaskClick}
                  onArtifactClick={onArtifactClick}
                  onTaskUpdated={onTaskUpdated}
                  onArtifactCreated={onArtifactCreated}
                  onSendMessage={handleClarificationSelect}
                  onAcceptProposal={handleAcceptProposal}
                  onAcceptProposalSelected={handleAcceptProposalSelected}
                  onRejectProposal={handleRejectProposal}
                  proposalLoading={proposalLoading}
                />
              ))}
              {isTyping && !messages.some(m => m.isStreaming) && <TypingIndicator />}
            </>
          )}
          <div ref={scrollRef} />
        </div>
      </div>

      {/* Input area */}
      <div className="px-3 pb-3 pt-2 flex-shrink-0 border-t border-border">
        {/* Context chips — above the input so it's clearly visible */}
        <div className="flex items-center gap-1.5 mb-2 flex-wrap">
          <span className="text-[10px] text-muted-foreground/60 uppercase tracking-wider mr-0.5">Context</span>
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-primary/8 text-primary text-[11px] font-medium">
            <BoardIcon size={11} />
            <span className="truncate max-w-[120px]">{agentContext.plotName}</span>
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

        {/* Group scope badge */}
        {groupScope && (
          <div className="flex items-center gap-1.5 px-1 mb-1">
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-primary bg-primary/10 rounded-full px-2 py-0.5">
              Scoped to: {groupScope.label}
              {onGroupScopeClear && (
                <button onClick={onGroupScopeClear} className="hover:text-primary/70 transition-colors">
                  <XIcon size={8} />
                </button>
              )}
            </span>
          </div>
        )}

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
