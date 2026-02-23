// =============================================================================
// PLAN BRIEF HERO
// Full-width gradient hero with title, tagline, and key metadata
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
  personal: 'Personal Plan',
}

// Gradient presets based on intent
const INTENT_GRADIENTS: Record<string, string> = {
  build: 'from-blue-600/15 via-indigo-500/10 to-purple-500/5',
  launch: 'from-orange-500/15 via-amber-500/10 to-yellow-500/5',
  campaign: 'from-pink-500/15 via-rose-500/10 to-red-500/5',
  pipeline: 'from-cyan-500/15 via-teal-500/10 to-emerald-500/5',
  roadmap: 'from-violet-500/15 via-purple-500/10 to-indigo-500/5',
  ops: 'from-slate-500/15 via-gray-500/10 to-zinc-500/5',
  event: 'from-emerald-500/15 via-green-500/10 to-teal-500/5',
  create: 'from-fuchsia-500/15 via-pink-500/10 to-rose-500/5',
  learn: 'from-sky-500/15 via-blue-500/10 to-indigo-500/5',
  personal: 'from-amber-500/15 via-orange-500/10 to-red-500/5',
}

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
  const gradient = INTENT_GRADIENTS[intent || ''] || 'from-blue-600/15 via-indigo-500/10 to-purple-500/5'
  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0

  return (
    <section className={cn('relative overflow-hidden', 'bg-gradient-to-br', gradient)}>
      {/* Subtle pattern overlay */}
      <div className="absolute inset-0 opacity-[0.03]" style={{
        backgroundImage: 'radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)',
        backgroundSize: '24px 24px',
      }} />

      <div className="relative brief-container pt-16 pb-12 sm:pt-20 sm:pb-16">
        {/* Icon */}
        {icon && (
          <div className="mb-5 animate-fade-in">
            <span className="text-6xl sm:text-7xl leading-none drop-shadow-sm">{icon}</span>
          </div>
        )}

        {/* Intent badge */}
        {intent && (
          <div className="mb-4 animate-fade-in" style={{ animationDelay: '100ms' }}>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-foreground/8 text-foreground/70 backdrop-blur-xs">
              {INTENT_LABELS[intent] || intent}
            </span>
          </div>
        )}

        {/* Title */}
        <h1
          className="brief-title mb-5 animate-fade-in"
          style={{ animationDelay: '150ms' }}
        >
          {plotName}
        </h1>

        {/* Description */}
        {description && (
          <p
            className="brief-subtitle max-w-3xl mb-8 animate-fade-in"
            style={{ animationDelay: '200ms' }}
          >
            {description}
          </p>
        )}

        {/* Metadata pills */}
        <div
          className="flex flex-wrap items-center gap-3 animate-fade-in"
          style={{ animationDelay: '250ms' }}
        >
          <MetaPill label={durationLabel} />
          <MetaPill label={`${totalTasks} tasks`} />
          {artifactCount != null && artifactCount > 0 && <MetaPill label={`${artifactCount} artifacts`} />}
          {completionPct > 0 && <MetaPill label={`${completionPct}% complete`} />}
          {plotScore != null && plotScore > 0 && (
            <MetaPill label={`Score: ${plotScore}/100`} />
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

function MetaPill({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium bg-background/60 text-foreground/70 backdrop-blur-xs border border-border/50">
      {label}
    </span>
  )
}
