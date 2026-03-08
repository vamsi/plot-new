// =============================================================================
// SPACE PAGE
// Detail view for a space with sections and plot cards
// =============================================================================

import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { AppLayout } from '@/components/app-layout'
import { useSpaceStore } from '@/stores/space-store'
import {
  SectionGroup,
  SpacePlotCard,
  AddPlotDialog,
  ShareSpaceDialog,
  SectionCreateInline,
} from '@/components/spaces'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Plus, Users, MoreHorizontal, Star, Trash2, ArrowLeft, Layers } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

export function SpacePage() {
  const { spaceId } = useParams<{ spaceId: string }>()
  const navigate = useNavigate()
  const { currentSpace, currentSpaceLoading, fetchSpace, clearCurrentSpace, updateSpace, toggleFavorite, deleteSpace, removePlot } = useSpaceStore()

  const [addPlotOpen, setAddPlotOpen] = useState(false)
  const [addPlotSectionId, setAddPlotSectionId] = useState<string | null>(null)
  const [shareOpen, setShareOpen] = useState(false)

  // Inline editing
  const [editingName, setEditingName] = useState(false)
  const [editingDesc, setEditingDesc] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)
  const descRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (spaceId) fetchSpace(spaceId)
    return () => clearCurrentSpace()
  }, [spaceId, fetchSpace, clearCurrentSpace])

  useEffect(() => {
    if (currentSpace) {
      setName(currentSpace.name)
      setDescription(currentSpace.description || '')
    }
  }, [currentSpace?.name, currentSpace?.description])

  useEffect(() => { if (editingName) nameRef.current?.focus() }, [editingName])
  useEffect(() => { if (editingDesc) descRef.current?.focus() }, [editingDesc])

  const saveName = () => {
    setEditingName(false)
    if (!currentSpace) return
    if (name.trim() && name !== currentSpace.name) {
      updateSpace(currentSpace.id, { name: name.trim() })
    } else {
      setName(currentSpace.name)
    }
  }

  const saveDescription = () => {
    setEditingDesc(false)
    if (!currentSpace) return
    if (description !== (currentSpace.description || '')) {
      updateSpace(currentSpace.id, { description: description.trim() || undefined })
    }
  }

  const handleAddPlot = (sectionId?: string) => {
    setAddPlotSectionId(sectionId || null)
    setAddPlotOpen(true)
  }

  const handleRemovePlot = async (plotId: string) => {
    if (!currentSpace) return
    try {
      await removePlot(currentSpace.id, plotId)
      toast.success('Plot removed from space')
    } catch {
      toast.error('Failed to remove plot')
    }
  }

  const handleDelete = async () => {
    if (!currentSpace) return
    if (!confirm('Are you sure you want to delete this space?')) return
    const ok = await deleteSpace(currentSpace.id)
    if (ok) {
      toast.success('Space deleted')
      navigate('/spaces')
    } else {
      toast.error('Failed to delete space')
    }
  }

  if (currentSpaceLoading) {
    return (
      <AppLayout>
        <div className="flex-1 flex items-center justify-center">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
        </div>
      </AppLayout>
    )
  }

  if (!currentSpace) {
    return (
      <AppLayout>
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <Layers className="w-12 h-12 mx-auto text-muted-foreground/50" />
            <h2 className="mt-4 text-lg font-medium">Space not found</h2>
            <p className="mt-2 text-sm text-muted-foreground">This space may have been deleted or you don't have access.</p>
            <Button variant="outline" className="mt-4" onClick={() => navigate('/spaces')}>
              Back to Spaces
            </Button>
          </div>
        </div>
      </AppLayout>
    )
  }

  const totalPlots = currentSpace.unsectioned_plots.length +
    currentSpace.sections.reduce((sum, s) => sum + s.plots.length, 0)

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-6xl mx-auto">
        {/* Back link */}
        <Button variant="ghost" size="sm" className="gap-1.5 -ml-2 mb-4" onClick={() => navigate('/spaces')}>
          <ArrowLeft className="size-4" />
          All Spaces
        </Button>

        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-2">
          <div className="flex items-center gap-3 min-w-0">
            {/* Icon */}
            <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center shrink-0">
              {currentSpace.icon ? (
                <span className="text-xl">{currentSpace.icon}</span>
              ) : (
                <Layers className="w-5 h-5 text-muted-foreground" />
              )}
            </div>
            <div className="min-w-0">
              {editingName ? (
                <input
                  ref={nameRef}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={saveName}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveName()
                    if (e.key === 'Escape') { setName(currentSpace.name); setEditingName(false) }
                  }}
                  className="text-2xl font-semibold bg-transparent outline-none border-b border-primary text-foreground w-full"
                />
              ) : (
                <h1
                  onClick={() => setEditingName(true)}
                  className="text-2xl font-semibold truncate cursor-text hover:opacity-80 transition-opacity"
                >
                  {currentSpace.name}
                </h1>
              )}
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <span>{totalPlots} plot{totalPlots !== 1 ? 's' : ''}</span>
                {currentSpace.sections.length > 0 && (
                  <>
                    <span className="text-border">·</span>
                    <span>{currentSpace.sections.length} section{currentSpace.sections.length !== 1 ? 's' : ''}</span>
                  </>
                )}
                {currentSpace.collaborator_count > 0 && (
                  <>
                    <span className="text-border">·</span>
                    <span>{currentSpace.collaborator_count} shared</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <Button variant="outline" size="sm" onClick={() => setShareOpen(true)}>
              <Users className="w-4 h-4 mr-1.5" />
              Invite
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm">
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => toggleFavorite(currentSpace.id)}>
                  <Star className={cn('w-4 h-4 mr-2', currentSpace.is_favorite && 'fill-yellow-400 text-yellow-400')} />
                  {currentSpace.is_favorite ? 'Unfavorite' : 'Favorite'}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive" onClick={handleDelete}>
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete space
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Description */}
        {editingDesc ? (
          <textarea
            ref={descRef}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={saveDescription}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveDescription() }
              if (e.key === 'Escape') { setDescription(currentSpace.description || ''); setEditingDesc(false) }
            }}
            placeholder="Add a description..."
            rows={2}
            className="text-muted-foreground bg-transparent outline-none border-b border-primary w-full mt-1 resize-none"
          />
        ) : currentSpace.description ? (
          <p
            onClick={() => setEditingDesc(true)}
            className="text-muted-foreground cursor-text hover:opacity-80 transition-opacity mt-1 max-w-2xl"
          >
            {currentSpace.description}
          </p>
        ) : (
          <button
            onClick={() => setEditingDesc(true)}
            className="text-sm text-muted-foreground/60 hover:text-muted-foreground transition-colors mt-1"
          >
            Add a description...
          </button>
        )}

        <Separator className="my-6" />

        {/* Content sections */}
        <div className="space-y-10">
          {/* Unsectioned plots */}
          {(currentSpace.unsectioned_plots.length > 0 || currentSpace.sections.length === 0) && (
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold">Plots</h2>
                <button
                  onClick={() => handleAddPlot()}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  New Plot <Plus className="w-3 h-3" />
                </button>
              </div>
              {currentSpace.unsectioned_plots.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {currentSpace.unsectioned_plots.map((plot) => (
                    <SpacePlotCard
                      key={plot.plot_id}
                      plot={plot}
                      onRemove={() => handleRemovePlot(plot.plot_id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="border border-dashed border-border rounded-lg p-12 text-center">
                  <Layers className="w-10 h-10 mx-auto text-muted-foreground/30" />
                  <h3 className="mt-4 text-sm font-medium">No plots yet</h3>
                  <p className="mt-1 text-xs text-muted-foreground max-w-xs mx-auto">
                    Add plots from your library to organize them in this space.
                  </p>
                  <Button variant="outline" size="sm" className="mt-4" onClick={() => handleAddPlot()}>
                    <Plus className="w-4 h-4 mr-1.5" />
                    Add a plot
                  </Button>
                </div>
              )}
            </section>
          )}

          {/* Sections */}
          {currentSpace.sections.map((section) => (
            <section key={section.id}>
              <SectionGroup
                section={section}
                onAddPlot={(sectionId) => handleAddPlot(sectionId)}
                onRemovePlot={handleRemovePlot}
              />
            </section>
          ))}

          {/* Add section — subtle divider above */}
          <div className="pt-2">
            <SectionCreateInline spaceId={currentSpace.id} />
          </div>
        </div>
      </div>

      {/* Dialogs */}
      {addPlotOpen && (
        <AddPlotDialog
          open={addPlotOpen}
          onOpenChange={setAddPlotOpen}
          space={currentSpace}
          sectionId={addPlotSectionId}
        />
      )}
      <ShareSpaceDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        spaceId={currentSpace.id}
      />
    </AppLayout>
  )
}
