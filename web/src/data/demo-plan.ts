// =============================================================================
// DEMO PLAN DATA
// For development and testing - will be replaced by API data
// =============================================================================

import type { Card } from '@/types'

// -----------------------------------------------------------------------------
// PHASES
// -----------------------------------------------------------------------------

export interface Phase {
  id: string
  name: string
  color: string
  weeks: string
  progress: number
}

export const DEMO_PHASES: Phase[] = [
  { id: 'foundation', name: 'Foundation', color: '#3B82F6', weeks: 'Month 12-10', progress: 85 },
  { id: 'vendors', name: 'Core Vendors', color: '#8B5CF6', weeks: 'Month 9-7', progress: 20 },
  { id: 'details', name: 'Design & Details', color: '#EC4899', weeks: 'Month 6-4', progress: 0 },
  { id: 'logistics', name: 'Logistics', color: '#14B8A6', weeks: 'Month 3-2', progress: 0 },
  { id: 'sprint', name: 'Final Sprint', color: '#F59E0B', weeks: 'Last Month', progress: 0 },
  { id: 'weekof', name: 'Week Of', color: '#22C55E', weeks: 'Final Week', progress: 0 },
]

// -----------------------------------------------------------------------------
// TEAM MEMBERS (for assignee data)
// -----------------------------------------------------------------------------

export interface TeamMember {
  id: string
  name: string
  initials: string
  color: string
}

export const TEAM_MEMBERS: TeamMember[] = [
  { id: '1', name: 'Sarah Chen', initials: 'SC', color: 'from-blue-400 to-blue-600' },
  { id: '2', name: 'Mike Johnson', initials: 'MJ', color: 'from-green-400 to-green-600' },
  { id: '3', name: 'Emily Davis', initials: 'ED', color: 'from-purple-400 to-purple-600' },
  { id: '4', name: 'Alex Kim', initials: 'AK', color: 'from-amber-400 to-orange-500' },
]

// -----------------------------------------------------------------------------
// HELPER: Generate dates relative to today
// -----------------------------------------------------------------------------

function daysFromNow(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString().split('T')[0]
}

// -----------------------------------------------------------------------------
// CARDS / TASKS
// Each card has:
// - start_day: day offset from plan start (for timeline)
// - end_day: day offset from plan end (for timeline)
// - due_date: actual calendar date
// - budget: cost in dollars (not days!)
// - assigned_to_id: references TEAM_MEMBERS
// -----------------------------------------------------------------------------

export const DEMO_CARDS: Card[] = [
  {
    id: '1',
    title: 'Set total wedding budget & allocations',
    phase: 'foundation',
    status: 'done',
    priority: 'high',
    order: 0,
    start_day: 0,
    end_day: 3,
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '1', // Sarah Chen
    dependency_ids: [],
    created_at: daysFromNow(-30),
    updated_at: daysFromNow(-25),
    due_date: daysFromNow(-20),
  },
  {
    id: '2',
    title: 'Define wedding vision & style',
    phase: 'foundation',
    status: 'done',
    priority: 'high',
    order: 1,
    start_day: 3,
    end_day: 10,
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '1', // Sarah Chen
    dependency_ids: ['1'],
    created_at: daysFromNow(-28),
    updated_at: daysFromNow(-18),
    due_date: daysFromNow(-15),
  },
  {
    id: '3',
    title: 'Research & tour Napa Valley venues',
    phase: 'foundation',
    status: 'done',
    priority: 'high',
    order: 2,
    start_day: 10,
    end_day: 24,
    budget: 500, // Travel/research expenses
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '2', // Mike Johnson
    dependency_ids: ['2'],
    created_at: daysFromNow(-25),
    updated_at: daysFromNow(-10),
    due_date: daysFromNow(-7),
  },
  {
    id: '4',
    title: 'Book venue (12+ months in advance)',
    phase: 'foundation',
    status: 'in_progress',
    priority: 'critical',
    order: 3,
    start_day: 24,
    end_day: 31,
    budget: 18500, // Venue deposit
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '1', // Sarah Chen
    dependency_ids: ['3'],
    created_at: daysFromNow(-20),
    updated_at: daysFromNow(-2),
    due_date: daysFromNow(3),
  },
  {
    id: '5',
    title: 'Create guest list - 150 target',
    phase: 'foundation',
    status: 'in_progress',
    priority: 'high',
    order: 4,
    start_day: 5,
    end_day: 35,
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '3', // Emily Davis
    dependency_ids: ['1'],
    created_at: daysFromNow(-18),
    updated_at: daysFromNow(-1),
    due_date: daysFromNow(5),
  },
  {
    id: '6',
    title: 'Choose wedding date',
    phase: 'foundation',
    status: 'done',
    priority: 'critical',
    order: 5,
    start_day: 20,
    end_day: 27,
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '1', // Sarah Chen
    dependency_ids: ['3'],
    created_at: daysFromNow(-22),
    updated_at: daysFromNow(-5),
    due_date: daysFromNow(-3),
  },
  {
    id: '7',
    title: 'Start wedding website',
    phase: 'foundation',
    status: 'todo',
    priority: 'medium',
    order: 6,
    start_day: 35,
    end_day: 42,
    budget: 200, // Domain + hosting
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '4', // Alex Kim
    dependency_ids: ['6'],
    created_at: daysFromNow(-15),
    updated_at: daysFromNow(-15),
    due_date: daysFromNow(10),
  },
  {
    id: '8',
    title: 'Book photographer + videographer',
    phase: 'vendors',
    status: 'todo',
    priority: 'high',
    order: 0,
    start_day: 35,
    end_day: 49,
    budget: 6000, // Photography package
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '2', // Mike Johnson
    dependency_ids: ['4'],
    created_at: daysFromNow(-10),
    updated_at: daysFromNow(-10),
    due_date: daysFromNow(14),
  },
  {
    id: '9',
    title: 'Book caterer',
    phase: 'vendors',
    status: 'todo',
    priority: 'high',
    order: 1,
    start_day: 42,
    end_day: 56,
    budget: 12000, // Catering deposit
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '3', // Emily Davis
    dependency_ids: ['4'],
    created_at: daysFromNow(-10),
    updated_at: daysFromNow(-10),
    due_date: daysFromNow(18),
  },
  {
    id: '10',
    title: 'Book band or DJ',
    phase: 'vendors',
    status: 'todo',
    priority: 'medium',
    order: 2,
    start_day: 49,
    end_day: 63,
    budget: 3500, // Entertainment
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    // No assignee yet - unassigned task
    dependency_ids: ['4'],
    created_at: daysFromNow(-10),
    updated_at: daysFromNow(-10),
    due_date: daysFromNow(25),
  },
  {
    id: '11',
    title: 'Hire florist',
    phase: 'details',
    status: 'todo',
    priority: 'medium',
    order: 0,
    start_day: 63,
    end_day: 77,
    budget: 4000, // Floral arrangements
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '3', // Emily Davis
    dependency_ids: ['4'],
    created_at: daysFromNow(-5),
    updated_at: daysFromNow(-5),
    due_date: daysFromNow(35),
  },
  {
    id: '12',
    title: 'Order invitations',
    phase: 'details',
    status: 'todo',
    priority: 'high',
    order: 1,
    start_day: 70,
    end_day: 84,
    budget: 800, // Printing + postage
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '4', // Alex Kim
    dependency_ids: ['5'],
    created_at: daysFromNow(-5),
    updated_at: daysFromNow(-5),
    due_date: daysFromNow(42),
  },
  {
    id: '13',
    title: 'Book officiant',
    phase: 'vendors',
    status: 'blocked',
    priority: 'high',
    order: 3,
    start_day: 35,
    end_day: 42,
    budget: 500, // Officiant fee
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    // Blocked - no assignee yet
    dependency_ids: ['6'],
    created_at: daysFromNow(-8),
    updated_at: daysFromNow(-1),
    due_date: daysFromNow(7),
  },
  {
    id: '14',
    title: 'Plan honeymoon',
    phase: 'logistics',
    status: 'todo',
    priority: 'low',
    order: 0,
    start_day: 84,
    end_day: 98,
    budget: 5000, // Travel budget
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '2', // Mike Johnson
    dependency_ids: [],
    created_at: daysFromNow(-3),
    updated_at: daysFromNow(-3),
    due_date: daysFromNow(50),
  },
  {
    id: '15',
    title: 'Arrange transportation',
    phase: 'logistics',
    status: 'todo',
    priority: 'medium',
    order: 1,
    start_day: 91,
    end_day: 105,
    budget: 1200, // Limo/shuttle rental
    ai_generated: true,
    ai_suggestions: {},
    tags: [],
    plan_id: '1',
    assigned_to_id: '4', // Alex Kim
    dependency_ids: ['4'],
    created_at: daysFromNow(-3),
    updated_at: daysFromNow(-3),
    due_date: daysFromNow(55),
  },
]

// -----------------------------------------------------------------------------
// BUDGET
// -----------------------------------------------------------------------------

export interface BudgetItem {
  category: string
  amount: number
  color: string
}

export const DEMO_BUDGET_ITEMS: BudgetItem[] = [
  { category: 'Venue', amount: 18500, color: '#3B82F6' },
  { category: 'Catering', amount: 12000, color: '#8B5CF6' },
  { category: 'Photography', amount: 6000, color: '#EC4899' },
  { category: 'Flowers', amount: 4000, color: '#14B8A6' },
  { category: 'Music', amount: 3500, color: '#F59E0B' },
  { category: 'Other', amount: 6000, color: '#6B7280' },
]

export const DEMO_TOTAL_BUDGET = 50000

// -----------------------------------------------------------------------------
// RISKS
// -----------------------------------------------------------------------------

export interface Risk {
  id: string
  title: string
  severity: 'high' | 'medium' | 'low'
}

export const DEMO_RISKS: Risk[] = [
  { id: '1', title: 'Venue availability for October dates', severity: 'high' },
  { id: '2', title: 'Photographer booking window closing', severity: 'medium' },
  { id: '3', title: 'Wildfire season overlap', severity: 'low' },
]

// -----------------------------------------------------------------------------
// PLAN METADATA
// -----------------------------------------------------------------------------

export const DEMO_PLAN = {
  id: 'napa-wedding',
  name: 'Napa Valley Wedding',
  slug: 'napa-wedding',
  totalBudget: DEMO_TOTAL_BUDGET,
  phases: DEMO_PHASES,
  cards: DEMO_CARDS,
  budgetItems: DEMO_BUDGET_ITEMS,
  risks: DEMO_RISKS,
}
