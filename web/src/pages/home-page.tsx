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
import {
  FileText,
  Calendar,
  MoreHorizontal,
  Copy,
  Trash2,
  CheckCircle2,
  Archive,
  ArrowRight,
  Hammer,
  Rocket,
  Megaphone,
  ArrowRightLeft,
  Map,
  Settings,
  PartyPopper,
  Palette,
  GraduationCap,
  Heart,
  X,
} from 'lucide-react'

// =============================================================================
// CONFIGURATION
// =============================================================================

const COMPLEXITY_OPTIONS = [
  { value: 'auto', label: 'Auto', tasks: null },
  { value: 'simple', label: 'Simple', tasks: 8 },
  { value: 'medium', label: 'Medium', tasks: 20 },
  { value: 'complex', label: 'Complex', tasks: 45 },
] as const

const INTENT_CATEGORIES = [
  {
    value: 'build',
    label: 'Build',
    icon: Hammer,
    examples: [
      "Plan to build an MVP for a food delivery app with 2 devs in 8 weeks",
      "Plan the development of a customer portal with SSO, billing, and analytics",
      "Plan to rebuild our marketing site from WordPress to Next.js by end of Q2",
      "Plan the build of a design system across 3 teams with tokens, components, and docs",
      "Plan a mobile app build from wireframes to App Store submission in 12 weeks",
    ],
  },
  {
    value: 'launch',
    label: 'Launch',
    icon: Rocket,
    examples: [
      "Plan a Product Hunt launch for our SaaS tool in 6 weeks with PR and outreach",
      "Plan the launch of a new pricing tier with migration path for 2,000 existing users",
      "Plan a company rebrand launch across website, social, email, and sales collateral",
      "Plan to take an open-source project public with docs, examples, and community setup",
      "Plan a beta launch with 50 early users, feedback loops, and iteration cycles",
    ],
  },
  {
    value: 'campaign',
    label: 'Campaign',
    icon: Megaphone,
    examples: [
      "Plan a 90-day content marketing campaign leading up to our Series A announcement",
      "Plan a Black Friday campaign across email, paid ads, and social for an e-commerce store",
      "Plan a developer advocacy campaign to grow our Discord community from 500 to 5,000",
      "Plan a product-led growth campaign with referral incentives and activation emails",
      "Plan a nonprofit awareness campaign across 3 cities with events and digital outreach",
    ],
  },
  {
    value: 'pipeline',
    label: 'Pipeline',
    icon: ArrowRightLeft,
    examples: [
      "Plan a sales pipeline from cold outreach to closed-won for a B2B SaaS team of 4",
      "Plan a hiring pipeline to fill 10 engineering roles in Q2 with sourcing and interviews",
      "Plan a content pipeline from ideation to publish with 3 writers and weekly cadence",
      "Plan a customer support escalation pipeline with tiers, SLAs, and handoff points",
      "Plan a deal flow pipeline for a seed-stage fund reviewing 50+ startups per month",
    ],
  },
  {
    value: 'roadmap',
    label: 'Roadmap',
    icon: Map,
    examples: [
      "Plan a Q3 product roadmap for a team of 3 engineers and 1 designer with sprint cycles",
      "Plan a 12-month migration roadmap from monolith to microservices for a 15-person team",
      "Plan a go-to-market roadmap for expanding into APAC with localization and partnerships",
      "Plan a data infrastructure roadmap from warehouse setup to self-serve dashboards",
      "Plan a platform roadmap to support 10x user growth with infra, API, and scaling milestones",
    ],
  },
  {
    value: 'ops',
    label: 'Ops',
    icon: Settings,
    examples: [
      "Plan a sprint process for a team of 8 with planning, standups, retros, and tooling",
      "Plan an incident response process with runbooks, on-call rotation, and post-mortems",
      "Plan a vendor evaluation and procurement process for selecting a new CRM",
      "Plan an employee onboarding program covering first 90 days across 4 departments",
      "Plan a monthly financial close process for a startup with AR, AP, and reporting",
    ],
  },
  {
    value: 'event',
    label: 'Event',
    icon: PartyPopper,
    examples: [
      "Plan a 500-person developer conference with venue, speakers, sponsors, and logistics",
      "Plan a 3-day company offsite for 50 people in a new city with travel and activities",
      "Plan a hackathon with sponsors, judges, prizes, and a 48-hour schedule",
      "Plan a product launch event with press invites, live demo, and after-party",
      "Plan a multi-city meetup series across 5 cities over 3 months with local hosts",
    ],
  },
  {
    value: 'create',
    label: 'Create',
    icon: Palette,
    examples: [
      "Plan the production of a 10-episode podcast series from concept to distribution",
      "Plan an online course with 8 modules, assignments, and a launch marketing strategy",
      "Plan the writing and publishing of a technical ebook in 6 weeks with editing and design",
      "Plan a brand video production from creative brief to final cut with a 4-person crew",
      "Plan a YouTube channel launch with 12 videos, thumbnails, SEO, and upload schedule",
    ],
  },
  {
    value: 'learn',
    label: 'Learn',
    icon: GraduationCap,
    examples: [
      "Plan a 12-week study plan to learn Rust with projects, exercises, and milestones",
      "Plan my AWS Solutions Architect certification prep with study blocks and practice exams",
      "Plan a 30-day crash course in product management with readings, case studies, and a capstone",
      "Plan a machine learning portfolio build with 5 projects over 3 months",
      "Plan a 6-month journey to learn piano from beginner to playing full songs",
    ],
  },
  {
    value: 'personal',
    label: 'Personal',
    icon: Heart,
    examples: [
      "Plan a 2-week trip to Japan with flights, hotels, daily itineraries, and budget",
      "Plan a 16-week half marathon training program starting from zero running base",
      "Plan a kitchen renovation from design and permits to contractor work and finishing",
      "Plan a move to a new city covering job search, apartment hunting, and logistics",
      "Plan a wedding for 120 guests over 8 months with venue, vendors, and timeline",
    ],
  },
] as const

type Complexity = typeof COMPLEXITY_OPTIONS[number]['value']
type Intent = 'auto' | typeof INTENT_CATEGORIES[number]['value']

const TAGLINES = [
  "Describe any goal. Get a complete execution plan with everything you need.",
  "From idea to execution in 60 seconds \u2014 tasks, timelines, and ready-to-use artifacts.",
  "Tell us what you're building. Get a plot, a timeline, and all the artifacts to execute it.",
  "One goal in. A full execution kit out \u2014 tasks, docs, spreadsheets, and emails.",
  "Skip the blank page. Describe your goal and get everything you need to make it happen.",
  "Not a to-do list. An AI execution engine that plots everything you need.",
  "Your AI project partner. Describe any goal \u2014 get a complete plot with real deliverables.",
  "From \u201CI want to...\u201D to a structured plot with artifacts in seconds.",
  "Describe it. We'll plot it, build the artifacts, and help you execute it.",
  "The fastest way from idea to execution \u2014 plots, timelines, and ready-to-use content.",
] as const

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
  const [intent, setIntent] = useState<Intent>('auto')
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
          intent,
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
    if (plot) navigate(`/plots/${plot.id}`)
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
              What are you building?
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
                placeholder="Launch a product, plan a wedding, build an app, study for a certification..."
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
                {/* Auto pill */}
                <button
                  onClick={() => {
                    setIntent('auto')
                    setExpandedIntent(null)
                  }}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs transition-all duration-150',
                    'border',
                    intent === 'auto'
                      ? 'bg-foreground text-background border-foreground font-medium'
                      : 'bg-transparent text-muted-foreground border-border hover:border-border-hover hover:text-foreground'
                  )}
                >
                  <SparkIcon size={10} />
                  Auto
                </button>
                {/* Category pills */}
                {INTENT_CATEGORIES.map((cat) => {
                  const Icon = cat.icon
                  const isActive = intent === cat.value
                  const isExpanded = expandedIntent === cat.value
                  return (
                    <button
                      key={cat.value}
                      onClick={() => {
                        if (isExpanded) {
                          setExpandedIntent(null)
                        } else {
                          setExpandedIntent(cat.value)
                          setIntent(cat.value as Intent)
                        }
                      }}
                      className={cn(
                        'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs transition-all duration-150',
                        'border',
                        isActive || isExpanded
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
              const cat = INTENT_CATEGORIES.find(c => c.value === expandedIntent)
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
                          setIntent(cat.value as Intent)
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
                      onClick={() => navigate(`/plots/${plot.id}`)}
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
