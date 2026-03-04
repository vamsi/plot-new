// =============================================================================
// PLOT BRIEF HERO
// Full-width gradient hero with title, tagline, and key metadata
// Designed to pass the "screenshot test" — visually stunning enough to share
// =============================================================================

import { cn } from '@/lib/utils'

const INTENT_LABELS: Record<string, string> = {
  build: 'Build Project',
  launch: 'Product Launch',
  campaign: 'Campaign',
  pipeline: 'Pipeline',
  roadmap: 'Roadmap',
  ops: 'Operations',
  event: 'Event Planning',
  create: 'Creative Project',
  learn: 'Learning Path',
  research: 'Research & Analysis',
  travel: 'Travel Plan',
  personal: 'Personal Plan',
}

// Rich gradient presets — more dramatic for visual impact
const INTENT_GRADIENTS: Record<string, { bg: string; accent: string }> = {
  build: { bg: 'from-blue-600/20 via-indigo-500/12 to-violet-500/5', accent: 'text-blue-600 dark:text-blue-400' },
  launch: { bg: 'from-orange-500/20 via-amber-500/12 to-yellow-500/5', accent: 'text-orange-600 dark:text-orange-400' },
  campaign: { bg: 'from-pink-500/20 via-rose-500/12 to-red-500/5', accent: 'text-pink-600 dark:text-pink-400' },
  pipeline: { bg: 'from-cyan-500/20 via-teal-500/12 to-emerald-500/5', accent: 'text-cyan-600 dark:text-cyan-400' },
  roadmap: { bg: 'from-violet-500/20 via-purple-500/12 to-indigo-500/5', accent: 'text-violet-600 dark:text-violet-400' },
  ops: { bg: 'from-slate-500/18 via-gray-500/10 to-zinc-500/5', accent: 'text-slate-600 dark:text-slate-400' },
  event: { bg: 'from-emerald-500/20 via-green-500/12 to-teal-500/5', accent: 'text-emerald-600 dark:text-emerald-400' },
  create: { bg: 'from-fuchsia-500/20 via-pink-500/12 to-rose-500/5', accent: 'text-fuchsia-600 dark:text-fuchsia-400' },
  learn: { bg: 'from-sky-500/20 via-blue-500/12 to-indigo-500/5', accent: 'text-sky-600 dark:text-sky-400' },
  research: { bg: 'from-teal-500/20 via-cyan-500/12 to-sky-500/5', accent: 'text-teal-600 dark:text-teal-400' },
  travel: { bg: 'from-sky-500/20 via-cyan-500/12 to-blue-500/5', accent: 'text-sky-600 dark:text-sky-400' },
  personal: { bg: 'from-amber-500/20 via-orange-500/12 to-red-500/5', accent: 'text-amber-600 dark:text-amber-400' },
}

const DEFAULT_GRADIENT = { bg: 'from-blue-600/20 via-indigo-500/12 to-purple-500/5', accent: 'text-blue-600 dark:text-blue-400' }

interface BriefHeroProps {
  plotName: string
  description: string
  intent?: string
  icon?: string | null
  durationLabel: string
  totalTasks: number
  completedTasks: number
  createdByName?: string
  tags: string[]
  plotScore?: number
  artifactCount?: number
}

export function BriefHero({
  plotName,
  description,
  intent,
  icon,
  durationLabel,
  totalTasks,
  completedTasks,
  createdByName,
  tags,
  plotScore,
  artifactCount,
}: BriefHeroProps) {
  const gradient = INTENT_GRADIENTS[intent || ''] || DEFAULT_GRADIENT
  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0

  return (
    <section className={cn('relative overflow-hidden', 'bg-gradient-to-br', gradient.bg)}>
      {/* Dot pattern overlay */}
      <div className="absolute inset-0 opacity-[0.025]" style={{
        backgroundImage: 'radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)',
        backgroundSize: '32px 32px',
      }} />

      {/* Decorative gradient orbs */}
      <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-primary/5 blur-3xl" />
      <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-primary/3 blur-3xl" />

      <div className="relative brief-container pt-20 pb-16 sm:pt-28 sm:pb-20">
        {/* Icon */}
        {icon && (
          <div className="mb-6 animate-fade-in">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-background/60 backdrop-blur-sm border border-border/40 shadow-lg">
              <span className="text-5xl leading-none">{icon}</span>
            </div>
          </div>
        )}

        {/* Intent badge */}
        {intent && (
          <div className="mb-5 animate-fade-in" style={{ animationDelay: '100ms' }}>
            <span className={cn(
              'inline-flex items-center px-3.5 py-1.5 rounded-full text-xs font-semibold tracking-wide uppercase',
              'bg-background/70 backdrop-blur-sm border border-border/40 shadow-xs',
              gradient.accent,
            )}>
              {INTENT_LABELS[intent] || intent}
            </span>
          </div>
        )}

        {/* Title */}
        <h1
          className="brief-title mb-6 animate-fade-in"
          style={{ animationDelay: '150ms' }}
        >
          {plotName}
        </h1>

        {/* Description */}
        {description && (
          <p
            className="brief-subtitle max-w-3xl mb-10 animate-fade-in"
            style={{ animationDelay: '200ms' }}
          >
            {description}
          </p>
        )}

        {/* Metadata pills — refined styling */}
        <div
          className="flex flex-wrap items-center gap-2.5 animate-fade-in"
          style={{ animationDelay: '250ms' }}
        >
          <MetaPill label={durationLabel} icon="clock" />
          <MetaPill label={`${totalTasks} tasks`} icon="tasks" />
          {artifactCount != null && artifactCount > 0 && <MetaPill label={`${artifactCount} artifacts`} icon="artifact" />}
          {completionPct > 0 && <MetaPill label={`${completionPct}% complete`} icon="progress" />}
          {plotScore != null && plotScore > 0 && (
            <MetaPill label={`Score ${plotScore}/100`} icon="score" />
          )}
          {createdByName && <MetaPill label={`by ${createdByName}`} />}
          {tags.slice(0, 3).map(tag => (
            <MetaPill key={tag} label={tag} />
          ))}
        </div>
      </div>
    </section>
  )
}

const PILL_ICONS: Record<string, string> = {
  clock: 'M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z',
  tasks: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  artifact: 'M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z',
  progress: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6',
  score: 'M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z',
}

function MetaPill({ label, icon }: { label: string; icon?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-background/70 text-foreground/70 backdrop-blur-sm border border-border/40 shadow-xs">
      {icon && PILL_ICONS[icon] && (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-50 flex-shrink-0">
          <path d={PILL_ICONS[icon]} />
        </svg>
      )}
      {label}
    </span>
  )
}
