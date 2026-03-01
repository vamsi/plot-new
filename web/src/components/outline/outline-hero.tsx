// =============================================================================
// OUTLINE HERO SECTION
// Clean gradient hero with title, intent badge, emoji icon, meta pills
// Editable when callback props are provided (authenticated PlotPage)
// =============================================================================

import { useState } from 'react'
import { X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useScrollReveal } from './use-outline-data'
import { InlineEdit } from './inline-edit'
import { EmojiPickerPopover } from '@/components/emoji-picker-popover'

// =============================================================================
// INTENT DISPLAY MAP
// =============================================================================

const INTENT_LABELS: Record<string, string> = {
  build: 'Build Project',
  launch: 'Product Launch',
  campaign: 'Campaign',
  pipeline: 'Pipeline',
  roadmap: 'Roadmap',
  ops: 'Operations',
  event: 'Event Planning',
  create: 'Creative Project',
  learn: 'Learning Path',
  research: 'Research & Analysis',
  travel: 'Travel Plan',
  personal: 'Personal Plan',
}


// =============================================================================
// TAGS EDITOR POPOVER
// =============================================================================

function TagsEditor({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [newTag, setNewTag] = useState('')

  const addTag = () => {
    const trimmed = newTag.trim()
    if (trimmed && !tags.includes(trimmed)) {
      onChange([...tags, trimmed])
      setNewTag('')
    }
  }

  const removeTag = (tag: string) => {
    onChange(tags.filter(t => t !== tag))
  }

  return (
    <div className="space-y-2">
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map(tag => (
            <Badge key={tag} variant="outline" className="gap-1 text-xs pr-1">
              {tag}
              <button
                onClick={() => removeTag(tag)}
                className="ml-0.5 hover:text-destructive transition-colors"
              >
                <X size={10} />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <input
        type="text"
        value={newTag}
        onChange={(e) => setNewTag(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); addTag() }
        }}
        placeholder="Add tag..."
        className="w-full h-7 px-2 text-xs bg-secondary rounded border-none outline-hidden focus:ring-2 focus:ring-primary/50"
      />
    </div>
  )
}

// =============================================================================
// META PILL — solid, not translucent
// =============================================================================

function MetaPill({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) {
  const Comp = onClick ? 'button' : 'span'
  return (
    <Comp
      onClick={onClick}
      className={cn(
        'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-muted text-muted-foreground border border-border',
        onClick && 'cursor-pointer hover:bg-accent hover:text-foreground transition-colors',
      )}
    >
      {children}
    </Comp>
  )
}

// =============================================================================
// PROPS
// =============================================================================

interface OutlineHeroProps {
  plotName: string
  description: string
  intent?: string
  durationLabel: string
  totalTasks: number
  completedTasks: number
  createdByName?: string
  tags: string[]
  animated?: boolean
  icon?: string | null
  plotScore?: number
  // Edit callbacks (optional — absent means read-only)
  onNameChange?: (name: string) => void
  onDescriptionChange?: (description: string) => void
  onIntentChange?: (intent: string) => void
  onTagsChange?: (tags: string[]) => void
  onIconChange?: (icon: string | null) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlineHero({
  plotName,
  description,
  intent,
  durationLabel,
  totalTasks,
  completedTasks,
  createdByName,
  tags,
  animated = true,
  icon,
  plotScore,
  onNameChange,
  onDescriptionChange,
  onIntentChange,
  onTagsChange,
  onIconChange,
}: OutlineHeroProps) {
  const { ref, isVisible } = useScrollReveal(animated)

  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="outline-section pt-10 pb-8 sm:pt-14 sm:pb-10">
          {/* Plot emoji icon */}
          <div className="group">
            {onIconChange ? (
              <div className="mb-4">
                <EmojiPickerPopover
                  value={icon}
                  onChange={onIconChange}
                  onRemove={() => onIconChange(null)}
                  size="lg"
                />
              </div>
            ) : icon ? (
              <div className="mb-4">
                <span className="text-5xl sm:text-6xl leading-none">{icon}</span>
              </div>
            ) : null}
          </div>

          {/* Intent badge */}
          {(intent || onIntentChange) && (
            <div className="mb-4">
              {onIntentChange ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-muted text-muted-foreground border border-border hover:bg-accent hover:text-foreground transition-colors cursor-pointer">
                      {intent ? (INTENT_LABELS[intent] || intent) : 'Set type'}
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40">
                    {Object.entries(INTENT_LABELS).map(([key, label]) => (
                      <DropdownMenuItem key={key} onClick={() => onIntentChange(key)} className="text-xs">
                        {label}
                        {intent === key && <span className="ml-auto text-primary">✓</span>}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : intent ? (
                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-muted text-muted-foreground border border-border">
                  {INTENT_LABELS[intent] || intent}
                </span>
              ) : null}
            </div>
          )}

          {/* Plot name */}
          {onNameChange ? (
            <h1 className="mb-4">
              <InlineEdit
                value={plotName}
                onSave={onNameChange}
                displayClassName="display-title"
                placeholder="Untitled Plot"
              />
            </h1>
          ) : (
            <h1 className="display-title mb-4">
              {plotName}
            </h1>
          )}

          {/* Description */}
          {onDescriptionChange ? (
            <div className="mb-6 max-w-3xl">
              <InlineEdit
                value={description}
                onSave={onDescriptionChange}
                multiline
                placeholder="Add a description..."
                displayClassName="display-subtitle"
                allowEmpty
              />
            </div>
          ) : description ? (
            <p className="display-subtitle mb-6 max-w-3xl">
              {description}
            </p>
          ) : null}

          {/* Metadata pills */}
          <div className="flex flex-wrap items-center gap-2">
            {durationLabel && <MetaPill>{durationLabel}</MetaPill>}
            <MetaPill>{totalTasks} tasks</MetaPill>
            {completionPct > 0 && <MetaPill>{completionPct}% complete</MetaPill>}
            {plotScore != null && plotScore > 0 && <MetaPill>Score: {plotScore}/100</MetaPill>}
            {createdByName && <MetaPill>by {createdByName}</MetaPill>}

            {onTagsChange ? (
              <Popover>
                <PopoverTrigger asChild>
                  <span className="inline-flex flex-wrap gap-2">
                    {tags.length > 0 ? (
                      tags.slice(0, 3).map(tag => (
                        <MetaPill key={tag}>{tag}</MetaPill>
                      ))
                    ) : (
                      <MetaPill onClick={() => {}}>Add tags</MetaPill>
                    )}
                  </span>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-56 p-3">
                  <TagsEditor tags={tags} onChange={onTagsChange} />
                </PopoverContent>
              </Popover>
            ) : (
              tags.slice(0, 3).map(tag => (
                <MetaPill key={tag}>{tag}</MetaPill>
              ))
            )}
          </div>
      </div>
    </div>
  )
}
