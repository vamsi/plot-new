// =============================================================================
// CREW BAR — Bottom bar showing plot crew members with status
// =============================================================================

import { memo, useEffect } from 'react'
import { useCrewStore } from '@/stores/crew-store'
import { cn } from '@/lib/utils'
import { Loader2 } from 'lucide-react'
import type { CrewMember } from '@/types'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'

function isRecentlyActive(member: CrewMember): boolean {
  if (!member.last_run_at) return false
  const lastRun = new Date(member.last_run_at)
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000)
  return lastRun > hourAgo
}

interface CrewBarProps {
  plotId: string
  onMemberClick?: (role: string) => void
}

export const CrewBar = memo(function CrewBar({ plotId, onMemberClick }: CrewBarProps) {
  const { members, loading, fetchCrew, selectedRole } = useCrewStore()

  useEffect(() => {
    if (plotId) fetchCrew(plotId)
  }, [plotId, fetchCrew])

  if (loading && members.length === 0) {
    return (
      <div className="flex items-center justify-center gap-2 px-3 py-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" />
        <span>Loading crew...</span>
      </div>
    )
  }

  if (members.length === 0) return null

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex items-center gap-1 px-2 py-1">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mr-1">
          Crew
        </span>
        {members.map((member) => {
          const active = isRecentlyActive(member)
          const isSelected = selectedRole === member.role
          return (
            <Tooltip key={member.id}>
              <TooltipTrigger asChild>
                <button
                  onClick={() => onMemberClick?.(member.role)}
                  className={cn(
                    'relative flex items-center gap-1.5 px-2 py-1 rounded-md text-xs transition-all',
                    'hover:bg-muted/60',
                    isSelected && 'bg-muted ring-1 ring-border',
                    !member.is_enabled && 'opacity-40',
                  )}
                >
                  <span className="text-sm">{member.icon}</span>
                  <span className="text-xs font-medium text-muted-foreground hidden sm:inline">
                    {member.name}
                  </span>
                  {/* Status dot */}
                  <span
                    className={cn(
                      'absolute -top-0.5 -right-0.5 size-2 rounded-full border border-background',
                      active ? 'bg-green-500' : 'bg-muted-foreground/30',
                    )}
                  />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                <div className="font-medium">{member.icon} {member.name}</div>
                <div className="text-muted-foreground">{member.agent_description}</div>
                {member.run_count > 0 && (
                  <div className="text-muted-foreground mt-0.5">
                    {member.run_count} runs
                    {active && ' · Active'}
                  </div>
                )}
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>
    </TooltipProvider>
  )
})
