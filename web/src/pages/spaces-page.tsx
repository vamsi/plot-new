// =============================================================================
// SPACES PAGE — List of all spaces
// =============================================================================

import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppLayout } from '@/components/app-layout'
import { useSpaceStore } from '@/stores/space-store'
import { CreateSpaceDialog } from '@/components/spaces'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Plus, Layers, MoreHorizontal, Star, Trash2, Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import type { SpaceListItem } from '@/types'

// =============================================================================
// SPACE CARD — matches PlotCard pattern from plots-page
// =============================================================================

function SpaceCard({
  space,
  onNavigate,
  onToggleFavorite,
  onDelete,
}: {
  space: SpaceListItem
  onNavigate: (id: string) => void
  onToggleFavorite: (id: string) => void
  onDelete: (id: string) => void
}) {
  return (
    <div
      onClick={() => onNavigate(space.id)}
      className="group p-4 rounded-lg border border-border bg-card hover:bg-card-hover hover:border-border-hover cursor-pointer transition-all"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2 min-w-0">
          {space.icon ? (
            <span className="w-5 h-5 flex items-center justify-center text-lg shrink-0">{space.icon}</span>
          ) : (
            <Layers className="w-5 h-5 text-muted-foreground shrink-0" />
          )}
          <h3 className="font-medium truncate">{space.name}</h3>
          {space.is_favorite && (
            <Star className="w-3.5 h-3.5 text-yellow-400 fill-yellow-400 shrink-0" />
          )}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              onClick={(e) => e.stopPropagation()}
              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-accent transition-opacity"
            >
              <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onToggleFavorite(space.id)}>
              <Star className={cn('w-4 h-4 mr-2', space.is_favorite && 'fill-yellow-400 text-yellow-400')} />
              {space.is_favorite ? 'Unfavorite' : 'Favorite'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => onDelete(space.id)}
              className="text-destructive"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {space.description && (
        <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
          {space.description}
        </p>
      )}
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span>{space.plot_count} plot{space.plot_count !== 1 ? 's' : ''}</span>
        {space.collaborator_count > 0 && (
          <span className="flex items-center gap-1">
            <Users className="w-3.5 h-3.5" />
            {space.collaborator_count} shared
          </span>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// SPACES PAGE
// =============================================================================

export function SpacesPage() {
  const navigate = useNavigate()
  const { spaces, spacesLoading, fetchSpaces, toggleFavorite, deleteSpace } = useSpaceStore()
  const [createOpen, setCreateOpen] = useState(false)

  useEffect(() => {
    fetchSpaces()
  }, [fetchSpaces])

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this space?')) return
    const ok = await deleteSpace(id)
    if (ok) toast.success('Space deleted')
    else toast.error('Failed to delete space')
  }

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className="text-2xl font-semibold">Spaces</h1>
            <p className="text-muted-foreground">Organize related plots into collections</p>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4 mr-2" />
            New Space
          </Button>
        </div>

        {/* Content */}
        <div className="mt-6">
          {spacesLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
            </div>
          ) : spaces.length === 0 ? (
            <div className="border border-dashed border-border rounded-lg p-12 text-center">
              <Layers className="w-12 h-12 mx-auto text-muted-foreground/50" />
              <h2 className="mt-4 text-lg font-medium">No spaces yet</h2>
              <p className="mt-2 text-sm text-muted-foreground max-w-sm mx-auto">
                Create a space to group related plots together and share them with your team.
              </p>
              <Button className="mt-6" onClick={() => setCreateOpen(true)}>
                <Plus className="w-4 h-4 mr-2" />
                Create your first space
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {spaces.map((space) => (
                <SpaceCard
                  key={space.id}
                  space={space}
                  onNavigate={(id) => navigate(`/spaces/${id}`)}
                  onToggleFavorite={toggleFavorite}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <CreateSpaceDialog open={createOpen} onOpenChange={setCreateOpen} />
    </AppLayout>
  )
}
