// =============================================================================
// NEW PLOT PAGE - Enter prompt to generate a plot
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { AppLayout } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import { SparkIcon, ChevronDownIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { EXAMPLES } from '@/data'
import { api } from '@/lib/api'
import type { Plot } from '@/types'

// =============================================================================
// CONFIGURATION OPTIONS
// =============================================================================

const COMPLEXITY_OPTIONS = [
  { value: 'auto', label: 'Auto', tasks: null },
  { value: 'simple', label: 'Simple', tasks: 8 },
  { value: 'medium', label: 'Medium', tasks: 20 },
  { value: 'complex', label: 'Complex', tasks: 45 },
] as const

const SHAPE_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'project', label: 'Action plan' },
  { value: 'checklist', label: 'List of items' },
  { value: 'calendar', label: 'Content calendar' },
  { value: 'schedule', label: 'Schedule' },
  { value: 'curriculum', label: 'Curriculum' },
  { value: 'comparison', label: 'Comparison' },
  { value: 'tracker', label: 'Tracker' },
  { value: 'document', label: 'Document' },
] as const

const INTENT_OPTIONS = [
  { value: 'auto', label: 'Auto', tagline: null },
  { value: 'build', label: 'Build', tagline: 'Make something new' },
  { value: 'launch', label: 'Launch', tagline: 'Get it into the world' },
  { value: 'campaign', label: 'Campaign', tagline: 'Spread a message' },
  { value: 'pipeline', label: 'Pipeline', tagline: 'Move things through stages' },
  { value: 'roadmap', label: 'Roadmap', tagline: 'Chart direction' },
  { value: 'ops', label: 'Ops', tagline: 'Repeatable processes' },
  { value: 'event', label: 'Event', tagline: 'Coordinate a moment' },
  { value: 'create', label: 'Create', tagline: 'Produce a body of work' },
  { value: 'learn', label: 'Learn', tagline: 'Acquire skills' },
  { value: 'research', label: 'Research', tagline: 'Evaluate & compare' },
  { value: 'travel', label: 'Travel', tagline: 'Plan a trip' },
  { value: 'personal', label: 'Personal', tagline: 'Life goals' },
] as const

type Complexity = typeof COMPLEXITY_OPTIONS[number]['value']
type Intent = typeof INTENT_OPTIONS[number]['value']
type Shape = typeof SHAPE_OPTIONS[number]['value']

// =============================================================================
// DROPDOWN COMPONENT
// =============================================================================

interface DropdownProps {
  value: string
  options: readonly { value: string; label: string }[]
  onChange: (value: string) => void
}

function Dropdown({ value, options, onChange }: DropdownProps) {
  const [isOpen, setIsOpen] = useState(false)
  const selected = options.find(o => o.value === value)

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs',
          'bg-secondary border border-transparent',
          'hover:border-border-hover transition-colors',
          isOpen && 'border-border-hover'
        )}
      >
        <span className="text-foreground font-medium">{selected?.label}</span>
        <ChevronDownIcon size={12} className={cn('text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setIsOpen(false)} />
          <div className="absolute top-full left-0 mt-1 z-20 bg-card border border-border rounded-lg shadow-lg py-1 min-w-[120px]">
            {options.map((option) => (
              <button
                key={option.value}
                onClick={() => {
                  onChange(option.value)
                  setIsOpen(false)
                }}
                className={cn(
                  'w-full px-3 py-1.5 text-left text-xs hover:bg-accent transition-colors',
                  option.value === value ? 'text-foreground font-medium' : 'text-muted-foreground'
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export function NewPlotPage() {
  const navigate = useNavigate()
  const location = useLocation()

  // Check if coming from templates
  const templateName = location.state?.templateName as string | undefined

  const [value, setValue] = useState(templateName ? `Create a ${templateName}` : '')
  const [complexity, setComplexity] = useState<Complexity>('auto')
  const [intent, setIntent] = useState<Intent>('auto')
  const [shape, setShape] = useState<Shape>('auto')
  const [isFocused, setIsFocused] = useState(false)
  const [isVisible, setIsVisible] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [templates, setTemplates] = useState<Plot[]>([])
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50)
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 600)
    return () => {
      clearTimeout(timer)
      clearTimeout(focusTimer)
    }
  }, [])

  // Fetch templates
  useEffect(() => {
    api.getTemplates().then(res => setTemplates(res.items || [])).catch(() => {})
  }, [])

  const handleSubmit = () => {
    if (value.trim() && !isSubmitting) {
      setIsSubmitting(true)

      // Get task target from complexity
      const complexityOption = COMPLEXITY_OPTIONS.find(c => c.value === complexity)
      const taskTarget = complexityOption?.tasks || undefined

      navigate('/generating', {
        state: {
          prompt: value,
          complexity: complexity !== 'auto' ? complexity : undefined,
          intent: intent !== 'auto' ? intent : undefined,
          taskTarget,
          shape: shape !== 'auto' ? shape : undefined,
        }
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
    <AppLayout>
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-10 h-[calc(100vh-56px)] overflow-auto">
        <div
          className={cn(
            'text-center max-w-[640px] w-full transition-all duration-500 ease-out',
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
          )}
        >
          {/* Headline */}
          <h1 className="text-3xl sm:text-4xl font-semibold text-foreground tracking-tight mb-3">
            What do you want to plot?
          </h1>
          <p className="text-sm text-muted-foreground mb-8 max-w-[420px] mx-auto">
            Describe your goal and Plot will break it into an actionable plot.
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
              placeholder="Describe what you want to plot..."
              rows={2}
              className="w-full bg-transparent border-none outline-hidden text-foreground text-sm leading-relaxed px-4 py-3 resize-none placeholder:text-muted-foreground"
            />
            <div className="flex justify-between items-center px-3 pb-3 border-t border-border pt-2">
              <div className="flex items-center gap-1.5">
                <Dropdown
                  value={complexity}
                  options={COMPLEXITY_OPTIONS}
                  onChange={(v) => setComplexity(v as Complexity)}
                />
                <Dropdown
                  value={shape}
                  options={SHAPE_OPTIONS}
                  onChange={(v) => setShape(v as Shape)}
                />
              </div>
              <Button
                onClick={handleSubmit}
                disabled={!value.trim() || isSubmitting}
                loading={isSubmitting}
                size="sm"
                className="gap-1.5"
              >
                <SparkIcon size={12} />
                Generate
              </Button>
            </div>
          </div>

          {/* Intent pill bar */}
          <div className="mt-4">
            <div className="flex flex-wrap justify-center gap-1.5">
              {INTENT_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  onClick={() => setIntent(option.value as Intent)}
                  className={cn(
                    'px-3 py-1.5 rounded-full text-xs transition-all duration-150',
                    'border',
                    option.value === intent
                      ? 'bg-foreground text-background border-foreground font-medium'
                      : 'bg-transparent text-muted-foreground border-border hover:border-border-hover hover:text-foreground'
                  )}
                >
                  {option.value === 'auto' && (
                    <SparkIcon size={10} className="inline-block mr-1 -mt-px" />
                  )}
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {/* Templates */}
          {templates.length > 0 && (
            <div className="mt-8">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-3 font-medium">
                Start from a template
              </p>
              <div className="grid grid-cols-2 gap-2">
                {templates.slice(0, 4).map((tmpl) => (
                  <button
                    key={tmpl.id}
                    onClick={async () => {
                      if (isSubmitting) return
                      setIsSubmitting(true)
                      try {
                        const newPlot = await api.createFromTemplate(tmpl.id)
                        navigate(`/plots/${newPlot.key}`)
                      } catch {
                        setIsSubmitting(false)
                      }
                    }}
                    disabled={isSubmitting}
                    className="bg-transparent border border-border rounded-lg px-3 py-2.5 text-left flex items-start gap-2 transition-colors hover:border-border-hover hover:bg-accent group"
                  >
                    <span className="text-sm flex-shrink-0">{tmpl.icon || '📋'}</span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-foreground truncate">{tmpl.name}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {tmpl.total_tasks} tasks
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Examples */}
          <div className="mt-8">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-3 font-medium">
              Try these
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
            to generate
          </p>
        </div>
      </div>
    </AppLayout>
  )
}
