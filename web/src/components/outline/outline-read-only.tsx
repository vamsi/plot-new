// =============================================================================
// OUTLINE READ-ONLY (for SharedPlanPage)
// All outline sections + read-only overview HTML + footer CTA
// =============================================================================

import { useOutlineData } from './use-outline-data'
import { OutlineHero } from './outline-hero'
import { OutlineMetrics } from './outline-metrics'
import { OutlinePhaseTimeline } from './outline-phase-timeline'
import { OutlinePhaseCards } from './outline-phase-cards'
import { OutlineRisks } from './outline-risks'
import { OutlineDeliverables } from './outline-deliverables'
import { OutlineFooter } from './outline-footer'
import type { SharedPlanWithCards, SharedAttachment, SharedCard } from '@/types'

// =============================================================================
// PROPS
// =============================================================================

interface OutlineReadOnlyProps {
  data: SharedPlanWithCards
  attachments: SharedAttachment[]
  overviewHtml?: string
  onCardClick: (card: SharedCard) => void
  onSwitchToViews: () => void
  onUseTemplate: () => void
  isForking: boolean
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlineReadOnly({
  data,
  attachments,
  overviewHtml,
  onCardClick,
  onSwitchToViews,
  onUseTemplate,
  isForking,
}: OutlineReadOnlyProps) {
  const outline = useOutlineData(data, attachments)

  return (
    <div className="overflow-y-auto" id="plan-export-target">
      <OutlineHero
        planName={outline.planName}
        description={outline.description}
        intent={outline.intent}
        score={outline.score}
        durationLabel={outline.durationLabel}
        totalTasks={outline.totalTasks}
        completedTasks={outline.completedTasks}
        totalBudgetFormatted={outline.totalBudgetFormatted}
        createdByName={outline.createdByName}
        tags={outline.tags}
        icon={data.plan.icon}
      />

      <OutlineMetrics
        completionPct={outline.completionPct}
        completedTasks={outline.completedTasks}
        totalTasks={outline.totalTasks}
        durationLabel={outline.durationLabel}
        totalHours={outline.totalHours}
        riskCount={outline.riskCount}
        totalBudgetFormatted={outline.totalBudgetFormatted}
      />

      <OutlinePhaseTimeline phases={outline.phases} />

      <OutlinePhaseCards
        phases={outline.phases}
        onCardClick={onCardClick}
      />

      <OutlineRisks risks={outline.risks} />

      <OutlineDeliverables
        deliverables={outline.topDeliverables}
        totalCount={outline.totalDeliverables}
        onSwitchToViews={onSwitchToViews}
      />

      {/* Read-only overview notes (if any) */}
      {overviewHtml && (
        <div className="max-w-4xl mx-auto px-5 pb-12">
          <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide mb-5">
            Notes
          </h2>
          <div className="border border-border rounded-xl bg-card p-6">
            <div
              className="overview-editor"
              dangerouslySetInnerHTML={{ __html: overviewHtml }}
            />
          </div>
        </div>
      )}

      <OutlineFooter onUseTemplate={onUseTemplate} isForking={isForking} />
    </div>
  )
}
