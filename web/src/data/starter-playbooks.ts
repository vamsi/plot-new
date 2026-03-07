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
    id: 'launch-execution',
    label: 'Launch Execution',
    title: 'Agents run your launch end-to-end',
    description: 'From positioning to press kit to launch-day ops. Agents generate assets, schedule comms, and track readiness.',
    prompt: 'Execute an 8-week B2B SaaS product launch. Agents should draft positioning docs, create the press kit, write announcement emails, build the launch-day checklist, generate stakeholder updates, and coordinate across product, marketing, and sales.',
    outputs: ['Press kit', 'Launch emails', 'Stakeholder updates'],
    audience: 'Best for founders and product teams shipping to market.',
    icon: Rocket,
    accent: 'from-orange-200 via-amber-100 to-white dark:from-orange-500/15 dark:via-rose-500/10 dark:to-transparent',
    iconAccent: 'bg-white/80 text-orange-700 ring-1 ring-orange-200/80 dark:bg-background/80 dark:text-orange-200 dark:ring-white/10',
  },
  {
    id: 'ship-mvp',
    label: 'Ship an MVP',
    title: 'Agents break the build into shippable pieces',
    description: 'Scope, sequencing, specs, and handoffs. Agents produce technical docs, track dependencies, and keep the team moving.',
    prompt: 'Execute an 8-week MVP build for a SaaS product. Agents should write technical specs, break work into milestones with dependencies, generate QA checklists, draft weekly status updates, and coordinate across engineering, design, and product.',
    outputs: ['Technical specs', 'Task breakdown', 'Status updates'],
    audience: 'Best for founders and builders shipping fast with a small team.',
    icon: Wrench,
    accent: 'from-sky-200 via-cyan-100 to-white dark:from-sky-500/15 dark:via-blue-500/10 dark:to-transparent',
    iconAccent: 'bg-white/80 text-sky-700 ring-1 ring-sky-200/80 dark:bg-background/80 dark:text-sky-200 dark:ring-white/10',
  },
  {
    id: 'content-engine',
    label: 'Content Engine',
    title: 'Agents produce and ship content across channels',
    description: 'Blog posts, email sequences, social copy, and reporting. Agents draft, schedule, and track performance.',
    prompt: 'Execute a 6-week content engine for a SaaS launch. Agents should draft blog posts, write email sequences, create social media copy, build a content calendar, generate performance reports, and coordinate across growth, content, and design.',
    outputs: ['Blog drafts', 'Email sequences', 'Performance reports'],
    audience: 'Best for growth, lifecycle, and content teams.',
    icon: Megaphone,
    accent: 'from-emerald-200 via-teal-100 to-white dark:from-emerald-500/15 dark:via-teal-500/10 dark:to-transparent',
    iconAccent: 'bg-white/80 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-background/80 dark:text-emerald-200 dark:ring-white/10',
  },
  {
    id: 'agent-ops',
    label: 'Agent Ops',
    title: 'Agents handle operations so you focus on decisions',
    description: 'Status reports, client updates, process docs, and coordination. Agents execute the recurring work that drains your time.',
    prompt: 'Execute a 10-week operations workflow for a growing team. Agents should generate weekly status reports, draft client updates, write process documentation, build onboarding checklists, produce meeting summaries, and coordinate across ops, support, and leadership.',
    outputs: ['Status reports', 'Process docs', 'Client updates'],
    audience: 'Best for ops leads, agencies, and consultants.',
    icon: BriefcaseBusiness,
    accent: 'from-violet-200 via-fuchsia-100 to-white dark:from-violet-500/15 dark:via-fuchsia-500/10 dark:to-transparent',
    iconAccent: 'bg-white/80 text-violet-700 ring-1 ring-violet-200/80 dark:bg-background/80 dark:text-violet-200 dark:ring-white/10',
  },
] as const

export const STARTER_OUTPUT_OPTIONS: StarterOutputOption[] = [
  {
    id: 'agent-plan',
    label: 'Agent plan',
    description: 'Start with agents assigned to execution workstreams.',
  },
  {
    id: 'artifacts-first',
    label: 'Artifacts first',
    description: 'Start with agents generating docs, briefs, and deliverables.',
  },
  {
    id: 'full-execution',
    label: 'Full execution',
    description: 'Start with agents working across all workstreams simultaneously.',
  },
  {
    id: 'reporting',
    label: 'Reporting',
    description: 'Start with agents producing status updates and progress reports.',
  },
] as const

const OUTPUT_PROMPT_SUFFIX: Record<string, string> = {
  'agent-plan': 'Assign agents to each execution workstream with clear ownership, dependencies, and the critical path.',
  'artifacts-first': 'Prioritize generating the docs, briefs, checklists, and working documents the team needs immediately.',
  'full-execution': 'Run agents across all workstreams simultaneously — tasks, artifacts, and coordination in parallel.',
  reporting: 'Prioritize status updates, reporting checkpoints, and reusable progress report templates.',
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
