// =============================================================================
// INLINE CARD DETAIL COMPONENT
// Card detail view rendered inline within the PlanPage (no separate page)
// =============================================================================

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { ChevronLeftIcon } from '@/components/icons'
import { CardDetails } from './card-details'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { usePlanStore } from '@/stores/plan-store'
import { Loader2, Trash2 } from 'lucide-react'
import type { Card, Attachment, CardDetail, PhaseConfig } from '@/types'

// =============================================================================
// HELPERS
// =============================================================================

function cardToCardDetail(card: Card, phaseConfig?: { name: string; color: string }): CardDetail {
  const suggestions = (card.ai_suggestions || {}) as Record<string, unknown>
  const aiChecklist = (suggestions.checklist as Array<{ title: string; checked: boolean }>) || []
  const estimateHours = suggestions.estimate_hours as number | undefined
  const acceptanceCriteria = (suggestions.acceptance_criteria as string[]) || []
  const attachmentHints = (suggestions.attachment_hints as Array<{ type: string; title: string }>) || []
  const role = suggestions.role as string | undefined

  return {
    id: card.id,
    title: card.title,
    phase_id: card.phase_id || '',
    phaseName: phaseConfig?.name || 'Unassigned',
    phaseColor: phaseConfig?.color || '#6B7280',
    status: card.status,
    priority: card.priority,
    budget: card.budget || 0,
    dueDate: card.due_date || '',
    estimatedTime: estimateHours ? `${estimateHours}h` : '',
    description: card.description || '',
    labels: card.tags.map((tag, i) => ({ id: `tag-${i}`, name: tag, color: '#6B7280' })),
    checklist: aiChecklist.map((item, i) => ({ id: `ai-${i}`, text: item.title, checked: item.checked })),
    dependsOn: [],
    blocking: [],
    acceptanceCriteria: acceptanceCriteria.length > 0 ? acceptanceCriteria : undefined,
    attachmentHints: attachmentHints.length > 0 ? attachmentHints : undefined,
    role: role || undefined,
  }
}

// =============================================================================
// PROPS
// =============================================================================

interface InlineCardDetailProps {
  cardId: string
  refreshKey?: number
  onBack: () => void
  onCardUpdated?: () => void
  onAttachmentCreated?: () => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function InlineCardDetail({
  cardId,
  refreshKey,
  onBack,
}: InlineCardDetailProps) {
  const [card, setCard] = useState<Card | null>(null)
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const currentPlan = usePlanStore((s) => s.currentPlan)
  const phases: PhaseConfig[] = currentPlan?.phases ?? []

  // Fetch card data
  useEffect(() => {
    if (!cardId) return

    const fetchData = async () => {
      setLoading(true)
      setError(null)

      try {
        const [cardData, attachmentsData] = await Promise.all([
          api.getCard(cardId),
          api.getAttachments(cardId),
        ])

        setCard(cardData)
        setAttachments(attachmentsData)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load card')
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [cardId, refreshKey])

  const handleUpdate = async (updates: Partial<CardDetail>) => {
    if (!card) return

    // Map CardDetail fields → API update fields
    const apiUpdates: Record<string, unknown> = {}
    if ('title' in updates) apiUpdates.title = updates.title
    if ('description' in updates) apiUpdates.description = updates.description
    if ('status' in updates) apiUpdates.status = updates.status
    if ('priority' in updates) apiUpdates.priority = updates.priority
    if ('dueDate' in updates) apiUpdates.due_date = updates.dueDate || null
    if ('phase_id' in updates) apiUpdates.phase_id = updates.phase_id || null

    if (Object.keys(apiUpdates).length === 0) return

    // Optimistic local update
    setCard(prev => prev ? { ...prev, ...apiUpdates as Partial<Card> } : prev)
    usePlanStore.getState().updateCard(cardId, apiUpdates as Partial<Card>)

    try {
      await api.updateCard(cardId, apiUpdates)
    } catch {
      toast.error('Failed to update card')
      setCard(card)
    }
  }

  const handleDelete = async () => {
    if (!confirm('Are you sure you want to delete this card?')) return
    try {
      await api.deleteCard(cardId)
      usePlanStore.getState().removeCard(cardId)
      onBack()
    } catch {
      toast.error('Failed to delete card')
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error || !card) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-lg font-semibold text-foreground mb-2">{error || 'Card not found'}</h2>
          <button onClick={onBack} className="text-primary hover:underline text-sm">
            Go back
          </button>
        </div>
      </div>
    )
  }

  const phaseConfig = phases.find(p => p.id === card.phase_id)
  const cardDetail = cardToCardDetail(
    card,
    phaseConfig ? { name: phaseConfig.name, color: phaseConfig.color || '#6B7280' } : undefined,
  )

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Slim header */}
      <header className="h-12 px-4 flex items-center gap-3 border-b border-border flex-shrink-0">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronLeftIcon size={16} />
          <span className="text-sm">Back</span>
        </button>
        <div className="w-px h-5 bg-border" />
        <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: cardDetail.phaseColor }} />
        <span className="text-sm text-foreground font-medium truncate flex-1">{card.title}</span>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleDelete}
            className="hover:text-destructive"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </header>

      {/* Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <CardDetails
          card={cardDetail}
          cardId={cardId}
          attachments={attachments}
          phases={phases}
          onUpdate={handleUpdate}
          onAttachmentGenerated={async () => {
            const updated = await api.getAttachments(cardId)
            setAttachments(updated)
          }}
        />
      </div>
    </div>
  )
}

// Export helpers for external use
export { cardToCardDetail }
