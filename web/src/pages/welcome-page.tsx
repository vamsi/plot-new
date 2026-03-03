// =============================================================================
// WELCOME PAGE - Landing page for unauthenticated users
// Authenticated users are redirected to their library
// =============================================================================

import { useState, useRef, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Logo, SparkIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { VIEWS } from '@/constants'
import { Header } from '@/components/header'
import { CATEGORIES, TAGLINES } from '@/data'
import { X } from 'lucide-react'

export function WelcomePage() {
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  const [expandedIntent, setExpandedIntent] = useState<string | null>(null)
  const [isFocused, setIsFocused] = useState(false)
  const [isVisible, setIsVisible] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const tagline = useMemo(() => TAGLINES[Math.floor(Math.random() * TAGLINES.length)], [])

  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50)
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 600)
    return () => {
      clearTimeout(timer)
      clearTimeout(focusTimer)
    }
  }, [])

  const handleSubmit = () => {
    if (value.trim() && !isSubmitting) {
      setIsSubmitting(true)
      // Navigate to generating page in preview mode (anonymous try-before-signup)
      navigate('/generating', {
        state: { prompt: value, isPreview: true },
      })
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && value.trim()) {
      e.preventDefault()
      handleSubmit()
    }
  }

  return (
    <div className="h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 flex flex-col items-center justify-center px-6 py-10 overflow-auto">
        <div
          className={cn(
            'text-center max-w-[640px] w-full transition-all duration-500 ease-out',
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
          )}
        >
          {/* Logo */}
          <div className="flex items-center justify-center gap-2 mb-10">
            <Logo size={24} />
            <span className="text-lg font-semibold text-foreground">Plot</span>
          </div>

          {/* Headline */}
          <h1 className="display-title mb-3">
            Describe any goal. Get everything you need to execute it.
          </h1>
          <p className="display-subtitle mb-8 max-w-[480px] mx-auto">
            {tagline}
          </p>

          {/* Input */}
          <div
            className={cn(
              'bg-card border rounded-xl transition-all duration-150',
              isFocused ? 'border-border-hover shadow-xs' : 'border-border'
            )}
          >
            <textarea
              ref={inputRef}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              onKeyDown={handleKeyDown}
              placeholder="Launch a product, plan a trip, write a book, prep for a certification..."
              rows={2}
              className="w-full bg-transparent border-none outline-hidden text-foreground text-sm leading-relaxed px-4 py-3 resize-none placeholder:text-muted-foreground"
            />
            <div className="flex justify-between items-center px-3 pb-3 border-t border-border">
              <div className="flex items-center gap-3 pl-1 pt-2">
                {VIEWS.map((view) => (
                  <div key={view.id} className="group relative">
                    <view.icon
                      size={14}
                      className="text-muted-foreground/50 group-hover:text-muted-foreground transition-colors"
                    />
                    <span className="absolute -bottom-5 left-1/2 -translate-x-1/2 text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                      {view.label}
                    </span>
                  </div>
                ))}
              </div>
              <Button
                onClick={handleSubmit}
                disabled={!value.trim() || isSubmitting}
                loading={isSubmitting}
                size="sm"
                className="gap-1.5 mt-2"
              >
                <SparkIcon size={12} />
                Get Started
              </Button>
            </div>
          </div>

          {/* Intent category pills */}
          <div className="mt-5">
            <div className="flex flex-wrap justify-center gap-1.5">
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon
                const isExpanded = expandedIntent === cat.value
                return (
                  <button
                    key={cat.value}
                    onClick={() => {
                      setExpandedIntent(isExpanded ? null : cat.value)
                    }}
                    className={cn(
                      'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs transition-all duration-150',
                      'border',
                      isExpanded
                        ? 'bg-foreground text-background border-foreground font-medium'
                        : 'bg-transparent text-muted-foreground border-border hover:border-border-hover hover:text-foreground'
                    )}
                  >
                    <Icon className="w-3 h-3" />
                    {cat.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Expanded examples panel */}
          {expandedIntent && (() => {
            const cat = CATEGORIES.find(c => c.value === expandedIntent)
            if (!cat) return null
            const Icon = cat.icon
            return (
              <div className="mt-3 border border-border rounded-xl bg-card overflow-hidden animate-in text-left">
                <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <Icon className="w-4 h-4" />
                    {cat.label}
                  </div>
                  <button
                    onClick={() => setExpandedIntent(null)}
                    className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div>
                  {cat.examples.map((example, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        setValue(example)
                        setExpandedIntent(null)
                        inputRef.current?.focus()
                      }}
                      className="w-full text-left px-4 py-3 text-sm text-muted-foreground hover:text-foreground hover:bg-accent transition-colors border-b border-border last:border-b-0"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
            )
          })()}
        </div>
      </main>
    </div>
  )
}
