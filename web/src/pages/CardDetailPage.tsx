// =============================================================================
// CARD DETAIL PAGE
// Displays full card information with agent chat and artifacts
// =============================================================================

import { useState, useEffect } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useWorkspace } from '@/providers/workspace-provider'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Logo, SparkIcon, ChevronLeftIcon, MessageIcon } from '@/components/icons'
import { CardDetails, AgentPanel, ArtifactsTray } from '@/components/card-detail'
import { api } from '@/lib/api'
import { Loader2 } from 'lucide-react'
import type { Card, Thread, Artifact } from '@/types'
import type { CardDetail, Thread as DemoThread, Message as DemoMessage, Artifact as DemoArtifact } from '@/data'

// =============================================================================
// HELPERS - Transform API types to component types
// =============================================================================

function cardToCardDetail(card: Card, phaseConfig?: { name: string; color: string }): CardDetail {
  return {
    id: card.id,
    title: card.title,
    phase: phaseConfig?.name || card.phase || 'Unassigned',
    phaseColor: phaseConfig?.color || '#6B7280',
    status: card.status,
    priority: card.priority,
    budget: card.budget || 0,
    dueDate: card.due_date || '',
    estimatedTime: '',
    description: card.description || '',
    labels: card.tags.map((tag, i) => ({ id: `tag-${i}`, name: tag, color: '#6B7280' })),
    checklist: [],
    dependsOn: [],
    blocking: [],
  }
}

function threadsToDemo(threads: Thread[]): DemoThread[] {
  return threads.map(t => ({
    id: t.id,
    title: t.title || 'Chat',
    messageCount: t.message_count,
  }))
}

function artifactsToDemo(artifacts: Artifact[]): DemoArtifact[] {
  const typeMap: Record<string, 'Spreadsheet' | 'Email' | 'Checklist' | 'Document'> = {
    spreadsheet: 'Spreadsheet',
    email: 'Email',
    checklist: 'Checklist',
    document: 'Document',
  }

  return artifacts.map(a => ({
    id: a.id,
    title: a.title,
    type: typeMap[a.artifact_type] || 'Document',
    color: a.type_color || '#6B7280',
    preview: a.preview_content as DemoArtifact['preview'],
  }))
}

// =============================================================================
// COMPONENT
// =============================================================================

export function CardDetailPage() {
  const { planId, cardId } = useParams<{ planId: string; cardId: string }>()
  const { workspaceSlug } = useWorkspace()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  // Get the view param to preserve when navigating back
  const viewParam = searchParams.get('view')

  // Data state
  const [card, setCard] = useState<Card | null>(null)
  const [threads, setThreads] = useState<Thread[]>([])
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // UI state
  const [showArtifacts, setShowArtifacts] = useState(false)
  const [showAgent, setShowAgent] = useState(true)
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null)

  // Fetch card data
  useEffect(() => {
    if (!cardId || !workspaceSlug) return

    const fetchData = async () => {
      setLoading(true)
      setError(null)

      try {
        const [cardData, threadsData, artifactsData] = await Promise.all([
          api.getCard(workspaceSlug, cardId),
          api.getThreads(workspaceSlug, cardId),
          api.getArtifacts(workspaceSlug, cardId),
        ])

        setCard(cardData)
        setThreads(threadsData)
        setArtifacts(artifactsData)

        if (artifactsData.length > 0) {
          setActiveArtifactId(artifactsData[0].id)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load card')
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [cardId, workspaceSlug])

  // Handlers - preserve view param when going back
  const handleBack = () => {
    const viewQuery = viewParam ? `?view=${viewParam}` : ''
    navigate(`/${workspaceSlug}/plans/${planId}${viewQuery}`)
  }

  const handleArtifactClick = (artifactId: string) => {
    setActiveArtifactId(artifactId)
    setShowArtifacts(true)
  }

  // Loading state
  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  // Error state
  if (error || !card) {
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <h1 className="text-2xl font-semibold text-foreground mb-2">
            {error || 'Card not found'}
          </h1>
          <p className="text-muted-foreground mb-4">
            The card you're looking for doesn't exist or couldn't be loaded.
          </p>
          <button
            onClick={() => navigate(planId ? `/${workspaceSlug}/plans/${planId}` : `/${workspaceSlug}/new`)}
            className="text-primary hover:underline"
          >
            Go back
          </button>
        </div>
      </div>
    )
  }

  // Transform data for components
  const cardDetail = cardToCardDetail(card)
  const demoThreads = threadsToDemo(threads)
  const demoArtifacts = artifactsToDemo(artifacts)

  // Messages - for now empty, would need to fetch per thread
  const messages: Record<string, DemoMessage[]> = {}

  return (
    <div className="h-screen flex flex-col bg-background">
      {/* Header */}
      <header className="h-12 px-4 flex items-center gap-3 border-b border-border flex-shrink-0">
        <button onClick={handleBack} className="flex items-center gap-2 text-muted-foreground hover:text-foreground">
          <ChevronLeftIcon size={16} />
          <Logo size={16} />
        </button>
        <div className="w-px h-5 bg-border" />
        <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cardDetail.phaseColor }} />
        <span className="text-sm text-muted-foreground">{cardDetail.phase}</span>
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant={showAgent ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setShowAgent(!showAgent)}
            className="gap-2"
          >
            <MessageIcon size={14} />
            Agent
          </Button>
          <Button
            variant={showArtifacts ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setShowArtifacts(!showArtifacts)}
            className="gap-2"
          >
            <SparkIcon size={14} />
            Artifacts
            <Badge variant="muted" className="text-xs">
              {artifacts.length}
            </Badge>
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Card Details + Agent */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Card Details */}
          <CardDetails card={cardDetail} />

          {/* Agent Panel */}
          <AgentPanel
            threads={demoThreads}
            messages={messages}
            artifacts={demoArtifacts}
            onArtifactClick={handleArtifactClick}
            isOpen={showAgent}
            onToggle={setShowAgent}
          />
        </div>

        {/* Right: Artifacts Tray */}
        {showArtifacts && (
          <ArtifactsTray
            artifacts={demoArtifacts}
            activeArtifactId={activeArtifactId}
            onArtifactSelect={setActiveArtifactId}
          />
        )}
      </div>
    </div>
  )
}
