// =============================================================================
// HOME PAGE — Prompt box + Recents
// =============================================================================

import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { usePlotLibraryStore } from '@/stores/plot-library-store'
import { useAuthStore } from '@/stores/auth-store'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SparkIcon, ChevronDownIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { CATEGORIES, COMPLEXITY_OPTIONS, getTemplateById } from '@/data'
import { getStarterPlaybook } from '@/data/starter-playbooks'
import type { Complexity } from '@/data'
import {
  Sparkles,
  FileText,
  Calendar,
  MoreHorizontal,
  Copy,
  Trash2,
  CheckCircle2,
  Archive,
  ArrowRight,
  X,
} from 'lucide-react'

// =============================================================================
// DROPDOWN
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
// HELPER
// =============================================================================

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

  if (diffHours < 1) return 'Just now'
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`
  return date.toLocaleDateString()
}

function getDefaultIntent(useCase?: string | null): string {
  switch (useCase) {
    case 'mvp-build':
      return 'build'
    case 'product-launch':
    case 'growth-campaign':
      return 'launch'
    case 'client-delivery':
      return 'organize'
    default:
      return 'build'
  }
}

// =============================================================================
// HOME PAGE
// =============================================================================

export function HomePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const user = useAuthStore((state) => state.user)

  const {
    recentPlots,
    fetchRecentPlots,
    deletePlot,
    duplicatePlot,
    completePlot,
    archivePlot,
  } = usePlotLibraryStore()

  // Check if coming from templates
  const templateId = location.state?.templateId as string | undefined
  const selectedTemplate = getTemplateById(templateId)
  const templateName = selectedTemplate?.name || (location.state?.templateName as string | undefined)
  const starterPrompt = location.state?.starterPrompt as string | undefined
  const starterUseCase = (location.state?.starterUseCase as string | undefined) || selectedTemplate?.useCase || user?.useCase
  const recommendedPlaybook = getStarterPlaybook(starterUseCase)
  const defaultIntent = getDefaultIntent(starterUseCase)

  const [value, setValue] = useState(starterPrompt || selectedTemplate?.prompt || (templateName ? `Create a ${templateName}` : ''))
  const [complexity, setComplexity] = useState<Complexity>('auto')
  const [isFocused, setIsFocused] = useState(false)
  const [isVisible, setIsVisible] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [expandedIntent, setExpandedIntent] = useState<string | null>(defaultIntent)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    fetchRecentPlots()
  }, [fetchRecentPlots])

  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50)
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 600)
    return () => {
      clearTimeout(timer)
      clearTimeout(focusTimer)
    }
  }, [])

  useEffect(() => {
    if (starterPrompt) {
      setValue(starterPrompt)
    } else if (selectedTemplate?.prompt) {
      setValue(selectedTemplate.prompt)
    } else if (templateName) {
      setValue(`Create a ${templateName}`)
    }
  }, [starterPrompt, selectedTemplate?.prompt, templateName])

  useEffect(() => {
    setExpandedIntent(defaultIntent)
  }, [defaultIntent])

  const handleSubmit = () => {
    if (value.trim() && !isSubmitting) {
      setIsSubmitting(true)
      const complexityOption = COMPLEXITY_OPTIONS.find(c => c.value === complexity)
      const taskTarget = complexityOption?.tasks || undefined
      navigate('/generating', {
        state: {
          prompt: value,
          complexity: complexity !== 'auto' ? complexity : undefined,
          intent: 'auto',
          taskTarget,
        },
      })
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && value.trim()) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const handleDelete = useCallback(async (plotId: string) => {
    if (confirm('Are you sure you want to delete this plot?')) {
      await deletePlot(plotId)
      fetchRecentPlots()
    }
  }, [deletePlot, fetchRecentPlots])

  const handleDuplicate = useCallback(async (plotId: string) => {
    const plot = await duplicatePlot(plotId)
    if (plot) navigate(`/plots/${plot.key}`)
  }, [duplicatePlot, navigate])

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-56px)] overflow-auto">
      <div className="flex-1 flex flex-col items-center px-6 py-10">
        {/* Single container for prompt + recents — keeps everything aligned */}
        <div
          className={cn(
            'w-full max-w-[640px] transition-all duration-500 ease-out',
            recentPlots.length > 0 ? 'mt-8' : 'mt-16',
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
          )}
        >
          {/* Prompt Section */}
          <div className="text-center">
            <h1 className="display-title mb-3">
              What are you shipping next?
            </h1>
            <p className="display-subtitle mb-8 max-w-[480px] mx-auto">
              Start from a proven launch, build, campaign, or client delivery motion, then make it your own.
            </p>

            {templateName && (
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground">
                Using template:
                <span className="font-medium text-foreground">{templateName}</span>
              </div>
            )}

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
                placeholder="Plan a product launch, MVP build, growth campaign, or client delivery workflow..."
                rows={2}
                className="w-full bg-transparent border-none outline-hidden text-foreground text-sm leading-relaxed px-4 py-3 resize-none placeholder:text-muted-foreground"
              />
              <div className="flex justify-between items-center px-3 pb-3 border-t border-border pt-2">
                <Dropdown
                  value={complexity}
                  options={COMPLEXITY_OPTIONS}
                  onChange={(v) => setComplexity(v as Complexity)}
                />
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

            <div className="mt-3 text-left">
              <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Explore more examples
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((category) => {
                  const Icon = category.icon
                  const isExpanded = expandedIntent === category.value

                  return (
                    <button
                      key={category.value}
                      type="button"
                      onClick={() => setExpandedIntent(isExpanded ? null : category.value)}
                      className={cn(
                        'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-all duration-150',
                        isExpanded
                          ? 'bg-foreground text-background border-foreground font-medium'
                          : 'bg-transparent text-muted-foreground border-border hover:border-border-hover hover:text-foreground'
                      )}
                    >
                      <Icon className="h-3 w-3" />
                      {category.label}
                    </button>
                  )
                })}
              </div>

              {expandedIntent && (() => {
                const category = CATEGORIES.find((item) => item.value === expandedIntent)
                if (!category) return null
                const Icon = category.icon

                return (
                  <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card animate-in">
                    <div className="flex items-center justify-between border-b border-border px-4 py-3">
                      <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                        <Icon className="h-4 w-4" />
                        {category.label}
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedIntent(null)}
                        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div>
                      {category.examples.map((example) => (
                        <button
                          key={example}
                          type="button"
                          onClick={() => {
                            setValue(example)
                            inputRef.current?.focus()
                          }}
                          className="w-full border-b border-border px-4 py-3 text-left text-sm text-muted-foreground transition-colors last:border-b-0 hover:bg-accent hover:text-foreground"
                        >
                          {example}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })()}

              {recommendedPlaybook && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {recommendedPlaybook.audience}
                </p>
              )}
            </div>
          </div>

          {/* Recents Section — max 4 */}
          {recentPlots.length > 0 && (
            <div className="mt-12 mb-10">
              <div className="flex items-center justify-between mb-3 px-1">
                <h2 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Recents
                </h2>
                <button
                  onClick={() => navigate('/plots')}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  View all
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {recentPlots.slice(0, 4).map((plot) => {
                  const pct = plot.total_tasks > 0 ? Math.round((plot.completed_tasks / plot.total_tasks) * 100) : 0
                  return (
                    <div
                      key={plot.id}
                      onClick={() => navigate(`/plots/${plot.key}`)}
                      className="group p-4 rounded-lg border border-border bg-card hover:bg-card-hover hover:border-border-hover cursor-pointer transition-all"
                    >
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                          <h3 className="text-sm font-medium truncate">{plot.name}</h3>
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              onClick={(e) => e.stopPropagation()}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-accent transition-opacity"
                            >
                              <MoreHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => handleDuplicate(plot.id)}>
                              <Copy className="w-4 h-4 mr-2" />
                              Duplicate
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => completePlot(plot.id)}>
                              <CheckCircle2 className="w-4 h-4 mr-2" />
                              Complete
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => archivePlot(plot.id)}>
                              <Archive className="w-4 h-4 mr-2" />
                              Archive
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={() => handleDelete(plot.id)} className="text-destructive">
                              <Trash2 className="w-4 h-4 mr-2" />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {formatRelativeTime(plot.updated_at)}
                        </span>
                        <span>{plot.total_tasks} tasks</span>
                        {pct > 0 && <span className="text-green-600">{pct}%</span>}
                      </div>
                      {plot.total_tasks > 0 && (
                        <div className="h-1 bg-border rounded-full overflow-hidden mt-3">
                          <div
                            className={cn('h-full rounded-full transition-all', pct === 100 ? 'bg-green-500' : 'bg-primary')}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
