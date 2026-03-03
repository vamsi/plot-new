// =============================================================================
// HOME PAGE — Prompt box + Recents
// =============================================================================

import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { usePlotLibraryStore } from '@/stores/plot-library-store'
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
import { CATEGORIES, TAGLINES, COMPLEXITY_OPTIONS } from '@/data'
import type { Complexity } from '@/data'
import {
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

// =============================================================================
// HOME PAGE
// =============================================================================

export function HomePage() {
  const navigate = useNavigate()
  const location = useLocation()

  const {
    recentPlots,
    fetchRecentPlots,
    deletePlot,
    duplicatePlot,
    completePlot,
    archivePlot,
  } = usePlotLibraryStore()

  // Check if coming from templates
  const templateName = location.state?.templateName as string | undefined

  const [value, setValue] = useState(templateName ? `Create a ${templateName}` : '')
  const [complexity, setComplexity] = useState<Complexity>('auto')
  const [expandedIntent, setExpandedIntent] = useState<string | null>(null)
  const [isFocused, setIsFocused] = useState(false)
  const [isVisible, setIsVisible] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const tagline = useMemo(() => TAGLINES[Math.floor(Math.random() * TAGLINES.length)], [])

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
              What do you want to plot?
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

            {/* Intent category pills */}
            <div className="mt-4">
              <div className="flex flex-wrap justify-center gap-1.5">
                {CATEGORIES.map((cat) => {
                  const Icon = cat.icon
                  const isExpanded = expandedIntent === cat.value
                  return (
                    <button
                      key={cat.value}
                      onClick={() => {
                        if (isExpanded) {
                          setExpandedIntent(null)
                        } else {
                          setExpandedIntent(cat.value)
                        }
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
                <div className="mt-3 border border-border rounded-xl bg-card overflow-hidden animate-in">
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
