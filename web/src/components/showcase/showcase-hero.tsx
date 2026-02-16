// =============================================================================
// SHOWCASE HERO SECTION
// Large serif plan title, intent badge, score ring, key metadata
// =============================================================================

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useScrollReveal } from './use-showcase-data'

// =============================================================================
// INTENT DISPLAY MAP
// =============================================================================

const INTENT_LABELS: Record<string, string> = {
  build: 'Build',
  launch: 'Product Launch',
  campaign: 'Campaign',
  pipeline: 'Pipeline',
  roadmap: 'Roadmap',
  ops: 'Operations',
  event: 'Event',
  create: 'Creative',
  learn: 'Learning',
  personal: 'Personal',
}

// =============================================================================
// SCORE RING (SVG)
// =============================================================================

function ScoreRing({ score }: { score: number }) {
  const radius = 22
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (score / 100) * circumference

  const color =
    score >= 80 ? 'hsl(142, 71%, 45%)' :
    score >= 60 ? 'hsl(38, 92%, 50%)' :
    'hsl(0, 84%, 60%)'

  return (
    <div className="relative flex items-center justify-center" title={`Plan score: ${score}/100`}>
      <svg width="56" height="56" viewBox="0 0 56 56" className="-rotate-90">
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          className="text-border"
        />
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="3"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-1000 ease-out"
        />
      </svg>
      <span className="absolute text-sm font-semibold text-foreground">{score}</span>
    </div>
  )
}

// =============================================================================
// PROPS
// =============================================================================

interface ShowcaseHeroProps {
  planName: string
  description: string
  intent?: string
  score?: number
  durationLabel: string
  totalTasks: number
  completedTasks: number
  totalBudgetFormatted: string
  createdByName?: string
  tags: string[]
}

// =============================================================================
// COMPONENT
// =============================================================================

export function ShowcaseHero({
  planName,
  description,
  intent,
  score,
  durationLabel,
  totalTasks,
  completedTasks,
  totalBudgetFormatted,
  createdByName,
  tags,
}: ShowcaseHeroProps) {
  const { ref, isVisible } = useScrollReveal()

  const metaParts: string[] = []
  if (durationLabel) metaParts.push(durationLabel)
  metaParts.push(`${completedTasks}/${totalTasks} tasks`)
  if (totalBudgetFormatted) metaParts.push(totalBudgetFormatted)

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="max-w-4xl mx-auto px-5 pt-14 pb-10 sm:pt-20 sm:pb-14">
        {/* Intent badge + Score */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            {intent && (
              <Badge variant="secondary" className="text-xs font-medium">
                {INTENT_LABELS[intent] || intent}
              </Badge>
            )}
            {tags.length > 0 && (
              <div className="hidden sm:flex items-center gap-2">
                {tags.slice(0, 3).map(tag => (
                  <Badge key={tag} variant="outline" className="text-xs">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}
          </div>
          {score != null && score > 0 && <ScoreRing score={score} />}
        </div>

        {/* Plan name */}
        <h1 className="font-serif text-4xl sm:text-5xl font-bold text-foreground tracking-tight leading-[1.1] mb-4">
          {planName}
        </h1>

        {/* Description */}
        {description && (
          <p className="text-lg text-muted-foreground leading-relaxed max-w-2xl mb-6">
            {description}
          </p>
        )}

        {/* Metadata row */}
        <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
          {metaParts.map((part, i) => (
            <span key={i} className="flex items-center gap-2">
              {i > 0 && <span className="text-border">·</span>}
              {part}
            </span>
          ))}
          {createdByName && (
            <span className="flex items-center gap-2">
              <span className="text-border">·</span>
              by {createdByName}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
