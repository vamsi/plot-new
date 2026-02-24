import { useState } from 'react'
import { cn } from '@/lib/utils'
import { CopyIcon, CheckIcon, AlertIcon, SparkIcon } from '@/components/icons'
import type { SkillResultData } from './types'

interface SkillResultCardProps {
  skillResult: SkillResultData
}

export function SkillResultCard({ skillResult }: SkillResultCardProps) {
  switch (skillResult.skill) {
    case 'progress':
      return <ProgressResultCard data={skillResult.data} />
    case 'research':
      return <ResearchResultCard data={skillResult.data} taskTitle={skillResult.task_title} />
    case 'review':
      return <ReviewResultCard data={skillResult.data} />
    case 'communicate':
      return <CommunicateResultCard data={skillResult.data} />
    default:
      return null
  }
}

// =============================================================================
// PROGRESS
// =============================================================================

function ProgressResultCard({ data }: { data: Record<string, unknown> }) {
  const score = (data.health_score as number) || 0
  const label = (data.health_label as string) || 'unknown'
  const insights = (data.insights as Array<Record<string, unknown>>) || []

  const color = score >= 70 ? 'text-green-500' : score >= 40 ? 'text-yellow-500' : 'text-red-500'
  const bgColor = score >= 70 ? 'bg-green-500/10' : score >= 40 ? 'bg-yellow-500/10' : 'bg-red-500/10'
  const circumference = 2 * Math.PI * 18
  const offset = circumference - (score / 100) * circumference

  const labelMap: Record<string, string> = {
    on_track: 'On Track',
    at_risk: 'At Risk',
    behind: 'Behind',
    ahead: 'Ahead',
    completed: 'Completed',
  }

  return (
    <div className="mt-2 rounded-lg border border-border bg-card p-3 space-y-2.5">
      <div className="flex items-center gap-3">
        <div className="relative w-10 h-10 flex-shrink-0">
          <svg className="w-10 h-10 -rotate-90" viewBox="0 0 40 40">
            <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="3" className="text-muted/30" />
            <circle
              cx="20" cy="20" r="18" fill="none" strokeWidth="3" strokeLinecap="round"
              stroke="currentColor"
              className={color}
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              style={{ transition: 'stroke-dashoffset 0.5s ease' }}
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-[11px] font-bold text-foreground">{score}</span>
          </div>
        </div>
        <div>
          <span className={cn('text-[11px] font-medium px-1.5 py-0.5 rounded-md', bgColor, color)}>
            {labelMap[label] || label}
          </span>
        </div>
      </div>
      {insights.slice(0, 3).map((insight, i) => {
        const severity = insight.severity as string
        const severityColor = severity === 'critical' ? 'text-red-500' : severity === 'warning' ? 'text-yellow-500' : 'text-blue-500'
        return (
          <div key={i} className="flex items-start gap-2 text-xs">
            <AlertIcon size={11} className={cn('mt-0.5 flex-shrink-0', severityColor)} />
            <div>
              <span className="font-medium text-foreground">{insight.title as string}</span>
              <span className="text-muted-foreground ml-1">{insight.detail as string}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// =============================================================================
// RESEARCH
// =============================================================================

function ResearchResultCard({ data, taskTitle }: { data: Record<string, unknown>; taskTitle?: string }) {
  const subtasks = (data.subtasks as Array<Record<string, unknown>>) || []
  const totalHours = (data.estimated_total_hours as number) || 0
  const recommendations = (data.recommendations as string[]) || []

  return (
    <div className="mt-2 rounded-lg border border-border bg-card p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-foreground">
          {taskTitle ? `Breakdown: ${taskTitle}` : 'Task Breakdown'}
        </span>
        <span className="text-[10px] text-muted-foreground">{totalHours}h total</span>
      </div>
      <div className="space-y-1">
        {subtasks.slice(0, 5).map((st, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <div className="w-1 h-1 rounded-full bg-primary/50 flex-shrink-0" />
            <span className="text-foreground font-medium truncate flex-1">{st.title as string}</span>
            <span className="text-muted-foreground text-[10px] flex-shrink-0">~{st.estimate_hours as number}h</span>
          </div>
        ))}
        {subtasks.length > 5 && (
          <span className="text-[10px] text-muted-foreground">+{subtasks.length - 5} more</span>
        )}
      </div>
      {recommendations.length > 0 && (
        <div className="pt-1 border-t border-border">
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Recommendations</span>
          {recommendations.slice(0, 2).map((r, i) => (
            <div key={i} className="flex items-start gap-1.5 text-xs mt-0.5">
              <SparkIcon size={10} className="text-primary mt-0.5 flex-shrink-0" />
              <span className="text-muted-foreground">{r}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// REVIEW
// =============================================================================

function ReviewResultCard({ data }: { data: Record<string, unknown> }) {
  const score = (data.score as number) || 0
  const verdict = (data.verdict as string) || 'unknown'
  const issues = (data.issues as Array<Record<string, unknown>>) || []
  const strengths = (data.strengths as string[]) || []

  const verdictColor = verdict === 'approved' ? 'text-green-500 bg-green-500/10'
    : verdict === 'needs_revision' ? 'text-yellow-500 bg-yellow-500/10'
    : 'text-red-500 bg-red-500/10'

  const verdictLabel: Record<string, string> = {
    approved: 'Approved',
    needs_revision: 'Needs Revision',
    major_issues: 'Major Issues',
  }

  return (
    <div className="mt-2 rounded-lg border border-border bg-card p-3 space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-sm font-bold text-foreground">{score}/100</span>
        <span className={cn('text-[11px] font-medium px-1.5 py-0.5 rounded-md', verdictColor)}>
          {verdictLabel[verdict] || verdict}
        </span>
      </div>
      {issues.length > 0 && (
        <div className="space-y-1">
          {issues.slice(0, 3).map((issue, i) => {
            const severity = issue.severity as string
            const sevColor = severity === 'critical' ? 'text-red-500' : severity === 'warning' ? 'text-yellow-500' : 'text-blue-400'
            return (
              <div key={i} className="flex items-start gap-2 text-xs">
                <AlertIcon size={11} className={cn('mt-0.5 flex-shrink-0', sevColor)} />
                <span className="text-foreground">{issue.title as string}</span>
              </div>
            )
          })}
        </div>
      )}
      {strengths.length > 0 && (
        <div className="space-y-0.5">
          {strengths.slice(0, 2).map((s, i) => (
            <div key={i} className="flex items-start gap-2 text-xs">
              <CheckIcon size={11} className="mt-0.5 flex-shrink-0 text-green-500" />
              <span className="text-muted-foreground">{s}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// COMMUNICATE
// =============================================================================

function CommunicateResultCard({ data }: { data: Record<string, unknown> }) {
  const [copied, setCopied] = useState(false)
  const title = (data.title as string) || 'Communication'
  const content = (data.content as string) || ''
  const commType = (data.type as string) || ''

  const typeLabel: Record<string, string> = {
    status_update: 'Status Update',
    stakeholder_report: 'Stakeholder Report',
    handoff: 'Handoff Document',
    meeting_agenda: 'Meeting Agenda',
    summary: 'Summary',
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* ignore */ }
  }

  return (
    <div className="mt-2 rounded-lg border border-border bg-card p-3 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium text-foreground">{title}</span>
          {commType && (
            <span className="text-[10px] text-muted-foreground px-1.5 py-0.5 rounded bg-muted">
              {typeLabel[commType] || commType}
            </span>
          )}
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors px-1.5 py-0.5 rounded hover:bg-muted"
        >
          {copied ? <CheckIcon size={10} className="text-green-500" /> : <CopyIcon size={10} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}
