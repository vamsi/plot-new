import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { SparkIcon, PlusIcon, TrashIcon, CheckIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

export interface ProposalChange {
  type: 'remove' | 'modify' | 'add'
  title: string
  index: number
}

interface ProposalCardProps {
  proposalId: string
  summary: string
  changes: ProposalChange[]
  applied?: boolean
  rejected?: boolean
  onAcceptAll: (proposalId: string) => void
  onAcceptSelected: (proposalId: string, indices: number[]) => void
  onReject: (proposalId: string) => void
  loading?: boolean
}

export function ProposalCard({
  proposalId,
  summary,
  changes,
  applied,
  rejected,
  onAcceptAll,
  onAcceptSelected,
  onReject,
  loading,
}: ProposalCardProps) {
  const [selected, setSelected] = useState<Set<number>>(() => new Set(changes.map(c => c.index)))

  if (applied) {
    const addCount = changes.filter(c => c.type === 'add').length
    const modifyCount = changes.filter(c => c.type === 'modify').length
    const removeCount = changes.filter(c => c.type === 'remove').length

    return (
      <div className="mt-2 rounded-lg border border-green-500/20 bg-green-500/5 p-3">
        <div className="flex items-center gap-2 mb-2">
          <CheckIcon size={12} className="text-green-500" />
          <span className="text-xs text-green-600 dark:text-green-400 font-medium">
            Changes applied
          </span>
          <div className="flex items-center gap-1.5 ml-auto">
            {addCount > 0 && (
              <span className="text-[10px] font-medium text-green-600">+{addCount}</span>
            )}
            {modifyCount > 0 && (
              <span className="text-[10px] font-medium text-amber-600">~{modifyCount}</span>
            )}
            {removeCount > 0 && (
              <span className="text-[10px] font-medium text-red-600">-{removeCount}</span>
            )}
          </div>
        </div>
        <div className="space-y-0.5 max-h-[200px] overflow-y-auto overflow-x-auto">
          {changes.map((change) => (
            <div key={change.index} className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground whitespace-nowrap">
              <ChangeIcon type={change.type} />
              <span>{change.title}</span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (rejected) {
    const addCount = changes.filter(c => c.type === 'add').length
    const modifyCount = changes.filter(c => c.type === 'modify').length
    const removeCount = changes.filter(c => c.type === 'remove').length

    return (
      <div className="mt-2 rounded-lg border border-red-500/20 bg-red-500/5 p-3">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-xs text-red-600 dark:text-red-400 font-medium">
            Changes rejected
          </span>
          <div className="flex items-center gap-1.5 ml-auto">
            {addCount > 0 && (
              <span className="text-[10px] font-medium text-green-600">+{addCount}</span>
            )}
            {modifyCount > 0 && (
              <span className="text-[10px] font-medium text-amber-600">~{modifyCount}</span>
            )}
            {removeCount > 0 && (
              <span className="text-[10px] font-medium text-red-600">-{removeCount}</span>
            )}
          </div>
        </div>
        <div className="space-y-0.5 max-h-[200px] overflow-y-auto overflow-x-auto">
          {changes.map((change) => (
            <div key={change.index} className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground whitespace-nowrap">
              <ChangeIcon type={change.type} />
              <span>{change.title}</span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  const toggleItem = (index: number) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const allSelected = selected.size === changes.length
  const selectedCount = selected.size

  const handleAccept = () => {
    if (allSelected) {
      onAcceptAll(proposalId)
    } else {
      onAcceptSelected(proposalId, Array.from(selected))
    }
  }

  return (
    <div className="mt-2 rounded-lg border border-primary/20 bg-primary/5 p-3">
      <p className="text-xs text-foreground leading-relaxed mb-2.5">{summary}</p>

      {/* Change list */}
      <div className="max-h-[200px] overflow-y-auto overflow-x-auto space-y-1 mb-3">
        {changes.map((change) => (
          <label
            key={change.index}
            className={cn(
              'flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer transition-colors text-xs whitespace-nowrap',
              selected.has(change.index)
                ? 'bg-background/80'
                : 'bg-transparent opacity-60'
            )}
          >
            <input
              type="checkbox"
              checked={selected.has(change.index)}
              onChange={() => toggleItem(change.index)}
              className="rounded border-border text-primary focus:ring-primary/20 h-3.5 w-3.5"
            />
            <ChangeIcon type={change.type} />
            <span>{change.title}</span>
          </label>
        ))}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          disabled={selectedCount === 0 || loading}
          onClick={handleAccept}
          className="h-7 text-xs"
        >
          {loading ? (
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
              Applying...
            </span>
          ) : (
            allSelected ? 'Accept All' : `Accept ${selectedCount}`
          )}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={loading}
          onClick={() => onReject(proposalId)}
          className="h-7 text-xs text-muted-foreground hover:text-foreground"
        >
          Reject
        </Button>
      </div>
    </div>
  )
}

function ChangeIcon({ type }: { type: 'remove' | 'modify' | 'add' }) {
  switch (type) {
    case 'remove':
      return <TrashIcon size={11} className="text-red-500 flex-shrink-0" />
    case 'modify':
      return <SparkIcon size={11} className="text-amber-500 flex-shrink-0" />
    case 'add':
      return <PlusIcon size={11} className="text-green-500 flex-shrink-0" />
  }
}
