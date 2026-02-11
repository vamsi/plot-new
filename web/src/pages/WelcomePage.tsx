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
import { EXAMPLES } from '@/data'
import { Header } from '@/components/header'

const TAGLINES = [
  "Describe your goal. Get a real plan with tasks, phases, and deadlines.",
  "Not a slideshow. Not a doc. A plan you can actually execute.",
  "Tell us what you're building. We'll break it into steps you can start today.",
  "One sentence in, a full plan out \u2014 tasks, owners, timelines, done.",
  "You bring the idea. We turn it into a plan you can run with.",
  "Skip the blank page. Describe your goal and get straight to doing.",
  "Plans that move. Tasks, phases, priorities \u2014 ready to execute.",
  "From \u201CI want to...\u201D to a structured plan in seconds.",
  "Describe it. We'll plan it. You'll ship it.",
  "The fastest way from idea to actionable plan.",
] as const

export function WelcomePage() {
  const navigate = useNavigate()
  const [value, setValue] = useState('')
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
      // For unauthenticated users, redirect to login with the prompt
      navigate('/login', { state: { prompt: value } })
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
            <span className="text-lg font-semibold text-foreground">Plane</span>
          </div>

          {/* Headline */}
          <h1 className="text-4xl sm:text-5xl font-serif text-foreground tracking-tight mb-3">
            What's the plan?
          </h1>
          <p className="text-sm text-muted-foreground mb-8 max-w-[440px] mx-auto">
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
              placeholder="Launch our SaaS product in 6 weeks — landing page, waitlist, and Product Hunt strategy..."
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

          {/* Examples */}
          <div className="mt-8">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-3 font-medium">
              Examples
            </p>
            <div className="grid grid-cols-2 gap-2">
              {EXAMPLES.map((example, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setValue(example.text)
                    inputRef.current?.focus()
                  }}
                  className="bg-transparent border border-border rounded-lg px-3 py-2.5 text-xs text-muted-foreground text-left flex items-start gap-2 leading-relaxed transition-colors hover:border-border-hover hover:bg-accent hover:text-foreground"
                >
                  <span className="text-sm flex-shrink-0">{example.emoji}</span>
                  <span className="line-clamp-2">{example.text}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Footer hint */}
          <p className="mt-8 text-xs text-muted-foreground">
            Press{' '}
            <kbd className="px-1.5 py-0.5 text-[10px] bg-muted rounded border border-border font-mono">
              Enter
            </kbd>{' '}
            to get started
          </p>
        </div>
      </main>
    </div>
  )
}
