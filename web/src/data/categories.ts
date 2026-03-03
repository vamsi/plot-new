// =============================================================================
// INTENT CATEGORIES — 9 UI categories mapping to 12 backend intents
// Backend intents remain unchanged, these map UI → backend
// =============================================================================

import {
  Hammer,
  Rocket,
  Map,
  PartyPopper,
  Palette,
  GraduationCap,
  Search,
  Plane,
  Heart,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface IntentCategory {
  value: string
  label: string
  icon: LucideIcon
  /** Backend intents this UI category maps to */
  backendIntents: string[]
  examples: string[]
}

export const CATEGORIES: IntentCategory[] = [
  {
    value: 'build',
    label: 'Build',
    icon: Hammer,
    backendIntents: ['build'],
    examples: [
      'I want to launch a coffee brand. I have the beans, I need everything else.',
      'Build a SaaS app with auth, Stripe billing, and onboarding in 10 weeks',
      'Take my side project from prototype to Product Hunt launch',
      'Redesign our company website and migrate from WordPress to Next.js',
      'Ship a mobile app for iOS and Android before summer',
    ],
  },
  {
    value: 'launch',
    label: 'Launch',
    icon: Rocket,
    backendIntents: ['launch', 'campaign'],
    examples: [
      '90-day content strategy for a B2B SaaS blog with topics, schedules, and email sequences',
      'Black Friday promotion across email, paid ads, and landing pages with discount tiers',
      'Grow our newsletter from 2,000 to 10,000 subscribers in 6 months',
      'Launch a company rebrand across website, email templates, and sales decks',
      'Run a crowdfunding campaign with a pre-launch waitlist, backer tiers, and PR outreach',
    ],
  },
  {
    value: 'plan',
    label: 'Plan',
    icon: Map,
    backendIntents: ['roadmap', 'pipeline'],
    examples: [
      'Q3 product roadmap for a team of 5 with sprint milestones and dependencies',
      'Hiring plan to fill 8 engineering roles with sourcing, screening, and offer stages',
      '12-month migration from monolith to microservices with team allocation and risk gates',
      'Design a sales pipeline from cold outreach to closed-won for a 4-person B2B team',
      "Map out a startup's first year from MVP to fundraising to first 5 hires",
    ],
  },
  {
    value: 'organize',
    label: 'Organize',
    icon: PartyPopper,
    backendIntents: ['event', 'ops'],
    examples: [
      'Plan a 500-person developer conference with sponsors, speakers, and a run-of-show',
      'Company offsite for 30 people: travel, workshops, dinners, and activities over 3 days',
      'Set up an employee onboarding program for the first 90 days across 4 departments',
      'Create a monthly financial close process with reconciliation, reporting, and sign-off steps',
      'Organize a product launch event for 200 guests with venue, catering, and demo stations',
    ],
  },
  {
    value: 'create',
    label: 'Create',
    icon: Palette,
    backendIntents: ['create'],
    examples: [
      'Write and self-publish a nonfiction book from outline to Amazon listing',
      '12-episode podcast season: concept, guest outreach, recording schedule, and distribution',
      'Build an online course with 8 modules, video lessons, and a launch strategy',
      'Create a company-wide design system with components, guidelines, and documentation',
      'Produce a short film from script to post-production in 3 months',
    ],
  },
  {
    value: 'learn',
    label: 'Learn',
    icon: GraduationCap,
    backendIntents: ['learn'],
    examples: [
      'Learn Python well enough to automate my job in 8 weeks',
      'Study plan for the AWS Solutions Architect certification',
      'Go from zero to conversational in Spanish in 6 months',
      'Build a data science portfolio with 5 end-to-end projects over 3 months',
      'Learn product management in 30 days with readings, frameworks, and a capstone project',
    ],
  },
  {
    value: 'research',
    label: 'Research',
    icon: Search,
    backendIntents: ['research'],
    examples: [
      'Compare Notion vs Linear vs Asana for our 15-person remote team',
      'Evaluate AWS vs GCP vs Azure for our SaaS migration with TCO analysis',
      'Research the best CRM for a 20-person startup with scoring matrix',
      'Pros and cons of React vs Vue vs Svelte for our next frontend project',
      'Should we build or buy an analytics platform? Full cost-benefit analysis',
    ],
  },
  {
    value: 'travel',
    label: 'Travel',
    icon: Plane,
    backendIntents: ['travel'],
    examples: [
      '2-week Japan trip: flights, rail pass, daily itineraries, budget, and restaurant picks',
      '10-day road trip from LA to NYC with stops, hotels, and driving schedule',
      'Family vacation to Costa Rica with kid-friendly activities, resorts, and logistics',
      '3-week backpacking trip through Southeast Asia with visas, hostels, routes, and budget',
      'Weekend in Barcelona: flights, Airbnb, restaurants, day trips, and packing list',
    ],
  },
  {
    value: 'live',
    label: 'Live',
    icon: Heart,
    backendIntents: ['personal'],
    examples: [
      'Train for a half marathon in 16 weeks with running schedule and nutrition plan',
      'Plan a cross-country move: job search, housing, moving logistics, and first-month setup',
      'Create a personal finance plan to save for a down payment in 2 years',
      'Build a daily routine that balances a full-time job with a side project',
      'Set up a home office: equipment research, ergonomic layout, and budget',
    ],
  },
] as const
