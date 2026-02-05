// =============================================================================
// NEW PLAN PAGE - Enter prompt to generate a plan
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useWorkspace } from '@/providers/workspace-provider'
import { AppLayout } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import { SparkIcon, ChevronDownIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { VIEWS } from '@/constants'
import { EXAMPLES } from '@/data'

// =============================================================================
// CONFIGURATION OPTIONS
// =============================================================================

const COMPLEXITY_OPTIONS = [
  { value: 'auto', label: 'Auto-detect', cards: null, description: 'Let AI determine complexity' },
  { value: 'simple', label: 'Simple', cards: 8, description: '5-10 cards' },
  { value: 'medium', label: 'Medium', cards: 20, description: '15-25 cards' },
  { value: 'complex', label: 'Complex', cards: 45, description: '35-55 cards' },
] as const

const DOMAIN_OPTIONS = [
  { value: 'auto', label: 'Auto-detect', description: 'Let AI determine domain' },
  { value: 'engineering', label: 'Engineering', description: 'Software development' },
  { value: 'product', label: 'Product Launch', description: 'Product releases' },
  { value: 'marketing', label: 'Marketing', description: 'Campaigns & content' },
  { value: 'event', label: 'Event', description: 'Events & conferences' },
  { value: 'event.wedding', label: 'Wedding', description: 'Wedding planning' },
  { value: 'personal', label: 'Personal', description: 'Personal projects' },
] as const

type Complexity = typeof COMPLEXITY_OPTIONS[number]['value']
type Domain = typeof DOMAIN_OPTIONS[number]['value']

// =============================================================================
// DROPDOWN COMPONENT
// =============================================================================

interface DropdownProps {
  label: string
  value: string
  options: readonly { value: string; label: string; description: string }[]
  onChange: (value: string) => void
}

function Dropdown({ label, value, options, onChange }: DropdownProps) {
  const [isOpen, setIsOpen] = useState(false)
  const selected = options.find(o => o.value === value)

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs',
          'bg-secondary border border-transparent',
          'hover:border-border-hover transition-colors',
          isOpen && 'border-border-hover'
        )}
      >
        <span className="text-muted-foreground">{label}:</span>
        <span className="text-foreground font-medium">{selected?.label}</span>
        <ChevronDownIcon size={12} className={cn('text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setIsOpen(false)} />
          <div className="absolute top-full left-0 mt-1 z-20 bg-card border border-border rounded-lg shadow-lg py-1 min-w-[180px]">
            {options.map((option) => (
              <button
                key={option.value}
                onClick={() => {
                  onChange(option.value)
                  setIsOpen(false)
                }}
                className={cn(
                  'w-full px-3 py-2 text-left text-xs hover:bg-accent transition-colors',
                  option.value === value && 'bg-accent'
                )}
              >
                <div className="font-medium text-foreground">{option.label}</div>
                <div className="text-muted-foreground">{option.description}</div>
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

export function NewPlanPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { workspaceSlug } = useWorkspace()

  // Check if coming from templates
  const templateName = location.state?.templateName as string | undefined

  const [value, setValue] = useState(templateName ? `Create a ${templateName}` : '')
  const [complexity, setComplexity] = useState<Complexity>('simple') // Default to simple for testing
  const [domain, setDomain] = useState<Domain>('auto')
  const [isFocused, setIsFocused] = useState(false)
  const [isVisible, setIsVisible] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)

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

      // Get card target from complexity
      const complexityOption = COMPLEXITY_OPTIONS.find(c => c.value === complexity)
      const cardTarget = complexityOption?.cards || undefined

      navigate(`/${workspaceSlug}/generating`, {
        state: {
          prompt: value,
          complexity: complexity !== 'auto' ? complexity : undefined,
          domain: domain !== 'auto' ? domain : undefined,
          cardTarget,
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
            What do you want to create?
          </h1>
          <p className="text-sm text-muted-foreground mb-8 max-w-[420px] mx-auto">
            Ask Plane to build anything - apps, games, dashboards, and more.
          </p>

          {/* Input */}
          <div
            className={cn(
              'bg-card border rounded-xl transition-all duration-150',
              isFocused ? 'border-border-hover shadow-sm' : 'border-border'
            )}
          >
            <textarea
              ref={inputRef}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              onKeyDown={handleKeyDown}
              placeholder="Ask Plane to build..."
              rows={2}
              className="w-full bg-transparent border-none outline-none text-foreground text-sm leading-relaxed px-4 py-3 resize-none placeholder:text-muted-foreground"
            />
            <div className="flex justify-between items-center px-3 pb-3 border-t border-border">
              {/* Configuration dropdowns */}
              <div className="flex items-center gap-2 pt-2">
                <Dropdown
                  label="Size"
                  value={complexity}
                  options={COMPLEXITY_OPTIONS}
                  onChange={(v) => setComplexity(v as Complexity)}
                />
                <Dropdown
                  label="Type"
                  value={domain}
                  options={DOMAIN_OPTIONS}
                  onChange={(v) => setDomain(v as Domain)}
                />
              </div>
              <Button
                onClick={handleSubmit}
                disabled={!value.trim() || isSubmitting}
                loading={isSubmitting}
                size="sm"
                className="gap-1.5 mt-2"
              >
                <SparkIcon size={12} />
                Generate
              </Button>
            </div>
          </div>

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
