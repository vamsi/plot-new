// =============================================================================
// OUTLINE RISKS SECTION
// Displays plan risks with severity indicators
// Editable when onRisksChange callback is provided
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { AlertIcon } from '@/components/icons'
import { Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useScrollReveal } from './use-outline-data'
import { InlineEdit } from './inline-edit'
import type { Risk } from '@/types'

// =============================================================================
// RISK LEVEL CONFIG
// =============================================================================

const RISK_LEVELS = [
  { value: 'high', label: 'High', className: 'text-destructive' },
  { value: 'medium', label: 'Medium', className: 'text-yellow-600' },
  { value: 'low', label: 'Low', className: 'text-muted-foreground' },
] as const

function riskColor(level: string) {
  return RISK_LEVELS.find(r => r.value === level)?.className ?? 'text-muted-foreground'
}

// =============================================================================
// PROPS
// =============================================================================

interface OutlineRisksProps {
  risks: Risk[]
  animated?: boolean
  onRisksChange?: (risks: Risk[]) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlineRisks({ risks, animated = true, onRisksChange }: OutlineRisksProps) {
  const { ref, isVisible } = useScrollReveal(animated)
  const [editingNewIndex, setEditingNewIndex] = useState<number | null>(null)
  const newRiskRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to newly added risk
  useEffect(() => {
    if (editingNewIndex !== null && newRiskRef.current) {
      newRiskRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [editingNewIndex])

  // Hide section when no risks and not editable
  if (risks.length === 0 && !onRisksChange) return null

  const highCount = risks.filter(r => r.level === 'high').length
  const mediumCount = risks.filter(r => r.level === 'medium').length
  const lowCount = risks.length - highCount - mediumCount

  const updateRisk = (index: number, updates: Partial<Risk>) => {
    if (!onRisksChange) return
    const updated = risks.map((r, i) => i === index ? { ...r, ...updates } : r)
    onRisksChange(updated)
  }

  const removeRisk = (index: number) => {
    if (!onRisksChange) return
    onRisksChange(risks.filter((_, i) => i !== index))
    if (editingNewIndex === index) setEditingNewIndex(null)
  }

  const addRisk = () => {
    if (!onRisksChange) return
    const newRisks = [...risks, { level: 'medium' as const, text: '' }]
    onRisksChange(newRisks)
    setEditingNewIndex(newRisks.length - 1)
  }

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-200',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="max-w-4xl mx-auto px-5 pb-12">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide">
            Risks & Considerations
          </h2>
          <div className="flex items-center gap-2">
            {highCount > 0 && (
              <Badge variant="destructive" className="text-xs">{highCount} high</Badge>
            )}
            {mediumCount > 0 && (
              <Badge variant="warning" className="text-xs">{mediumCount} medium</Badge>
            )}
            {lowCount > 0 && (
              <Badge variant="muted" className="text-xs">{lowCount} low</Badge>
            )}
          </div>
        </div>

        {risks.length > 0 ? (
          <div className="border border-border rounded-xl bg-card divide-y divide-border">
            {risks.map((risk, index) => (
              <div
                key={`${risk.level}-${index}`}
                ref={editingNewIndex === index ? newRiskRef : undefined}
                className="flex items-start gap-3 p-4 group"
              >
                {/* Severity icon — clickable dropdown if editable */}
                {onRisksChange ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="mt-0.5 flex-shrink-0 cursor-pointer hover:opacity-70 transition-opacity" title="Change severity">
                        <AlertIcon size={14} className={riskColor(risk.level)} />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-28">
                      {RISK_LEVELS.map(({ value, label, className }) => (
                        <DropdownMenuItem
                          key={value}
                          onClick={() => updateRisk(index, { level: value })}
                          className="text-xs"
                        >
                          <span className={className}>{label}</span>
                          {risk.level === value && <span className="ml-auto text-primary">✓</span>}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : (
                  <AlertIcon
                    size={14}
                    className={cn('mt-0.5 flex-shrink-0', riskColor(risk.level))}
                  />
                )}

                {/* Risk text — inline editable or plain */}
                <div className="flex-1 min-w-0">
                  {onRisksChange ? (
                    <InlineEdit
                      value={risk.text}
                      onSave={(text) => {
                        updateRisk(index, { text })
                        if (editingNewIndex === index) setEditingNewIndex(null)
                      }}
                      multiline
                      placeholder="Describe the risk..."
                      displayClassName="text-sm text-foreground leading-relaxed"
                      allowEmpty
                      autoEdit={editingNewIndex === index}
                    />
                  ) : (
                    <p className="text-sm text-foreground leading-relaxed">{risk.text}</p>
                  )}
                  {risk.phase && (
                    <span className="text-xs text-muted-foreground mt-1 block">{risk.phase}</span>
                  )}
                </div>

                {/* Trash button on hover */}
                {onRisksChange && (
                  <button
                    onClick={() => removeRisk(index)}
                    className="mt-0.5 flex-shrink-0 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all"
                    title="Remove risk"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          /* Empty state — only shown when editable (non-editable returns null above) */
          <div className="border border-dashed border-border rounded-xl p-8 text-center">
            <p className="text-sm text-muted-foreground mb-3">No risks identified</p>
          </div>
        )}

        {/* Add risk button */}
        {onRisksChange && (
          <button
            onClick={addRisk}
            className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <Plus size={14} />
            Add risk
          </button>
        )}
      </div>
    </div>
  )
}
