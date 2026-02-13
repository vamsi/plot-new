import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Logo, SendIcon, CheckIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { api, ApiError } from '@/lib/api'
import type { AIProposedPhase } from '@/types'

interface PhaseConfirmationChatProps {
  proposedPhases: AIProposedPhase[]
  classification: {
    title: string
    summary: string
    assumptions: string[]
    output_shape: string
  }
  planId: string
  onPhasesUpdated?: (phases: AIProposedPhase[]) => void
}

interface ChatMessage {
  role: 'assistant' | 'user'
  content: string
  phases?: AIProposedPhase[]
  assumptions?: string[]
}

export function PhaseConfirmationChat({
  proposedPhases,
  classification,
  planId,
  onPhasesUpdated,
}: PhaseConfirmationChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      role: 'assistant',
      content: `Here's the proposed structure for **${classification.title}**:`,
      phases: proposedPhases,
      assumptions: classification.assumptions.length > 0 ? classification.assumptions : undefined,
    },
  ])
  const [input, setInput] = useState('')
  const [isWaiting, setIsWaiting] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Update messages when new phases arrive (after correction)
  useEffect(() => {
    if (isWaiting && proposedPhases.length > 0) {
      setIsWaiting(false)
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: 'Here are the updated phases:',
          phases: proposedPhases,
        },
      ])
      onPhasesUpdated?.(proposedPhases)
    }
  }, [proposedPhases]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isWaiting])

  const handleConfirm = async () => {
    setIsWaiting(true)
    try {
      await api.confirmGenerationPhases(planId)
      // The SSE phases_confirmed event will dismiss this panel
    } catch (err) {
      console.error('[PhaseConfirmation] Confirm failed:', err)
      setIsWaiting(false)
      const message = err instanceof ApiError
        ? err.message
        : 'Something went wrong. Please try again.'
      setMessages(prev => [
        ...prev,
        { role: 'assistant', content: message },
      ])
    }
  }

  const handleCorrection = async () => {
    const correction = input.trim()
    if (!correction) return

    setMessages(prev => [...prev, { role: 'user', content: correction }])
    setInput('')
    setIsWaiting(true)

    try {
      await api.confirmGenerationPhases(planId, correction)
      // The phases_proposed SSE event will trigger the useEffect above
    } catch (err) {
      console.error('[PhaseConfirmation] Correction failed:', err)
      // Retry once for non-4xx errors (network issues, 5xx)
      const isClientError = err instanceof ApiError && err.status >= 400 && err.status < 500
      if (!isClientError) {
        try {
          await new Promise(r => setTimeout(r, 1000))
          await api.confirmGenerationPhases(planId, correction)
          return // retry succeeded
        } catch (retryErr) {
          console.error('[PhaseConfirmation] Retry also failed:', retryErr)
        }
      }
      setIsWaiting(false)
      const message = err instanceof ApiError
        ? err.message
        : 'Something went wrong. Please try again.'
      setMessages(prev => [
        ...prev,
        { role: 'assistant', content: message },
      ])
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleCorrection()
    }
  }

  return (
    <div className="h-full flex flex-col bg-background border-r border-border overflow-hidden">
      {/* Header — matches AgentSidecar style */}
      <header className="flex items-center gap-2 px-3 h-12 border-b border-border flex-shrink-0">
        <Logo size={16} className="text-primary flex-shrink-0" />
        <span className="text-xs font-medium text-foreground">Review Structure</span>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto min-h-0">
        <div className="p-4 space-y-4">
          {messages.map((msg, i) => (
            <div key={i} className={cn('flex gap-2.5', msg.role === 'user' ? 'flex-row-reverse' : 'flex-row')}>
              {msg.role === 'assistant' && (
                <div className="w-6 h-6 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Logo size={13} className="text-primary" />
                </div>
              )}
              <div className="flex flex-col gap-2 min-w-0 max-w-full">
                <div
                  className={cn(
                    'inline-block rounded-xl px-3.5 py-2.5 text-sm leading-relaxed',
                    msg.role === 'user'
                      ? 'bg-primary text-primary-foreground rounded-br-sm'
                      : 'bg-card border border-border rounded-bl-sm'
                  )}
                >
                  {msg.content}
                </div>

                {/* Phase list */}
                {msg.phases && (
                  <div className="bg-card border border-border rounded-xl p-3 space-y-2">
                    {msg.phases.map((phase, j) => (
                      <div key={j} className="flex items-start gap-2.5">
                        <div
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0 mt-1"
                          style={{ backgroundColor: phase.color }}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-foreground">{phase.name}</div>
                          <div className="text-xs text-muted-foreground leading-relaxed">{phase.description}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Assumptions */}
                {msg.assumptions && msg.assumptions.length > 0 && (
                  <div className="bg-muted/30 border border-border rounded-xl px-3.5 py-2.5">
                    <div className="text-xs font-medium text-muted-foreground mb-1.5">Assumptions</div>
                    <ul className="text-xs text-muted-foreground space-y-1">
                      {msg.assumptions.map((a, j) => (
                        <li key={j} className="flex gap-1.5">
                          <span className="text-muted-foreground/60 flex-shrink-0">•</span>
                          <span>{a}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          ))}

          {/* Waiting indicator */}
          {isWaiting && (
            <div className="flex gap-2.5">
              <div className="w-6 h-6 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0">
                <Logo size={13} className="text-primary animate-spin-slow" />
              </div>
              <div className="inline-block rounded-xl px-3.5 py-2.5 text-sm text-muted-foreground bg-card border border-border rounded-bl-sm">
                Adjusting phases...
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input area — matches AgentSidecar layout */}
      <div className="px-3 pb-3 pt-2 flex-shrink-0 border-t border-border">
        {/* Confirm button */}
        <Button
          onClick={handleConfirm}
          disabled={isWaiting}
          className="w-full mb-2"
          size="sm"
        >
          <CheckIcon size={14} className="mr-1.5" />
          Looks good, continue
        </Button>

        {/* Textarea — same wrapper as AgentSidecar */}
        <div className="flex items-end gap-2 bg-secondary rounded-xl border border-transparent focus-within:border-border-hover transition-colors">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Suggest changes to the phases..."
            disabled={isWaiting}
            rows={1}
            className={cn(
              'flex-1 py-2.5 pl-3.5 pr-1 bg-transparent text-sm text-foreground leading-relaxed',
              'placeholder:text-muted-foreground/60',
              'outline-hidden resize-none',
              'disabled:opacity-50',
              'min-h-[40px] max-h-[80px]'
            )}
            onInput={(e) => {
              const target = e.target as HTMLTextAreaElement
              target.style.height = 'auto'
              target.style.height = Math.min(target.scrollHeight, 80) + 'px'
            }}
          />
          <Button
            size="icon"
            variant={input.trim() ? 'default' : 'ghost'}
            className="h-8 w-8 mr-1.5 mb-1.5 flex-shrink-0"
            onClick={handleCorrection}
            disabled={!input.trim() || isWaiting}
          >
            <SendIcon size={14} />
          </Button>
        </div>
      </div>
    </div>
  )
}
