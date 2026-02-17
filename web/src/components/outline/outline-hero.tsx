// =============================================================================
// OUTLINE HERO SECTION
// Large serif plan title, intent badge, score ring, key metadata
// Editable when callback props are provided (authenticated PlanPage)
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
// SCORE RING (SVG)
// =============================================================================

function ScoreRing({ score }: { score: number }) {
  const radius = 22
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (score / 100) * circumference

  const color =
    score >= 80 ? 'hsl(142, 71%, 45%)' :
    score >= 60 ? 'hsl(38, 92%, 50%)' :
    'hsl(0, 84%, 60%)'

  return (
    <div className="relative flex items-center justify-center" title={`Plan score: ${score}/100`}>
      <svg width="56" height="56" viewBox="0 0 56 56" className="-rotate-90">
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          className="text-border"
        />
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="3"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-1000 ease-out"
        />
      </svg>
      <span className="absolute text-sm font-semibold text-foreground">{score}</span>
    </div>
  )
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
  planName: string
  description: string
  intent?: string
  score?: number
  durationLabel: string
  totalTasks: number
  completedTasks: number
  totalBudgetFormatted: string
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
  planName,
  description,
  intent,
  score,
  durationLabel,
  totalTasks,
  completedTasks,
  totalBudgetFormatted,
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
  if (totalBudgetFormatted) metaParts.push(totalBudgetFormatted)

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="max-w-4xl mx-auto px-5 pt-14 pb-10 sm:pt-20 sm:pb-14">
        {/* Intent badge + Tags + Score */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            {/* Intent badge */}
            {onIntentChange ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="cursor-pointer">
                    <Badge variant="secondary" className="text-xs font-medium hover:bg-secondary/80 transition-colors">
                      {intent ? (INTENT_LABELS[intent] || intent) : 'Set intent'}
                    </Badge>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-40">
                  {Object.entries(INTENT_LABELS).map(([key, label]) => (
                    <DropdownMenuItem
                      key={key}
                      onClick={() => onIntentChange(key)}
                      className="text-xs"
                    >
                      {label}
                      {intent === key && <span className="ml-auto text-primary">✓</span>}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : intent ? (
              <Badge variant="secondary" className="text-xs font-medium">
                {INTENT_LABELS[intent] || intent}
              </Badge>
            ) : null}

            {/* Tags */}
            {onTagsChange ? (
              <Popover>
                <PopoverTrigger asChild>
                  <button className="hidden sm:flex items-center gap-2 cursor-pointer">
                    {tags.length > 0 ? (
                      tags.slice(0, 3).map(tag => (
                        <Badge key={tag} variant="outline" className="text-xs hover:bg-muted/50 transition-colors">
                          {tag}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground/50 italic hover:text-muted-foreground transition-colors">
                        Add tags
                      </span>
                    )}
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-56 p-3">
                  <TagsEditor tags={tags} onChange={onTagsChange} />
                </PopoverContent>
              </Popover>
            ) : tags.length > 0 ? (
              <div className="hidden sm:flex items-center gap-2">
                {tags.slice(0, 3).map(tag => (
                  <Badge key={tag} variant="outline" className="text-xs">
                    {tag}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>
          {score != null && score > 0 && <ScoreRing score={score} />}
        </div>

        {/* Plan emoji icon */}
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

        {/* Plan name */}
        {onNameChange ? (
          <h1 className="mb-4">
            <InlineEdit
              value={planName}
              onSave={onNameChange}
              displayClassName="font-serif text-4xl sm:text-5xl font-bold text-foreground tracking-tight leading-[1.1]"
              placeholder="Untitled Plan"
            />
          </h1>
        ) : (
          <h1 className="font-serif text-4xl sm:text-5xl font-bold text-foreground tracking-tight leading-[1.1] mb-4">
            {planName}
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
        </div>
      </div>
    </div>
  )
}
