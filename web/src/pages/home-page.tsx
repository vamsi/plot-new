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
  Search,
  Plane,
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
      "Build an MVP for a fitness app — wireframes, dev sprints, testing, and App Store submission",
      "Build a customer portal with SSO, billing dashboards, and onboarding flow in 10 weeks",
      "Build an e-commerce store from scratch — product catalog, checkout, payments, and launch",
      "Build a SaaS analytics dashboard with auth, Stripe billing, and user onboarding",
      "Build an internal HR tool for leave requests, approvals, and reporting across 3 departments",
    ],
  },
  {
    value: 'launch',
    label: 'Launch',
    icon: Rocket,
    examples: [
      "Launch a SaaS product on Product Hunt — teaser campaign, press kit, and launch day schedule",
      "Launch a new coffee brand — packaging, online store, social presence, and first 100 orders",
      "Launch a mobile app from beta to the App Store with screenshots, ASO, and influencer outreach",
      "Launch a company rebrand across website, social media, email templates, and sales decks",
      "Launch an open-source library with docs, starter examples, and community Discord setup",
    ],
  },
  {
    value: 'campaign',
    label: 'Campaign',
    icon: Megaphone,
    examples: [
      "Run a 90-day content marketing campaign — blog posts, social calendar, email sequences, and ads",
      "Run a Black Friday campaign with email sequences, ad creatives, landing pages, and discount tiers",
      "Run a crowdfunding campaign — pre-launch waitlist, backer tiers, stretch goals, and PR outreach",
      "Run a developer advocacy campaign to grow a Discord community from 500 to 5,000 members",
      "Run a nonprofit fundraising campaign across 3 cities with events, email, and social media",
    ],
  },
  {
    value: 'pipeline',
    label: 'Pipeline',
    icon: ArrowRightLeft,
    examples: [
      "Design a sales pipeline from cold outreach to closed-won for a 4-person B2B team",
      "Design a hiring pipeline to fill 10 engineering roles — sourcing, screening, and offer stages",
      "Design a content pipeline from ideation to publish with 3 writers and a weekly review cadence",
      "Design a customer onboarding pipeline from signup to first value milestone to renewal",
      "Design a deal flow pipeline for a seed-stage VC reviewing 50+ startups per month",
    ],
  },
  {
    value: 'roadmap',
    label: 'Roadmap',
    icon: Map,
    examples: [
      "Map out a Q3 product roadmap for 3 engineers and 1 designer with sprint-level milestones",
      "Map out a 12-month migration from monolith to microservices with team allocation and dependencies",
      "Map out a go-to-market strategy for expanding into Europe — localization, partners, and compliance",
      "Map out a startup's first year — MVP, fundraising, first 5 hires, and revenue milestones",
      "Map out a data platform roadmap from warehouse setup to self-serve analytics dashboards",
    ],
  },
  {
    value: 'ops',
    label: 'Ops',
    icon: Settings,
    examples: [
      "Set up sprint rituals for a team of 8 — planning, dailies, retros, and demo day process",
      "Create an incident response process with runbooks, on-call schedules, and post-mortem templates",
      "Design an employee onboarding program covering the first 90 days across 4 departments",
      "Build a vendor evaluation process for selecting a new CRM — criteria, demos, and scoring",
      "Create a monthly financial close process with reconciliation, reporting, and sign-off steps",
    ],
  },
  {
    value: 'event',
    label: 'Event',
    icon: PartyPopper,
    examples: [
      "Organize a 500-person developer conference — venue, speakers, sponsors, and run-of-show",
      "Organize a destination wedding for 120 guests — venue, travel, vendors, and day-of timeline",
      "Organize a 3-day company offsite with travel logistics, workshops, and evening activities",
      "Organize a charity gala for 200 guests — sponsorships, auction, entertainment, and volunteers",
      "Organize a hackathon for 100 participants with sponsors, judges, mentors, and 48-hour schedule",
    ],
  },
  {
    value: 'create',
    label: 'Create',
    icon: Palette,
    examples: [
      "Produce a 10-episode podcast — concept, guest outreach, recording schedule, and distribution plan",
      "Create an online course with 8 modules, video lessons, quizzes, and a launch strategy",
      "Write and self-publish a nonfiction book — outline, writing sprints, editing, cover design, and launch",
      "Launch a YouTube channel with 12 videos, scripts, thumbnails, SEO, and an upload calendar",
      "Produce a short film — script, casting, location scouting, 3-day shoot, and post-production",
    ],
  },
  {
    value: 'learn',
    label: 'Learn',
    icon: GraduationCap,
    examples: [
      "Learn Rust in 12 weeks with hands-on projects, exercises, and weekly milestones",
      "Prepare for the AWS Solutions Architect exam — study plan, hands-on labs, and practice tests",
      "Learn product management in 30 days — readings, frameworks, case studies, and a capstone project",
      "Build a data science portfolio with 5 end-to-end projects over 3 months",
      "Learn guitar from scratch — 6 months from open chords to playing full songs",
    ],
  },
  {
    value: 'research',
    label: 'Research',
    icon: Search,
    examples: [
      "Compare 5 CRM tools for a 20-person startup — features, pricing, integrations, and recommendation",
      "Evaluate React vs Vue vs Svelte for our next frontend project with scoring matrix",
      "Research the best project management tools for a remote engineering team of 15",
      "Pros and cons of buying vs renting in Austin — costs, lifestyle, and 5-year financial comparison",
      "Evaluate 3 cloud providers for our SaaS migration — AWS vs GCP vs Azure with TCO analysis",
    ],
  },
  {
    value: 'travel',
    label: 'Travel',
    icon: Plane,
    examples: [
      "Plan a 2-week trip to Japan — flights, JR Pass, daily itineraries, and budget tracker",
      "Plan a 10-day road trip from LA to NYC with stops, hotels, and driving schedule",
      "Plan a week in Barcelona — flights, Airbnb, restaurants, day trips, and packing list",
      "Plan a family vacation to Costa Rica — kid-friendly activities, resorts, and travel logistics",
      "Plan a 3-week backpacking trip through Southeast Asia — visas, hostels, routes, and budget",
    ],
  },
  {
    value: 'personal',
    label: 'Personal',
    icon: Heart,
    examples: [
      "Train for a half marathon in 16 weeks — running schedule, cross-training, and nutrition plan",
      "Renovate a bathroom — design, permits, contractor schedule, materials list, and budget breakdown",
      "Plan a cross-country move — job search, apartment hunting, moving logistics, and first-month setup",
      "Plan a wedding for 150 guests — venue, caterers, flowers, music, budget, and 8-month timeline",
      "Create a weekly meal prep plan with recipes, grocery list, and nutrition tracker",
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
