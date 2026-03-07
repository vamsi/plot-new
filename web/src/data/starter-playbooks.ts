// =============================================================================
// STARTER PLAYBOOKS
// Focused entry points for the highest-value workflows in Plot
// =============================================================================

import {
  BriefcaseBusiness,
  Megaphone,
  Rocket,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

export interface StarterPlaybook {
  id: string
  label: string
  title: string
  description: string
  prompt: string
  outputs: readonly string[]
  audience: string
  icon: LucideIcon
  accent: string
  iconAccent: string
}

export interface StarterOutputOption {
  id: string
  label: string
  description: string
}

export const STARTER_PLAYBOOKS: StarterPlaybook[] = [
  {
    id: 'product-launch',
    label: 'Product Launch',
    title: 'Run a launch without losing the moving pieces',
    description: 'Milestones, launch-day checklist, asset briefs, and stakeholder updates in one workspace.',
    prompt: 'Plan an 8-week B2B SaaS product launch. Include milestones, owners, asset briefs, a launch-day checklist, stakeholder updates, and the dependencies between product, marketing, sales, and support.',
    outputs: ['Launch checklist', 'Asset briefs', 'Stakeholder updates'],
    audience: 'Best for product and growth teams coordinating a release.',
    icon: Rocket,
    accent: 'from-orange-200 via-amber-100 to-white dark:from-orange-500/15 dark:via-rose-500/10 dark:to-transparent',
    iconAccent: 'bg-white/80 text-orange-700 ring-1 ring-orange-200/80 dark:bg-background/80 dark:text-orange-200 dark:ring-white/10',
  },
  {
    id: 'mvp-build',
    label: 'MVP Build',
    title: 'Break an MVP into something a team can actually ship',
    description: 'Scope, sequencing, risks, and handoffs for the first release instead of a vague roadmap.',
    prompt: 'Plan an 8-week MVP build for a SaaS product. Break the work into milestones, dependencies, QA, launch prep, and weekly checkpoints so a small cross-functional team can ship on time.',
    outputs: ['Task breakdown', 'Timeline', 'Risk review'],
    audience: 'Best for founders and builders shipping fast with a small team.',
    icon: Wrench,
    accent: 'from-sky-200 via-cyan-100 to-white dark:from-sky-500/15 dark:via-blue-500/10 dark:to-transparent',
    iconAccent: 'bg-white/80 text-sky-700 ring-1 ring-sky-200/80 dark:bg-background/80 dark:text-sky-200 dark:ring-white/10',
  },
  {
    id: 'growth-campaign',
    label: 'Growth Campaign',
    title: 'Coordinate campaigns across channels, owners, and deadlines',
    description: 'Turn a campaign idea into a calendar, deliverables, approvals, and reporting cadence.',
    prompt: 'Plan a 6-week growth campaign for a SaaS launch. Include channel calendar, email and paid media deliverables, landing page tasks, approval checkpoints, reporting cadence, and owner handoffs.',
    outputs: ['Channel calendar', 'Deliverables', 'Reporting cadence'],
    audience: 'Best for growth, lifecycle, and content teams.',
    icon: Megaphone,
    accent: 'from-emerald-200 via-teal-100 to-white dark:from-emerald-500/15 dark:via-teal-500/10 dark:to-transparent',
    iconAccent: 'bg-white/80 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-background/80 dark:text-emerald-200 dark:ring-white/10',
  },
  {
    id: 'client-delivery',
    label: 'Client Delivery',
    title: 'Give clients a plan that feels managed from day one',
    description: 'Discovery, approvals, handoffs, and weekly updates packaged into a client-ready execution plan.',
    prompt: 'Plan a 10-week client delivery workflow for a website redesign. Include discovery, approvals, deliverables, weekly updates, dependencies, and handoffs from strategy through launch.',
    outputs: ['Client roadmap', 'Approval gates', 'Weekly updates'],
    audience: 'Best for agencies, consultants, and freelancers.',
    icon: BriefcaseBusiness,
    accent: 'from-violet-200 via-fuchsia-100 to-white dark:from-violet-500/15 dark:via-fuchsia-500/10 dark:to-transparent',
    iconAccent: 'bg-white/80 text-violet-700 ring-1 ring-violet-200/80 dark:bg-background/80 dark:text-violet-200 dark:ring-white/10',
  },
] as const

export const STARTER_OUTPUT_OPTIONS: StarterOutputOption[] = [
  {
    id: 'task-breakdown',
    label: 'Task breakdown',
    description: 'Start with scoped work, owners, and the critical path.',
  },
  {
    id: 'timeline',
    label: 'Timeline',
    description: 'Start with milestones, sequencing, and launch dates.',
  },
  {
    id: 'artifact-kit',
    label: 'Artifact kit',
    description: 'Start with briefs, docs, checklists, and launch assets.',
  },
  {
    id: 'status-updates',
    label: 'Status updates',
    description: 'Start with stakeholder communication and reporting.',
  },
] as const

const OUTPUT_PROMPT_SUFFIX: Record<string, string> = {
  'task-breakdown': 'Make the task breakdown execution-ready with clear owners, dependencies, and the critical path.',
  timeline: 'Emphasize the timeline, milestones, checkpoints, and launch readiness criteria.',
  'artifact-kit': 'Include the briefs, checklists, and working documents the team needs to execute.',
  'status-updates': 'Include a stakeholder update rhythm, reporting checkpoints, and reusable update templates.',
}

export function getStarterPlaybook(id?: string | null): StarterPlaybook | undefined {
  if (!id) return undefined
  return STARTER_PLAYBOOKS.find((playbook) => playbook.id === id)
}

export function buildStarterPrompt(useCase?: string | null, firstOutput?: string | null): string | undefined {
  const playbook = getStarterPlaybook(useCase)
  if (!playbook) return undefined

  const suffix = firstOutput ? OUTPUT_PROMPT_SUFFIX[firstOutput] : undefined
  return suffix ? `${playbook.prompt} ${suffix}` : playbook.prompt
}
