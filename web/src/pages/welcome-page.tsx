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
import {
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

const TAGLINES = [
  "Describe any goal. Get a complete execution plan with everything you need.",
  "From idea to execution in 60 seconds \u2014 tasks, timelines, and ready-to-use artifacts.",
  "Tell us what you're building. Get a plan, a timeline, and all the artifacts to execute it.",
  "One goal in. A full execution kit out \u2014 tasks, docs, spreadsheets, and emails.",
  "Skip the blank page. Describe your goal and get everything you need to make it happen.",
  "Not a to-do list. An AI execution engine that generates everything you need.",
  "Your AI project partner. Describe any goal \u2014 get a complete plan with real deliverables.",
  "From \u201CI want to...\u201D to a structured plan with artifacts in seconds.",
  "Describe it. We'll plan it, build the artifacts, and help you execute it.",
  "The fastest way from idea to execution \u2014 plans, timelines, and ready-to-use content.",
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
              placeholder="Launch a product, plan a wedding, build an app, study for a certification..."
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
              {INTENT_CATEGORIES.map((cat) => {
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
            const cat = INTENT_CATEGORIES.find(c => c.value === expandedIntent)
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
