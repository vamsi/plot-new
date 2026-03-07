// =============================================================================
// WELCOME PAGE - Focused landing for unauthenticated users
// =============================================================================

import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Bell,
  Calendar,
  CheckCircle2,
  Code2,
  Download,
  FileText,
  Files,
  GitBranch,
  Kanban,
  List,
  Mail,
  MessageSquareText,
  Rows3,
  Settings2,
  Sparkles,
  Table2,
  Users,
  X,
  Zap,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Logo, SparkIcon } from '@/components/icons'
import { Header } from '@/components/header'
import { STARTER_PLAYBOOKS } from '@/data/starter-playbooks'
import { cn } from '@/lib/utils'

// =============================================================================
// DATA
// =============================================================================

const VALUE_PROPS = [
  {
    title: 'Define missions, not tasks',
    body: 'Tell agents what to accomplish in plain language. They break it into execution steps, pick the right tools, and start working immediately.',
    icon: Sparkles,
  },
  {
    title: 'Real output, not just plans',
    body: 'Agents produce docs, emails, campaign briefs, code, reports, and checklists — not slide decks about doing work.',
    icon: Files,
  },
  {
    title: 'Agents that keep shipping',
    body: 'Background execution, progress updates, and proactive course-correction. Your agents work while you sleep.',
    icon: MessageSquareText,
  },
] as const

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Describe the mission',
    body: 'Tell Plot what you need in plain language. "Launch our API product" or "Run a 6-week content engine." No templates required.',
    accent: 'from-orange-100 to-white dark:from-orange-500/10 dark:to-transparent',
  },
  {
    step: '02',
    title: 'Agents break it down and execute',
    body: 'Agents decompose your mission into workstreams, assign themselves to tasks, generate artifacts, and start producing real output.',
    accent: 'from-sky-100 to-white dark:from-blue-500/10 dark:to-transparent',
  },
  {
    step: '03',
    title: 'You steer, they ship',
    body: 'Review what agents produce. Redirect priorities, edit artifacts, add context. Agents course-correct and keep executing.',
    accent: 'from-emerald-100 to-white dark:from-emerald-500/10 dark:to-transparent',
  },
] as const

const TRACKING_VS_DOING = [
  { tracking: 'You create tasks manually', doing: 'Agents break missions into tasks' },
  { tracking: 'You write every document', doing: 'Agents generate docs, briefs, emails' },
  { tracking: 'You update statuses by hand', doing: 'Agents update progress automatically' },
  { tracking: 'You check what\'s blocked', doing: 'Agents flag blockers and course-correct' },
  { tracking: 'You draft stakeholder updates', doing: 'Agents produce status reports' },
  { tracking: 'You context-switch between tools', doing: 'One platform — agents do it all' },
] as const

const PLATFORM_FEATURES = [
  {
    title: '6 views',
    body: 'Board, list, calendar, timeline, grid, and dependency graph. See work the way that fits.',
    icon: Kanban,
  },
  {
    title: 'Real collaboration',
    body: 'Invite editors and viewers, share public links, comment on tasks, and get notified when things move.',
    icon: Users,
  },
  {
    title: 'Custom properties',
    body: 'Select, multi-select, date, person, number, checkbox, URL, and text fields. Structure work your way.',
    icon: Settings2,
  },
  {
    title: 'Generated artifacts',
    body: 'Docs, spreadsheets, emails, checklists, code, and visuals — produced by agents, editable by you.',
    icon: Files,
  },
  {
    title: 'Dependencies & insights',
    body: 'Visualize blocking chains, track progress, and get AI-generated risk detection and recommendations.',
    icon: GitBranch,
  },
  {
    title: 'Export everything',
    body: 'PDF, DOCX, XLSX, CSV. Take agent output into any workflow or hand it to a client.',
    icon: Download,
  },
  {
    title: 'Agent chat',
    body: 'Talk to agents at the task or mission level. They update statuses, generate artifacts, and post comments.',
    icon: MessageSquareText,
  },
  {
    title: 'Proactive notifications',
    body: 'Deadline alerts, dependency unblocked, milestones reached, stale work flagged. Agents keep you informed.',
    icon: Bell,
  },
] as const

const CANCEL_STACK = [
  {
    tool: 'Trello',
    price: '$10/user/mo',
    plotHas: [
      'Board view — same kanban, drag-and-drop cards',
      'Plus list, calendar, timeline, grid, and dependency graph',
      'Custom properties — select, date, person, number, URL — not just labels',
      'Dependencies between tasks with visual blocking chains',
      'Agents generate the tasks, briefs, and status updates inside the board',
    ],
    verdict: 'Everything Trello does, plus 5 more views and agents that produce the work.',
  },
  {
    tool: 'Monday.com',
    price: '$12/user/mo',
    plotHas: [
      '6 views including board, timeline, calendar, and grid',
      'Custom fields — same types: select, number, date, person, checkbox, URL',
      'Filters, grouping, and sorting across any property',
      'Team collaboration — invite editors, viewers, share links, comment on tasks',
      'Agents write the docs, reports, and emails that Monday just tracks',
    ],
    verdict: 'Same views and fields. But agents execute the work instead of just displaying it.',
  },
  {
    tool: 'ClickUp',
    price: '$7/user/mo',
    plotHas: [
      'Views, custom properties, dependencies, priorities, and statuses — built in',
      'Docs, spreadsheets, and checklists generated by agents inside your project',
      'Export to PDF, DOCX, XLSX, CSV — take output anywhere',
      'No setup weekend — describe your mission and agents structure everything',
      'Notifications for deadlines, blockers, milestones, and progress — automatic',
    ],
    verdict: 'All the features, none of the configuration. Agents handle setup and execution.',
  },
  {
    tool: 'Basecamp',
    price: '$99/mo flat',
    plotHas: [
      'Tasks with priorities, statuses, dependencies, and custom properties',
      'Calendar and timeline views for scheduling — not just a simple date picker',
      'Comments and collaboration on every task with real-time notifications',
      'Agents generate docs, updates, and check-in reports automatically',
      'AI chat at the project and task level — context-aware, not a generic campfire',
    ],
    verdict: 'Same small-team simplicity. But agents produce the to-dos, docs, and updates for you.',
  },
  {
    tool: 'Smartsheet',
    price: '$9/user/mo',
    plotHas: [
      'Grid view — same spreadsheet-style rows and columns for tasks',
      'Timeline view with dependencies — same Gantt-style visualization',
      'Agents generate spreadsheet artifacts with structured data and trackers',
      'Export to XLSX and CSV — same output formats, generated by agents',
      'Custom properties on every task — no formula gymnastics required',
    ],
    verdict: 'Same grid. Same Gantt. But agents fill in the rows and produce the reports.',
  },
  {
    tool: 'Todoist',
    price: '$5/user/mo',
    plotHas: [
      'Tasks with projects, priorities, due dates, and assignees — all built in',
      'Board, list, calendar, and 3 more views — not just a flat task list',
      'Dependencies, custom properties, and sub-tasks for real project structure',
      'Agents generate the tasks from a mission description — no manual entry',
      'Artifacts attached to tasks — docs, checklists, emails — not just a title',
    ],
    verdict: 'Everything Todoist does for work, plus views, properties, and agents that produce output.',
  },
  {
    tool: 'Airtable',
    price: '$20/user/mo',
    plotHas: [
      'Grid view — same spreadsheet-style layout for tracking work',
      'Board, calendar, timeline, list, and graph views on the same data',
      'Custom fields — select, multi-select, date, person, number, checkbox, URL',
      'Agents fill in the grid — generate tasks, properties, and artifacts automatically',
      'Export to XLSX and CSV — same spreadsheet output, produced by agents',
    ],
    verdict: 'If you use Airtable to track projects, Plot does that and agents produce the work inside it.',
  },
  {
    tool: 'Wrike',
    price: '$10/user/mo',
    plotHas: [
      'Timeline with dependencies — same Gantt-style project visualization',
      'Board, list, calendar, grid, and graph views on the same project',
      'Custom fields — select, date, person, number, checkbox, URL, text',
      'Team collaboration with roles, comments, and share links',
      'Agents produce the briefs, reports, and updates that Wrike just tracks',
    ],
    verdict: 'Same project management features. But agents generate the artifacts inside the project.',
  },
  {
    tool: 'Teamwork',
    price: '$14/user/mo',
    plotHas: [
      'Task management with milestones, phases, priorities, and dependencies',
      'Client sharing via public links — no login required for viewers',
      'Agents produce client artifacts — briefs, status reports, process docs',
      'Comments, collaboration, and notifications on every task',
      '6 views to present work to clients — board, list, timeline, calendar, grid, graph',
    ],
    verdict: 'For agencies tracking client work and producing artifacts, Plot does both — agents handle the production.',
  },
] as const

const ARTIFACT_TYPES = [
  { label: 'Documents', icon: FileText, examples: 'Briefs, specs, SOPs, strategies' },
  { label: 'Spreadsheets', icon: Table2, examples: 'Trackers, budgets, comparisons' },
  { label: 'Emails', icon: Mail, examples: 'Launch sequences, updates, outreach' },
  { label: 'Checklists', icon: CheckCircle2, examples: 'Launch prep, QA, onboarding' },
  { label: 'Code', icon: Code2, examples: 'Scripts, snippets, configs' },
  { label: 'Reports', icon: Rows3, examples: 'Status updates, insights, summaries' },
] as const

const PERSONA_CARDS = [
  {
    role: 'The founder wearing every hat',
    pain: 'You\'re the CEO, marketer, PM, and ops person. There aren\'t enough hours.',
    solution: 'Deploy agents on marketing, ops, and product work. Focus on the decisions only you can make.',
    accent: 'from-orange-100 via-amber-50 to-white dark:from-orange-500/10 dark:via-amber-500/5 dark:to-transparent',
  },
  {
    role: 'The 5-person startup',
    pain: 'Big ambitions, tiny team. Every week something important doesn\'t get done.',
    solution: 'Agents act as your extended team — drafting content, producing reports, tracking progress across workstreams.',
    accent: 'from-sky-100 via-blue-50 to-white dark:from-blue-500/10 dark:via-sky-500/5 dark:to-transparent',
  },
  {
    role: 'The agency or consultancy',
    pain: 'Client work is 80% execution, 20% strategy. You bill for strategy but drown in execution.',
    solution: 'Agents produce client artifacts, status updates, and process docs. You deliver strategy. They deliver everything else.',
    accent: 'from-violet-100 via-fuchsia-50 to-white dark:from-violet-500/10 dark:via-fuchsia-500/5 dark:to-transparent',
  },
] as const

const OUTPUT_STRIP = [
  'Q1 Launch Press Kit',
  'Series A Investor Update',
  'API Integration Guide',
  'Customer Onboarding Sequence',
  'Weekly Standup Report',
  'Content Calendar with 12 Posts',
] as const

// =============================================================================
// COMPONENT
// =============================================================================

export function WelcomePage() {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [value, setValue] = useState('')
  const [isFocused, setIsFocused] = useState(false)
  const [isVisible, setIsVisible] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<string>(STARTER_PLAYBOOKS[0].id)

  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50)
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 400)
    return () => {
      clearTimeout(timer)
      clearTimeout(focusTimer)
    }
  }, [])

  const handleSubmit = () => {
    if (value.trim() && !isSubmitting) {
      setIsSubmitting(true)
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
    <div className="min-h-dvh bg-background">
      <Header />

      <main className="px-6 py-10 md:py-14">
        <div
          className={cn(
            'mx-auto max-w-6xl transition-all duration-500 ease-out',
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4',
          )}
        >
          {/* ================================================================
              HERO — Mission + Deploy CTA
              ================================================================ */}
          <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
            <section className="space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
                <Logo size={14} />
                Project tools track work. Plot does it.
              </div>

              <div className="space-y-4">
                <h1 className="max-w-3xl text-3xl font-semibold tracking-tight text-foreground sm:text-4xl md:text-5xl">
                  Describe what needs to ship. Agents write the docs, send the updates, and execute the plan.
                </h1>
                <p className="max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
                  Plot deploys AI agents that produce real work — not dashboards about work. Tell them what to accomplish and they start executing in 60 seconds.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {OUTPUT_STRIP.map((item) => (
                  <span key={item} className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground">
                    {item}
                  </span>
                ))}
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Launch a mission
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {STARTER_PLAYBOOKS.map((playbook) => {
                    const Icon = playbook.icon
                    const isActive = selectedPlaybookId === playbook.id

                    return (
                      <button
                        key={playbook.id}
                        type="button"
                        onClick={() => {
                          setSelectedPlaybookId(playbook.id)
                          setValue(playbook.prompt)
                          inputRef.current?.focus()
                        }}
                        className={cn(
                          'rounded-2xl border p-4 text-left transition-all',
                          'bg-gradient-to-br',
                          playbook.accent,
                          isActive
                            ? 'border-primary shadow-xs'
                            : 'border-border hover:border-primary/40 hover:bg-accent',
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <div className={cn('rounded-xl p-2', playbook.iconAccent)}>
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-foreground">{playbook.label}</div>
                            <p className="mt-1 text-sm text-foreground">{playbook.title}</p>
                            <p className="mt-2 text-xs leading-5 text-muted-foreground">{playbook.audience}</p>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

            </section>

            <section className="lg:sticky lg:top-20">
              <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
                <div className="mb-4">
                  <div className="text-sm font-medium text-foreground">Deploy your first agents</div>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    Describe a mission and see agents break it into work, generate artifacts, and start executing — before you even sign up.
                  </p>
                </div>

                <div
                  className={cn(
                    'rounded-2xl border bg-background transition-all duration-150',
                    isFocused ? 'border-border-hover shadow-xs' : 'border-border',
                  )}
                >
                  <textarea
                    ref={inputRef}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    onFocus={() => setIsFocused(true)}
                    onBlur={() => setIsFocused(false)}
                    onKeyDown={handleKeyDown}
                    placeholder="Launch a developer community for our API product. I need agents to draft the content strategy, build the launch sequence, write the first 5 blog posts, and set up weekly engagement reporting."
                    rows={7}
                    className="w-full resize-none border-none bg-transparent px-4 py-4 text-sm leading-7 text-foreground outline-hidden placeholder:text-muted-foreground"
                  />
                  <div className="border-t border-border px-4 py-3">
                    <Button
                      onClick={handleSubmit}
                      disabled={!value.trim() || isSubmitting}
                      loading={isSubmitting}
                      size="lg"
                      className="w-full justify-center"
                    >
                      <SparkIcon size={14} />
                      Deploy Agents
                    </Button>
                  </div>
                </div>

                <div className="mt-4 rounded-2xl bg-muted/40 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <ArrowRight className="h-4 w-4 text-primary" />
                    What agents will produce
                  </div>
                  <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                    <li>An execution plan with agents assigned to each workstream.</li>
                    <li>Generated artifacts: docs, briefs, emails, and more.</li>
                    <li>A live mission you can claim and keep running after signup.</li>
                  </ul>
                </div>
              </div>
            </section>
          </div>

          {/* ================================================================
              VALUE PROPS — 3 cards
              ================================================================ */}
          <section className="mt-12 grid gap-4 md:grid-cols-3">
            {VALUE_PROPS.map((item) => {
              const Icon = item.icon
              return (
                <div key={item.title} className="rounded-2xl border border-border bg-card p-5">
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-muted">
                    <Icon className="h-4 w-4 text-foreground" />
                  </div>
                  <h2 className="text-base font-medium text-foreground">{item.title}</h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.body}</p>
                </div>
              )
            })}
          </section>

          {/* ================================================================
              HOW IT WORKS — 3-step flow
              ================================================================ */}
          <section className="mt-20">
            <div className="text-center mb-10">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground mb-4">
                <Zap className="h-3.5 w-3.5" />
                From zero to executing in 60 seconds
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                How Plot works
              </h2>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {HOW_IT_WORKS.map((item) => (
                <div key={item.step} className={cn('rounded-2xl border border-border bg-gradient-to-b p-6', item.accent)}>
                  <div className="mb-4 text-3xl font-bold text-primary/20">{item.step}</div>
                  <h3 className="text-base font-semibold text-foreground">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* ================================================================
              TRACKING VS DOING — Side-by-side contrast
              ================================================================ */}
          <section className="mt-20">
            <div className="text-center mb-10">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground mb-4">
                <ArrowRight className="h-3.5 w-3.5" />
                The shift
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Stop tracking work. Start shipping it.
              </h2>
              <p className="mt-3 mx-auto max-w-2xl text-sm leading-6 text-muted-foreground">
                Tracking tools made you the bottleneck. You created every task, wrote every doc, sent every update. Plot flips that. Agents execute. You decide.
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="grid grid-cols-2 border-b border-border">
                <div className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted/50 sm:px-5 sm:py-3 sm:text-xs">
                  Tracking tools
                </div>
                <div className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-primary bg-primary/10 dark:bg-primary/5 sm:px-5 sm:py-3 sm:text-xs">
                  Plot
                </div>
              </div>
              {TRACKING_VS_DOING.map((row, i) => (
                <div key={i} className={cn('grid grid-cols-2', i < TRACKING_VS_DOING.length - 1 && 'border-b border-border')}>
                  <div className="px-3 py-3 text-xs text-muted-foreground flex items-center gap-1.5 sm:px-5 sm:py-3.5 sm:text-sm sm:gap-2">
                    <X className="h-3 w-3 text-muted-foreground/50 shrink-0 sm:h-3.5 sm:w-3.5" />
                    {row.tracking}
                  </div>
                  <div className="px-3 py-3 text-xs text-foreground flex items-center gap-1.5 bg-primary/5 dark:bg-primary/[0.02] sm:px-5 sm:py-3.5 sm:text-sm sm:gap-2">
                    <CheckCircle2 className="h-3 w-3 text-primary shrink-0 sm:h-3.5 sm:w-3.5" />
                    {row.doing}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* ================================================================
              WHAT AGENTS PRODUCE — Artifact types
              ================================================================ */}
          <section className="mt-20">
            <div className="text-center mb-10">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground mb-4">
                <Files className="h-3.5 w-3.5" />
                Real artifacts, not summaries
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Agents produce artifacts you actually use
              </h2>
              <p className="mt-3 mx-auto max-w-2xl text-sm leading-6 text-muted-foreground">
                Every artifact is editable, exportable, and versioned. Agents don't give you a paragraph about what you should write — they write it.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ARTIFACT_TYPES.map((type) => {
                const Icon = type.icon
                return (
                  <div key={type.label} className="rounded-2xl border border-border bg-card p-5 flex items-start gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                      <Icon className="h-4 w-4 text-foreground" />
                    </div>
                    <div>
                      <h3 className="text-sm font-medium text-foreground">{type.label}</h3>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">{type.examples}</p>
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><Download className="h-3.5 w-3.5" /> Export to PDF</span>
              <span className="text-border">|</span>
              <span className="flex items-center gap-1.5"><Download className="h-3.5 w-3.5" /> Export to DOCX</span>
              <span className="text-border">|</span>
              <span className="flex items-center gap-1.5"><Download className="h-3.5 w-3.5" /> Export to XLSX</span>
              <span className="text-border">|</span>
              <span className="flex items-center gap-1.5"><Download className="h-3.5 w-3.5" /> Export to CSV</span>
            </div>
          </section>

          {/* ================================================================
              PLATFORM FEATURES — 8-card grid
              ================================================================ */}
          <section className="mt-20">
            <div className="mb-8 max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground mb-4">
                <Kanban className="h-3.5 w-3.5" />
                Not just agents — a full platform
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Everything your tracking tool does. Plus agents that ship.
              </h2>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Views, collaboration, properties, exports, notifications — it's all here. The difference: agents produce the work, not just track it.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PLATFORM_FEATURES.map((feature) => {
                const Icon = feature.icon
                return (
                  <div key={feature.title} className="rounded-2xl border border-border bg-card p-4">
                    <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-muted">
                      <Icon className="h-4 w-4 text-foreground" />
                    </div>
                    <h3 className="text-sm font-medium text-foreground">{feature.title}</h3>
                    <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{feature.body}</p>
                  </div>
                )
              })}
            </div>

            {/* View types strip */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              {[
                { icon: Kanban, label: 'Board' },
                { icon: List, label: 'List' },
                { icon: Calendar, label: 'Calendar' },
                { icon: Rows3, label: 'Timeline' },
                { icon: Table2, label: 'Grid' },
                { icon: GitBranch, label: 'Graph' },
              ].map((view) => {
                const Icon = view.icon
                return (
                  <div key={view.label} className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground">
                    <Icon className="h-3.5 w-3.5" />
                    {view.label}
                  </div>
                )
              })}
            </div>
          </section>

          {/* ================================================================
              CANCEL YOUR STACK
              ================================================================ */}
          <section className="mt-20">
            <div className="text-center mb-10">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground mb-4">
                <Zap className="h-3.5 w-3.5" />
                Cancel your project tool
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Same features. No per-seat pricing. Agents that do the work.
              </h2>
              <p className="mt-3 mx-auto max-w-2xl text-sm leading-6 text-muted-foreground">
                You're paying per seat for tools that track work you still have to do yourself. Plot has the views, the fields, the collaboration — and agents that produce the actual output.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {CANCEL_STACK.map((item) => (
                <div key={item.tool} className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col">
                  {/* Tool header */}
                  <div className="px-5 py-4 border-b border-border bg-red-50/60 dark:bg-red-500/5">
                    <div className="flex items-center justify-between">
                      <span className="text-base font-semibold text-foreground line-through decoration-red-400/70 dark:decoration-red-500/50 decoration-2">
                        {item.tool}
                      </span>
                      <span className="text-[10px] font-medium rounded-full bg-red-100 dark:bg-red-500/10 text-red-600 dark:text-red-400 px-2 py-0.5">
                        {item.price}
                      </span>
                    </div>
                  </div>

                  {/* What Plot has */}
                  <div className="px-5 py-4 flex-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-primary mb-3">
                      What Plot gives you instead
                    </div>
                    <ul className="space-y-2.5">
                      {item.plotHas.map((point) => (
                        <li key={point} className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                          <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                          {point}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Verdict */}
                  <div className="px-5 py-3.5 border-t border-border bg-primary/5 dark:bg-primary/[0.03]">
                    <p className="text-xs font-medium text-foreground leading-5">{item.verdict}</p>
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-6 text-center text-xs text-muted-foreground">
              Plot starts free with 5,000 credits. No per-seat pricing. No annual contracts.
            </p>
          </section>

          {/* ================================================================
              BUILT FOR — Persona cards
              ================================================================ */}
          <section className="mt-20">
            <div className="text-center mb-10">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground mb-4">
                <Users className="h-3.5 w-3.5" />
                Built for small teams that ship big
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                You know what needs to happen. You just can't do it all yourself.
              </h2>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {PERSONA_CARDS.map((card) => (
                <div key={card.role} className={cn('rounded-2xl border border-border bg-gradient-to-b p-6', card.accent)}>
                  <h3 className="text-sm font-semibold text-foreground">{card.role}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{card.pain}</p>
                  <div className="mt-4 pt-4 border-t border-border">
                    <div className="flex items-start gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                      <p className="text-sm leading-6 text-foreground">{card.solution}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* ================================================================
              BOTTOM CTA
              ================================================================ */}
          <section className="mt-20 mb-8">
            <div className="rounded-3xl border border-border bg-gradient-to-b from-primary/10 to-white dark:from-primary/5 dark:to-transparent p-8 md:p-12 text-center">
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Your first mission is free. Agents start in 60 seconds.
              </h2>
              <p className="mt-3 mx-auto max-w-xl text-sm leading-6 text-muted-foreground">
                5,000 free credits. No card required. Describe what you need done and watch agents break it into work, generate artifacts, and start executing.
              </p>
              <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                <Button size="lg" onClick={() => navigate('/signup')} className="gap-2">
                  <SparkIcon size={14} />
                  Deploy Agents Free
                </Button>
                <Button size="lg" variant="outline" asChild>
                  <Link to="/explore">
                    See live missions
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">
                No subscription. No seat fees. No contracts. Buy more credits only when agents prove they can ship for you.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}
