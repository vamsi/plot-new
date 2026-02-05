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
} from '@/components/icons'
import { cn } from '@/lib/utils'
import { AGENT_PANEL, ARTIFACT_ICONS } from '@/constants'
import type { Thread, Message, Artifact } from '@/data'

// =============================================================================
// PROPS
// =============================================================================

interface AgentPanelProps {
  threads: Thread[]
  messages: Record<string, Message[]>
  artifacts: Artifact[]
  onArtifactClick: (artifactId: string) => void
  isOpen?: boolean
  onToggle?: (isOpen: boolean) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function AgentPanel({ threads, messages, artifacts, onArtifactClick, isOpen: controlledIsOpen, onToggle }: AgentPanelProps) {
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
  const [activeThread, setActiveThread] = useState(threads[0])
  const [currentMessages, setCurrentMessages] = useState(messages[threads[0]?.id] || [])
  const [input, setInput] = useState('')
  const [showThreadDropdown, setShowThreadDropdown] = useState(false)

  // Refs
  const chatEndRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // Scroll to bottom when messages change
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [currentMessages])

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
  const sendMessage = () => {
    if (!input.trim()) return
    setCurrentMessages((prev) => [
      ...prev,
      { id: `${Date.now()}`, role: 'user', content: input, timestamp: 'Just now' },
    ])
    setInput('')
    // Simulate AI response
    setTimeout(() => {
      setCurrentMessages((prev) => [
        ...prev,
        { id: `${Date.now() + 1}`, role: 'assistant', content: "I'm analyzing that for you...", timestamp: 'Just now' },
      ])
    }, 800)
  }

  const switchThread = (thread: Thread) => {
    setActiveThread(thread)
    setCurrentMessages(messages[thread.id] || [])
    setShowThreadDropdown(false)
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
                <span className="text-sm font-medium text-foreground">{activeThread?.title}</span>
                <Badge variant="secondary" className="text-xs">
                  {activeThread?.messageCount}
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
                      <span className="font-medium">{t.title}</span>
                      <span className="text-muted-foreground ml-2">({t.messageCount})</span>
                    </button>
                  ))}
                  <div className="border-t border-border mt-1 pt-1">
                    <button className="w-full text-left px-3 py-2.5 text-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 flex items-center gap-2 transition-colors">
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
              {currentMessages.map((msg) => (
                <div key={msg.id} className={cn('flex gap-3', msg.role === 'user' && 'flex-row-reverse')}>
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
                      {msg.content}
                    </div>
                    {msg.artifacts && (
                      <div className={cn('flex gap-2 mt-2 flex-wrap', msg.role === 'user' && 'justify-end')}>
                        {msg.artifacts.map((aid) => {
                          const artifact = artifacts.find((x) => x.id === aid)
                          if (!artifact) return null
                          const Icon = ARTIFACT_ICONS[artifact.type]
                          return (
                            <button
                              key={aid}
                              onClick={() => onArtifactClick(aid)}
                              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-card border border-border hover:border-primary/50 text-xs transition-colors"
                            >
                              <Icon size={12} style={{ color: artifact.color }} />
                              <span className="font-medium">{artifact.title}</span>
                              <ExternalIcon size={10} className="text-muted-foreground" />
                            </button>
                          )
                        })}
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground mt-1.5">{msg.timestamp}</p>
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
          </ScrollArea>

          {/* Input */}
          <div className="p-3 border-t border-border flex-shrink-0">
            <div className="flex items-center gap-3">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
                placeholder="Ask about this task..."
                className="flex-1 h-10 px-4 rounded-xl bg-secondary text-sm text-foreground placeholder:text-muted-foreground border-none outline-none"
              />
              <Button
                size="icon"
                variant={input.trim() ? 'default' : 'secondary'}
                disabled={!input.trim()}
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
