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
  Search,
  Plane,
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
