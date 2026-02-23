// =============================================================================
// OUTLINE READ-ONLY (for SharedPlotPage)
// All outline sections + read-only overview HTML + footer CTA
// =============================================================================

import { useOutlineData } from './use-outline-data'
import { OutlineHero } from './outline-hero'
import { OutlineExecutiveSummary } from './outline-executive-summary'
import { OutlineMetrics } from './outline-metrics'
import { OutlinePhaseTimeline } from './outline-phase-timeline'
import { OutlinePhaseTasks } from './outline-phase-tasks'
import { OutlineRisks } from './outline-risks'
import { OutlineDeliverables } from './outline-deliverables'
import { OutlineFooter } from './outline-footer'
import type { SharedPlotWithTasks, SharedArtifact, SharedTask } from '@/types'

// =============================================================================
// PROPS
// =============================================================================

interface OutlineReadOnlyProps {
  data: SharedPlotWithTasks
  artifacts: SharedArtifact[]
  overviewHtml?: string
  onTaskClick: (task: SharedTask) => void
  onSwitchToViews: () => void
  onUseTemplate: () => void
  isForking: boolean
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlineReadOnly({
  data,
  artifacts,
  overviewHtml,
  onTaskClick,
  onSwitchToViews,
  onUseTemplate,
  isForking,
}: OutlineReadOnlyProps) {
  const outline = useOutlineData(data, artifacts)

  return (
    <div className="overflow-y-auto bg-background-secondary py-2" id="plot-export-target">
      <OutlineHero
        plotName={outline.plotName}
        description={outline.description}
        intent={outline.intent}
        durationLabel={outline.durationLabel}
        totalTasks={outline.totalTasks}
        completedTasks={outline.completedTasks}
        createdByName={outline.createdByName}
        tags={outline.tags}
        icon={data.plot.icon}
        plotScore={outline.score}
      />

      <OutlineExecutiveSummary summary={data.plot.executive_summary || ''} />

      <OutlineMetrics
        completionPct={outline.completionPct}
        completedTasks={outline.completedTasks}
        totalTasks={outline.totalTasks}
        durationLabel={outline.durationLabel}
        totalHours={outline.totalHours}
        riskCount={outline.riskCount}
        phases={outline.phases}
      />

      <OutlinePhaseTimeline phases={outline.phases} />

      <OutlinePhaseTasks
        phases={outline.phases}
        onTaskClick={onTaskClick}
      />

      <OutlineRisks risks={outline.risks} />

      <OutlineDeliverables
        deliverables={outline.topDeliverables}
        totalCount={outline.totalDeliverables}
        onSwitchToViews={onSwitchToViews}
      />

      {/* Read-only overview notes (if any) */}
      {overviewHtml && (
        <div className="outline-section pb-12">
          <h2 className="outline-heading mb-5">
            Notes
          </h2>
          <div className="outline-card p-6">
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
