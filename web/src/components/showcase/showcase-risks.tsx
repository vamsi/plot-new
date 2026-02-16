// =============================================================================
// SHOWCASE RISKS SECTION
// Displays plan risks with severity indicators
// =============================================================================

import { Badge } from '@/components/ui/badge'
import { AlertIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { useScrollReveal } from './use-showcase-data'
import type { Risk } from '@/types'

// =============================================================================
// PROPS
// =============================================================================

interface ShowcaseRisksProps {
  risks: Risk[]
}

// =============================================================================
// COMPONENT
// =============================================================================

export function ShowcaseRisks({ risks }: ShowcaseRisksProps) {
  const { ref, isVisible } = useScrollReveal()

  if (risks.length === 0) return null

  const highCount = risks.filter(r => r.level === 'high').length
  const mediumCount = risks.filter(r => r.level === 'medium').length
  const lowCount = risks.length - highCount - mediumCount

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-200',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="max-w-4xl mx-auto px-5 pb-12">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide">
            Risks & Considerations
          </h2>
          <div className="flex items-center gap-2">
            {highCount > 0 && (
              <Badge variant="destructive" className="text-xs">{highCount} high</Badge>
            )}
            {mediumCount > 0 && (
              <Badge variant="warning" className="text-xs">{mediumCount} medium</Badge>
            )}
            {lowCount > 0 && (
              <Badge variant="muted" className="text-xs">{lowCount} low</Badge>
            )}
          </div>
        </div>

        <div className="border border-border rounded-xl bg-card divide-y divide-border">
          {risks.map((risk) => (
            <div key={`${risk.level}-${risk.text.slice(0, 40)}`} className="flex items-start gap-3 p-4">
              <AlertIcon
                size={14}
                className={cn(
                  'mt-0.5 flex-shrink-0',
                  risk.level === 'high' && 'text-destructive',
                  risk.level === 'medium' && 'text-yellow-600',
                  risk.level === 'low' && 'text-muted-foreground',
                )}
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-foreground leading-relaxed">{risk.text}</p>
                {risk.phase && (
                  <span className="text-xs text-muted-foreground mt-1 block">{risk.phase}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
