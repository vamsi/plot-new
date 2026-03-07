// =============================================================================
// TEMPLATES — 8 categories, 32 templates
// =============================================================================

import {
  Briefcase,
  Megaphone,
  Package,
  Palette,
  GraduationCap,
  PartyPopper,
  Plane,
  Heart,
  Filter,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface TemplateCategory {
  id: string
  label: string
  icon: LucideIcon
}

export interface Template {
  id: string
  name: string
  description: string
  category: string
  popular?: boolean
  prompt?: string
  useCase?: string
}

export const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  { id: 'all', label: 'All', icon: Filter },
  { id: 'work', label: 'Work', icon: Briefcase },
  { id: 'marketing', label: 'Marketing', icon: Megaphone },
  { id: 'product', label: 'Product', icon: Package },
  { id: 'creative', label: 'Creative', icon: Palette },
  { id: 'learning', label: 'Learning', icon: GraduationCap },
  { id: 'events', label: 'Events', icon: PartyPopper },
  { id: 'travel', label: 'Travel', icon: Plane },
  { id: 'life', label: 'Life', icon: Heart },
]

export const TEMPLATES: Template[] = [
  // Work
  { id: 'w1', name: 'Employee Onboarding Program', description: 'Structure the first 90 days for new hires', category: 'work', popular: true, prompt: 'Plan a 90-day employee onboarding program for a growing SaaS team. Include role-specific milestones, manager check-ins, enablement materials, and handoffs across HR, IT, and team leads.' },
  { id: 'w2', name: 'Quarterly OKRs', description: 'Set and track objectives and key results', category: 'work', popular: true, prompt: 'Plan a quarterly OKR workflow for a cross-functional product team. Include planning sessions, owner alignment, weekly check-ins, risk reviews, and end-of-quarter readouts.' },
  { id: 'w3', name: 'Vendor Evaluation', description: 'Compare vendors with scoring and TCO analysis', category: 'work', prompt: 'Plan a vendor evaluation process with requirements gathering, scoring criteria, stakeholder reviews, total cost analysis, and final recommendation.' },
  { id: 'w4', name: 'Incident Response Process', description: 'Runbooks, on-call rotation, and post-mortems', category: 'work', prompt: 'Create an incident response workflow with severity levels, on-call responsibilities, communication templates, incident review, and post-mortem follow-up.' },

  // Marketing
  { id: 'mk1', name: 'Content Calendar', description: 'Plan and schedule blog and email content', category: 'marketing', popular: true, prompt: 'Plan a 12-week content calendar for a B2B SaaS team. Include blog posts, lifecycle emails, review deadlines, distribution, and weekly publishing cadence.', useCase: 'growth-campaign' },
  { id: 'mk2', name: 'Product Launch Campaign', description: 'Coordinate a cross-channel product launch', category: 'marketing', popular: true, prompt: 'Plan an 8-week cross-channel product launch campaign. Include messaging, landing page tasks, email, paid media, social, sales enablement, launch-day execution, and stakeholder updates.', useCase: 'product-launch' },
  { id: 'mk3', name: 'SEO Strategy', description: 'Improve organic rankings with a structured plan', category: 'marketing', prompt: 'Build a 90-day SEO strategy with keyword research, content briefs, technical fixes, reporting, and owner handoffs.' },
  { id: 'mk4', name: 'Newsletter Growth', description: 'Grow your email list with a 90-day growth plan', category: 'marketing', prompt: 'Plan a 90-day newsletter growth campaign with lead magnets, landing pages, referral loops, weekly experiments, and reporting checkpoints.', useCase: 'growth-campaign' },

  // Product
  { id: 'pr1', name: 'MVP Launch', description: 'Ship your first version with a clear roadmap', category: 'product', popular: true, prompt: 'Plan an 8-week MVP launch for a SaaS product. Break the work into milestones, engineering tasks, QA, launch readiness, and team checkpoints.', useCase: 'mvp-build' },
  { id: 'pr2', name: 'Feature Roadmap', description: 'Prioritize and plan features across sprints', category: 'product', popular: true, prompt: 'Plan a feature roadmap for the next quarter with priorities, dependencies, sprint milestones, design handoffs, and launch sequencing.', useCase: 'mvp-build' },
  { id: 'pr3', name: 'Beta Program', description: 'Coordinate beta releases and user feedback loops', category: 'product', prompt: 'Create a beta program plan with participant recruitment, release milestones, feedback collection, triage, and launch decision checkpoints.', useCase: 'product-launch' },
  { id: 'pr4', name: 'Migration Plan', description: 'Migrate systems with zero downtime', category: 'product', prompt: 'Plan a zero-downtime migration with readiness checks, dependencies, rollback plan, communication milestones, and post-migration validation.', useCase: 'mvp-build' },

  // Creative
  { id: 'cr1', name: 'Podcast Launch', description: 'Plan a podcast from concept to distribution', category: 'creative', popular: true, prompt: 'Plan a podcast launch from concept to distribution. Include episode prep, guest outreach, production schedule, assets, and launch promotion.', useCase: 'growth-campaign' },
  { id: 'cr2', name: 'Online Course', description: 'Build a course with modules, lessons, and launch strategy', category: 'creative', prompt: 'Plan an online course production workflow with curriculum design, lesson creation, platform setup, launch assets, and feedback loops.' },
  { id: 'cr3', name: 'Book Project', description: 'Write and publish a book from outline to launch', category: 'creative', prompt: 'Plan a book project from outline to publication. Include writing milestones, editing, launch assets, and promotion.' },
  { id: 'cr4', name: 'Design System', description: 'Build a component library with guidelines and documentation', category: 'creative', prompt: 'Plan a design system rollout with audit, prioritization, component buildout, documentation, governance, and adoption milestones.', useCase: 'client-delivery' },

  // Learning
  { id: 'ln1', name: 'Programming Language', description: 'Learn a new language with projects and milestones', category: 'learning', prompt: 'Create a structured learning plan for a new programming language with weekly goals, projects, review sessions, and progress checkpoints.' },
  { id: 'ln2', name: 'Certification Prep', description: 'Study plan for AWS, PMP, or any certification', category: 'learning', popular: true, prompt: 'Plan certification prep with weekly study goals, mock exams, review checkpoints, and buffer weeks before the exam.' },
  { id: 'ln3', name: 'Career Pivot', description: 'Structured plan for transitioning to a new field', category: 'learning', prompt: 'Create a career pivot plan with skill gaps, portfolio work, networking milestones, applications, and review points.' },
  { id: 'ln4', name: 'Tool Comparison', description: 'Compare tools with weighted criteria and scoring', category: 'learning', prompt: 'Build a tool comparison workflow with requirements, weighted scoring, stakeholder interviews, trial plan, and recommendation.' },

  // Events
  { id: 'ev1', name: 'Product Launch Event', description: 'Plan a launch event with venue, demos, and logistics', category: 'events', popular: true, prompt: 'Plan a product launch event with venue, live demo, run-of-show, guest communications, logistics, and follow-up.', useCase: 'product-launch' },
  { id: 'ev2', name: 'Conference', description: 'Organize a multi-track conference with sponsors and speakers', category: 'events', prompt: 'Create a conference plan with speakers, sponsors, production, event marketing, and day-of operations.' },
  { id: 'ev3', name: 'Team Offsite', description: 'Plan travel, workshops, and activities for your team', category: 'events', prompt: 'Plan a team offsite with travel coordination, agenda, workshops, owner handoffs, and logistics.' },
  { id: 'ev4', name: 'Hackathon', description: 'Organize a hackathon with sponsors, judges, and prizes', category: 'events', prompt: 'Plan a hackathon with sponsor outreach, participant experience, judging, communications, and operations.' },

  // Travel
  { id: 'tr1', name: 'International Trip', description: 'Full itinerary with flights, hotels, and daily plans', category: 'travel', popular: true, prompt: 'Plan an international trip with flights, accommodations, day-by-day itinerary, budget, and logistics.' },
  { id: 'tr2', name: 'Road Trip', description: 'Route, stops, accommodations, and driving schedule', category: 'travel', prompt: 'Plan a road trip with route, driving schedule, stops, lodging, and contingency items.' },
  { id: 'tr3', name: 'Family Vacation', description: 'Kid-friendly activities, resorts, and logistics', category: 'travel', prompt: 'Plan a family vacation with travel logistics, accommodations, kid-friendly activities, and budget.' },
  { id: 'tr4', name: 'Backpacking Trip', description: 'Visas, hostels, routes, and budget for multi-country travel', category: 'travel', prompt: 'Plan a multi-country backpacking trip with visas, hostels, routes, budget, and weekly logistics.' },

  // Life
  { id: 'lf1', name: 'Fitness Plan', description: 'Training schedule with workouts and nutrition', category: 'life', popular: true, prompt: 'Create a fitness plan with training schedule, progress milestones, nutrition habits, and review checkpoints.' },
  { id: 'lf2', name: 'Home Office Setup', description: 'Equipment research, ergonomic layout, and budget', category: 'life', prompt: 'Plan a home office setup with equipment research, budget, ordering, and workspace layout.' },
  { id: 'lf3', name: 'Side Project Plan', description: 'Balance a full-time job with building something new', category: 'life', prompt: 'Plan a side project workflow that fits around a full-time job, with milestones, weekly scope, and launch prep.', useCase: 'mvp-build' },
  { id: 'lf4', name: 'Cross-Country Move', description: 'Job search, housing, moving logistics, and setup', category: 'life', prompt: 'Plan a cross-country move with housing, logistics, budget, timing, and first-week setup.' },
]

export function getTemplateById(id?: string | null): Template | undefined {
  if (!id) return undefined
  return TEMPLATES.find((template) => template.id === id)
}
