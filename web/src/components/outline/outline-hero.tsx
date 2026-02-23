// =============================================================================
// OUTLINE HERO SECTION
// Large serif plot title, intent badge, emoji icon, key metadata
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
  build: 'Build',
  launch: 'Product Launch',
  campaign: 'Campaign',
  pipeline: 'Pipeline',
  roadmap: 'Roadmap',
  ops: 'Operations',
  event: 'Event',
  create: 'Creative',
  learn: 'Learning',
  personal: 'Personal',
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
  onNameChange,
  onDescriptionChange,
  onIntentChange,
  onTagsChange,
  onIconChange,
}: OutlineHeroProps) {
  const { ref, isVisible } = useScrollReveal(animated)

  const metaParts: string[] = []
  if (durationLabel) metaParts.push(durationLabel)
  metaParts.push(`${completedTasks}/${totalTasks} tasks`)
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
            <div className="mb-3">
              <EmojiPickerPopover
                value={icon}
                onChange={onIconChange}
                onRemove={() => onIconChange(null)}
                size="lg"
              />
            </div>
          ) : icon ? (
            <div className="mb-3">
              <span className="text-5xl leading-none">{icon}</span>
            </div>
          ) : null}
        </div>

        {/* Plot name */}
        {onNameChange ? (
          <h1 className="mb-4">
            <InlineEdit
              value={plotName}
              onSave={onNameChange}
              displayClassName="font-serif text-4xl sm:text-5xl font-bold text-foreground tracking-tight leading-[1.1]"
              placeholder="Untitled Plot"
            />
          </h1>
        ) : (
          <h1 className="font-serif text-4xl sm:text-5xl font-bold text-foreground tracking-tight leading-[1.1] mb-4">
            {plotName}
          </h1>
        )}

        {/* Description */}
        {onDescriptionChange ? (
          <div className="mb-6">
            <InlineEdit
              value={description}
              onSave={onDescriptionChange}
              multiline
              placeholder="Add a description..."
              displayClassName="text-lg text-muted-foreground leading-relaxed max-w-2xl"
              allowEmpty
            />
          </div>
        ) : description ? (
          <p className="text-lg text-muted-foreground leading-relaxed max-w-2xl mb-6">
            {description}
          </p>
        ) : null}

        {/* Metadata row */}
        <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
          {onIntentChange ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="hover:text-foreground transition-colors cursor-pointer">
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
            <span>{INTENT_LABELS[intent] || intent}</span>
          ) : null}
          {intent && <span className="text-border">·</span>}
          {metaParts.map((part, i) => (
            <span key={i} className="flex items-center gap-2">
              {i > 0 && <span className="text-border">·</span>}
              {part}
            </span>
          ))}
          {createdByName && (
            <span className="flex items-center gap-2">
              <span className="text-border">·</span>
              by {createdByName}
            </span>
          )}
          {(tags.length > 0 || onTagsChange) && (
            <>
              <span className="text-border">·</span>
              {onTagsChange ? (
                <Popover>
                  <PopoverTrigger asChild>
                    <button className="hover:text-foreground transition-colors cursor-pointer">
                      {tags.length > 0 ? tags.slice(0, 3).join(', ') : 'Add tags'}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-56 p-3">
                    <TagsEditor tags={tags} onChange={onTagsChange} />
                  </PopoverContent>
                </Popover>
              ) : (
                <span>{tags.slice(0, 3).join(', ')}</span>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
