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
  { id: 'w1', name: 'Employee Onboarding Program', description: 'Structure the first 90 days for new hires', category: 'work', popular: true },
  { id: 'w2', name: 'Quarterly OKRs', description: 'Set and track objectives and key results', category: 'work', popular: true },
  { id: 'w3', name: 'Vendor Evaluation', description: 'Compare vendors with scoring and TCO analysis', category: 'work' },
  { id: 'w4', name: 'Incident Response Process', description: 'Runbooks, on-call rotation, and post-mortems', category: 'work' },

  // Marketing
  { id: 'mk1', name: 'Content Calendar', description: 'Plan and schedule blog and email content', category: 'marketing', popular: true },
  { id: 'mk2', name: 'Product Launch Campaign', description: 'Coordinate a cross-channel product launch', category: 'marketing', popular: true },
  { id: 'mk3', name: 'SEO Strategy', description: 'Improve organic rankings with a structured plan', category: 'marketing' },
  { id: 'mk4', name: 'Newsletter Growth', description: 'Grow your email list with a 90-day growth plan', category: 'marketing' },

  // Product
  { id: 'pr1', name: 'MVP Launch', description: 'Ship your first version with a clear roadmap', category: 'product', popular: true },
  { id: 'pr2', name: 'Feature Roadmap', description: 'Prioritize and plan features across sprints', category: 'product', popular: true },
  { id: 'pr3', name: 'Beta Program', description: 'Coordinate beta releases and user feedback loops', category: 'product' },
  { id: 'pr4', name: 'Migration Plan', description: 'Migrate systems with zero downtime', category: 'product' },

  // Creative
  { id: 'cr1', name: 'Podcast Launch', description: 'Plan a podcast from concept to distribution', category: 'creative', popular: true },
  { id: 'cr2', name: 'Online Course', description: 'Build a course with modules, lessons, and launch strategy', category: 'creative' },
  { id: 'cr3', name: 'Book Project', description: 'Write and publish a book from outline to launch', category: 'creative' },
  { id: 'cr4', name: 'Design System', description: 'Build a component library with guidelines and documentation', category: 'creative' },

  // Learning
  { id: 'ln1', name: 'Programming Language', description: 'Learn a new language with projects and milestones', category: 'learning' },
  { id: 'ln2', name: 'Certification Prep', description: 'Study plan for AWS, PMP, or any certification', category: 'learning', popular: true },
  { id: 'ln3', name: 'Career Pivot', description: 'Structured plan for transitioning to a new field', category: 'learning' },
  { id: 'ln4', name: 'Tool Comparison', description: 'Compare tools with weighted criteria and scoring', category: 'learning' },

  // Events
  { id: 'ev1', name: 'Product Launch Event', description: 'Plan a launch event with venue, demos, and logistics', category: 'events', popular: true },
  { id: 'ev2', name: 'Conference', description: 'Organize a multi-track conference with sponsors and speakers', category: 'events' },
  { id: 'ev3', name: 'Team Offsite', description: 'Plan travel, workshops, and activities for your team', category: 'events' },
  { id: 'ev4', name: 'Hackathon', description: 'Organize a hackathon with sponsors, judges, and prizes', category: 'events' },

  // Travel
  { id: 'tr1', name: 'International Trip', description: 'Full itinerary with flights, hotels, and daily plans', category: 'travel', popular: true },
  { id: 'tr2', name: 'Road Trip', description: 'Route, stops, accommodations, and driving schedule', category: 'travel' },
  { id: 'tr3', name: 'Family Vacation', description: 'Kid-friendly activities, resorts, and logistics', category: 'travel' },
  { id: 'tr4', name: 'Backpacking Trip', description: 'Visas, hostels, routes, and budget for multi-country travel', category: 'travel' },

  // Life
  { id: 'lf1', name: 'Fitness Plan', description: 'Training schedule with workouts and nutrition', category: 'life', popular: true },
  { id: 'lf2', name: 'Home Office Setup', description: 'Equipment research, ergonomic layout, and budget', category: 'life' },
  { id: 'lf3', name: 'Side Project Plan', description: 'Balance a full-time job with building something new', category: 'life' },
  { id: 'lf4', name: 'Cross-Country Move', description: 'Job search, housing, moving logistics, and setup', category: 'life' },
]
