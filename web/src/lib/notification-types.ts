// =============================================================================
// NOTIFICATION TYPE CONFIG — Shared icon/color mapping and utilities
// =============================================================================

import {
  Bell,
  Check,
  Clock,
  AlertTriangle,
  Sparkles,
  PartyPopper,
  Inbox,
  UserPlus,
  CheckCircle2,
  Share2,
} from 'lucide-react'

export const NOTIFICATION_TYPE_CONFIG: Record<string, { icon: typeof Bell; color: string }> = {
  deadline_approaching: { icon: Clock, color: 'text-amber-500' },
  tasks_overdue: { icon: AlertTriangle, color: 'text-red-500' },
  progress_report: { icon: Check, color: 'text-blue-500' },
  artifact_suggestion: { icon: Sparkles, color: 'text-purple-500' },
  dependency_unblocked: { icon: Check, color: 'text-emerald-500' },
  milestone_reached: { icon: PartyPopper, color: 'text-emerald-500' },
  stale_plot: { icon: Inbox, color: 'text-amber-500' },
  collaborator_activity: { icon: Check, color: 'text-blue-500' },
  task_assigned: { icon: UserPlus, color: 'text-indigo-500' },
  task_completed: { icon: CheckCircle2, color: 'text-emerald-500' },
  comment_added: { icon: Bell, color: 'text-blue-500' },
  collaborator_joined: { icon: UserPlus, color: 'text-violet-500' },
  plot_shared: { icon: Share2, color: 'text-cyan-500' },
}

export function timeAgo(dateStr: string): string {
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000)
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`
  return new Date(dateStr).toLocaleDateString()
}
