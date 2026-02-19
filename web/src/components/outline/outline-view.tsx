// =============================================================================
// OUTLINE VIEW (for PlotPage)
// Rich presentation sections + optional notes editor
// =============================================================================

import { useMemo, useEffect } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { PenLine } from 'lucide-react'
import { buildOutlineData } from './use-outline-data'
import { OutlineHero } from './outline-hero'
import { OutlineMetrics } from './outline-metrics'
import { OutlinePhaseTimeline } from './outline-phase-timeline'
import { OutlinePhaseTasks } from './outline-phase-tasks'
import { OutlineRisks } from './outline-risks'
import { OutlineDeliverables } from './outline-deliverables'
import { createEditorExtensions, createSlashCommand, BubbleToolbar, FixedToolbar } from '@/components/plot-views/editor'
import { useOutlineEdits } from '@/hooks/use-outline-edits'
import type { OverviewData } from '@/hooks/use-outline-notes'
import type { Plot, Task, Attachment, SharedTask } from '@/types'

// =============================================================================
// PROPS
// =============================================================================

interface OutlineViewProps {
  plotId: string
  plot: Plot
  tasks: Task[]
  attachments?: Attachment[]
  notesEnabled: boolean
  initialContent: string
  initialBlob?: Record<string, unknown>
  onContentChange: (data: OverviewData) => void
  onTaskClick?: (taskId: string) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlineView({
  plotId,
  plot,
  tasks,
  attachments,
  notesEnabled,
  initialContent,
  initialBlob,
  onContentChange,
  onTaskClick,
}: OutlineViewProps) {
  const outline = useMemo(
    () => buildOutlineData(plot, tasks, attachments),
    [plot, tasks, attachments],
  )

  const edits = useOutlineEdits({ plotId })

  const handleTaskClick = (task: SharedTask) => {
    onTaskClick?.(task.id)
  }

  // Tiptap editor for notes section
  const slashCommand = useMemo(() => createSlashCommand(), [])
  const extensions = useMemo(() => createEditorExtensions(slashCommand), [slashCommand])

  const editor = useEditor({
    extensions,
    content: initialBlob || initialContent || '',
    editorProps: {
      attributes: {
        class: 'overview-editor focus:outline-none min-h-[200px] px-5 py-4',
      },
    },
    onUpdate: ({ editor: ed }) => {
      onContentChange({
        blob: ed.getJSON(),
        text: ed.getText(),
        html: ed.getHTML(),
      })
    },
  })

  // Sync content when initialBlob/initialContent changes (e.g. plot reload)
  useEffect(() => {
    if (!editor || editor.isFocused) return

    if (initialBlob) {
      const currentBlob = JSON.stringify(editor.getJSON())
      const newBlob = JSON.stringify(initialBlob)
      if (currentBlob !== newBlob) {
        editor.commands.setContent(initialBlob)
      }
    } else if (initialContent !== undefined) {
      const currentContent = editor.getHTML()
      if (currentContent !== initialContent) {
        editor.commands.setContent(initialContent || '')
      }
    }
  }, [initialBlob, initialContent]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="h-full overflow-y-auto" id="plot-outline-view">
      {/* Outline presentation sections */}
      <OutlineHero
        plotName={outline.plotName}
        description={outline.description}
        intent={outline.intent}
        durationLabel={outline.durationLabel}
        totalTasks={outline.totalTasks}
        completedTasks={outline.completedTasks}
        totalBudgetFormatted={outline.totalBudgetFormatted}
        createdByName={outline.createdByName}
        tags={outline.tags}
        icon={plot.icon}
        animated={false}
        onNameChange={(name) => edits.savePlotField('name', name)}
        onDescriptionChange={(desc) => edits.savePlotField('description', desc)}
        onIntentChange={(intent) => edits.savePlotField('intent', intent)}
        onTagsChange={(tags) => edits.savePlotField('tags', tags)}
        onIconChange={(icon) => edits.savePlotField('icon', icon)}
      />

      <OutlineMetrics
        completionPct={outline.completionPct}
        completedTasks={outline.completedTasks}
        totalTasks={outline.totalTasks}
        durationLabel={outline.durationLabel}
        totalHours={outline.totalHours}
        riskCount={outline.riskCount}
        totalBudgetFormatted={outline.totalBudgetFormatted}
        animated={false}
        totalBudget={plot.total_budget}
        currency={plot.currency}
        startDate={plot.start_date}
        endDate={plot.end_date}
        onBudgetChange={(budget) => edits.savePlotField('total_budget', budget)}
        onStartDateChange={(date) => edits.savePlotField('start_date', date)}
        onEndDateChange={(date) => edits.savePlotField('end_date', date)}
      />

      <OutlinePhaseTimeline phases={outline.phases} animated={false} />

      <OutlinePhaseTasks
        phases={outline.phases}
        onTaskClick={handleTaskClick}
        animated={false}
        onPhaseUpdate={(phaseId, data) => edits.savePhase(phaseId, data)}
      />

      <OutlineRisks
        risks={plot.risks || []}
        animated={false}
        onRisksChange={(risks) => edits.saveRisks(risks)}
      />

      <OutlineDeliverables
        deliverables={outline.topDeliverables}
        totalCount={outline.totalDeliverables}
        animated={false}
      />

      {/* Notes editor section */}
      {notesEnabled && (
        <div className="max-w-4xl mx-auto px-5 pb-12">
          <div className="border border-border rounded-xl bg-card overflow-hidden">
            <div className="flex items-center gap-2 px-5 py-3 border-b border-border bg-muted/30">
              <PenLine size={14} className="text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">Notes</span>
            </div>
            {editor && <FixedToolbar editor={editor} />}
            <div className="relative">
              {editor && <BubbleToolbar editor={editor} />}
              <EditorContent editor={editor} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
