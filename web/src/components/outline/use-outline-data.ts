// =============================================================================
// OUTLINE DATA HOOK
// Transforms raw API data into display-ready shapes for outline components
// =============================================================================

import { useMemo, useRef, useState, useEffect } from 'react'
import type {
  SharedPlotWithTasks,
  SharedArtifact,
  SharedGroupStats,
  SharedTask,
  PropertyDefinition,
  SelectOption,
  Risk,
  Plot,
  Task,
  Artifact,
} from '@/types'

// =============================================================================
// TYPES
// =============================================================================

export interface OutlineGroup {
  id: string
  name: string
  color: string
  description?: string
  weeksLabel?: string
  order: number
  taskCount: number
  completedCount: number
  progressPct: number
  tasks: SharedTask[]
}

export interface OutlineData {
  // Hero
  plotName: string
  description: string
  intent?: string
  score?: number
  createdByName?: string
  goal?: string

  // Metrics
  durationLabel: string
  totalTasks: number
  completedTasks: number
  completionPct: number
  totalHours: number
  riskCount: number

  // Groups (primary property grouping)
  groups: OutlineGroup[]

  // Risks
  risks: Risk[]

  // Tags
  tags: string[]

  // Artifacts
  topArtifacts: SharedArtifact[]
  totalArtifacts: number
}

// =============================================================================
// DURATION FORMATTING
// =============================================================================

function formatDuration(days: number | undefined): string {
  if (!days) return 'Ongoing'
  if (days <= 14) return `${days} days`
  if (days <= 60) return `${Math.round(days / 7)} weeks`
  return `${Math.round(days / 30)} months`
}

// =============================================================================
// SELECT TOP ARTIFACTS (shared logic)
// =============================================================================

function selectTopArtifacts(artifacts: SharedArtifact[]): SharedArtifact[] {
  const typesSeen = new Set<string>()
  const topArtifacts: SharedArtifact[] = []
  // First pass: pick one of each type
  for (const a of artifacts) {
    if (topArtifacts.length >= 6) break
    if (!typesSeen.has(a.artifact_type)) {
      typesSeen.add(a.artifact_type)
      topArtifacts.push(a)
    }
  }
  // Second pass: fill remaining slots
  for (const a of artifacts) {
    if (topArtifacts.length >= 6) break
    if (!topArtifacts.find(d => d.id === a.id)) {
      topArtifacts.push(a)
    }
  }
  return topArtifacts
}

// =============================================================================
// HELPERS: Resolve primary property and group tasks
// =============================================================================

function findPrimaryProperty(
  primaryPropertyId: string | undefined,
  propertyDefinitions: PropertyDefinition[],
): PropertyDefinition | undefined {
  if (!primaryPropertyId) return undefined
  return propertyDefinitions.find(pd => pd.id === primaryPropertyId)
}

function buildGroupsFromProperty(
  primaryProp: PropertyDefinition,
  tasks: Task[],
): OutlineGroup[] {
  const options = [...(primaryProp.options || [])].sort((a, b) => a.order - b.order)

  // Group tasks by their property value for the primary property
  const tasksByOptionId = new Map<string, Task[]>()
  const ungroupedTasks: Task[] = []

  for (const task of tasks) {
    const propValue = task.properties?.[primaryProp.id]
    const optionId = propValue?.option?.id
    if (optionId) {
      if (!tasksByOptionId.has(optionId)) tasksByOptionId.set(optionId, [])
      tasksByOptionId.get(optionId)!.push(task)
    } else {
      ungroupedTasks.push(task)
    }
  }

  const groups: OutlineGroup[] = options.map((opt: SelectOption, index: number) => {
    const groupTasks = tasksByOptionId.get(opt.id) || []
    const completed = groupTasks.filter(t => t.status === 'done').length
    return {
      id: opt.id,
      name: opt.label || opt.value,
      color: opt.color || '#3B82F6',
      description: opt.description,
      order: index,
      taskCount: groupTasks.length,
      completedCount: completed,
      progressPct: groupTasks.length > 0 ? Math.round((completed / groupTasks.length) * 100) : 0,
      tasks: groupTasks.map(t => ({
        id: t.id,
        title: t.title,
        description: t.description,
        status: t.status,
        priority: t.priority,
        order: t.order,
        due_date: t.due_date,
        properties: t.properties || {},
        plot_id: t.plot_id,
        parent_task_id: t.parent_task_id,
        created_at: t.created_at,
        updated_at: t.updated_at,
      })).sort((a, b) => a.order - b.order),
    }
  })

  // If there are ungrouped tasks, add them as a final group
  if (ungroupedTasks.length > 0) {
    const completed = ungroupedTasks.filter(t => t.status === 'done').length
    groups.push({
      id: '_ungrouped',
      name: 'Ungrouped',
      color: '#6b7280',
      order: groups.length,
      taskCount: ungroupedTasks.length,
      completedCount: completed,
      progressPct: ungroupedTasks.length > 0 ? Math.round((completed / ungroupedTasks.length) * 100) : 0,
      tasks: ungroupedTasks.map(t => ({
        id: t.id,
        title: t.title,
        description: t.description,
        status: t.status,
        priority: t.priority,
        order: t.order,
        due_date: t.due_date,
        properties: t.properties || {},
        plot_id: t.plot_id,
        parent_task_id: t.parent_task_id,
        created_at: t.created_at,
        updated_at: t.updated_at,
      })).sort((a, b) => a.order - b.order),
    })
  }

  return groups
}

// =============================================================================
// BUILD OUTLINE DATA FROM AUTHENTICATED PLOT (for PlotPage)
// =============================================================================

export function buildOutlineData(
  plot: Plot,
  tasks: Task[],
  artifacts?: Artifact[],
): OutlineData {
  // Build groups from primary property
  const primaryProp = findPrimaryProperty(plot.primary_property_id, plot.property_definitions || [])

  let groups: OutlineGroup[] = []
  if (primaryProp) {
    groups = buildGroupsFromProperty(primaryProp, tasks)
  }

  const totalHours = (plot.ai_insights as Record<string, unknown>)?.total_hours as number || 0
  const completedTasks = tasks.filter(c => c.status === 'done').length

  // Convert artifacts to SharedArtifact shape for display
  const sharedArtifacts: SharedArtifact[] = (artifacts || []).map(a => ({
    id: a.id,
    title: a.title,
    description: a.description,
    artifact_type: a.artifact_type,
    content: a.content,
    preview_content: a.preview_content,
    type_label: a.type_label,
    type_color: a.type_color,
    icon: a.icon,
    task_id: a.task_id,
    created_at: a.created_at,
    updated_at: a.updated_at,
  }))

  const topArtifacts = selectTopArtifacts(sharedArtifacts)

  return {
    plotName: plot.name,
    description: plot.description || '',
    intent: plot.intent,
    score: plot.plot_score,
    createdByName: plot.created_by_name,
    goal: plot.goal,

    durationLabel: formatDuration(plot.duration_days),
    totalTasks: tasks.length,
    completedTasks,
    completionPct: tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0,
    totalHours,
    riskCount: (plot.risks || []).length,

    groups,
    risks: plot.risks || [],
    tags: plot.tags || [],
    topArtifacts,
    totalArtifacts: sharedArtifacts.length,
  }
}

// =============================================================================
// MAIN HOOK (for SharedPlotPage — public data shape)
// =============================================================================

export function useOutlineData(
  data: SharedPlotWithTasks,
  artifacts: SharedArtifact[],
): OutlineData {
  return useMemo(() => {
    const { plot, tasks, group_stats } = data

    // Build group stats lookup
    const statsMap = new Map<string, SharedGroupStats>()
    for (const s of group_stats || []) {
      statsMap.set(s.group_id, s)
    }

    // Build groups from primary property definitions
    const primaryProp = findPrimaryProperty(plot.primary_property_id, plot.property_definitions || [])

    let groups: OutlineGroup[] = []
    if (primaryProp) {
      const options = [...(primaryProp.options || [])].sort((a, b) => a.order - b.order)

      // For shared data, SharedTask doesn't have properties, so we rely on group_stats
      // Tasks can't be grouped from the task data alone; we just show stats per group
      groups = options.map((opt: SelectOption, index: number) => {
        const stats = statsMap.get(opt.id)
        const total = stats?.total_tasks || 0
        const completed = stats?.completed_tasks || 0
        return {
          id: opt.id,
          name: opt.label || opt.value,
          color: opt.color || '#3B82F6',
          description: opt.description,
          order: index,
          taskCount: total,
          completedCount: completed,
          progressPct: total > 0 ? Math.round((completed / total) * 100) : 0,
          tasks: [], // SharedTask doesn't carry property values, so we can't assign tasks to groups
        }
      })
    }

    // Total hours from AI insights
    const totalHours = plot.ai_insights?.total_hours || 0

    // Select top 6 diverse artifacts
    const topArtifacts = selectTopArtifacts(artifacts)

    const completedTasks = tasks.filter(c => c.status === 'done').length

    return {
      plotName: plot.name,
      description: plot.description || '',
      intent: plot.intent,
      score: plot.plot_score,
      createdByName: plot.created_by_name,
      goal: plot.goal,

      durationLabel: formatDuration(plot.duration_days),
      totalTasks: tasks.length,
      completedTasks,
      completionPct: tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0,
      totalHours,
      riskCount: (plot.risks || []).length,

      groups,
      risks: plot.risks || [],
      tags: plot.tags || [],
      topArtifacts,
      totalArtifacts: artifacts.length,
    }
  }, [data, artifacts])
}

// =============================================================================
// SCROLL REVEAL HOOK
// =============================================================================

export function useScrollReveal(animated: boolean = true) {
  const ref = useRef<HTMLDivElement>(null)
  const [isVisible, setIsVisible] = useState(!animated)

  useEffect(() => {
    if (!animated) {
      setIsVisible(true)
      return
    }

    const el = ref.current
    if (!el) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.1 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [animated])

  return { ref, isVisible }
}
