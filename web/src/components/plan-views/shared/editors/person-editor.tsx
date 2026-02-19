// =============================================================================
// PERSON EDITOR
// =============================================================================

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { CheckIcon, UserIcon } from '@/components/icons'
import type { PlanCollaborator } from '@/types'
import type { BaseEditorProps } from '../types'

interface PersonEditorProps extends BaseEditorProps {
  collaborators: PlanCollaborator[]
}

function getInitials(name?: string, email?: string) {
  if (name) return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
  return (email || '?')[0].toUpperCase()
}

export function PersonEditor({ value, onValueChange, variant, collaborators }: PersonEditorProps) {
  const resolvedCollaborators = collaborators.filter(c => !c.is_pending)
  const selectedUserId = value?.user_id
  const selectedCollab = resolvedCollaborators.find(c => c.user_id === selectedUserId)

  const renderTrigger = () => {
    if (variant === 'compact' || variant === 'cell') {
      if (selectedCollab) {
        return (
          <button className="flex items-center gap-1.5">
            <div className="w-4 h-4 rounded-full bg-primary/10 flex items-center justify-center">
              <span className="text-[7px] font-medium text-primary">
                {getInitials(selectedCollab.user?.full_name, selectedCollab.user?.email)}
              </span>
            </div>
            {variant === 'compact' && (
              <span className="text-xs truncate max-w-[60px]">
                {selectedCollab.user?.full_name?.split(' ')[0] || selectedCollab.user?.email?.split('@')[0]}
              </span>
            )}
          </button>
        )
      }
      return (
        <button className="text-xs text-muted-foreground/50">
          <UserIcon size={14} className="opacity-60" />
        </button>
      )
    }

    // full variant
    if (selectedCollab) {
      return (
        <button className="flex items-center gap-1.5 hover:bg-muted/50 rounded px-1 -mx-1 transition-colors w-full py-0.5">
          <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center">
            <span className="text-[8px] font-medium text-primary">
              {getInitials(selectedCollab.user?.full_name, selectedCollab.user?.email)}
            </span>
          </div>
          <span className="text-sm text-foreground truncate">{selectedCollab.user?.full_name || selectedCollab.user?.email}</span>
        </button>
      )
    }
    return (
      <button className="text-sm text-muted-foreground hover:text-foreground transition-colors px-1 -mx-1">
        Empty
      </button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{renderTrigger()}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel className="text-xs">Select person</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {resolvedCollaborators.length === 0 ? (
          <DropdownMenuItem disabled className="text-xs text-muted-foreground italic">
            No collaborators
          </DropdownMenuItem>
        ) : (
          resolvedCollaborators.map(collab => (
            <DropdownMenuItem
              key={collab.id}
              onClick={() => onValueChange({ value_user_id: collab.user_id! })}
              className="flex items-center gap-2"
            >
              <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                <span className="text-[8px] font-medium text-primary">
                  {getInitials(collab.user?.full_name, collab.user?.email)}
                </span>
              </div>
              <span className="text-sm truncate">{collab.user?.full_name || collab.user?.email}</span>
              {selectedUserId === collab.user_id && <CheckIcon size={12} className="ml-auto text-primary flex-shrink-0" />}
            </DropdownMenuItem>
          ))
        )}
        {selectedUserId && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onValueChange(null)}
              className="text-muted-foreground"
            >
              Clear
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
