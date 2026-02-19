import { useEffect, useState } from 'react'
import { Search, Plug, ExternalLink } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useIntegrationStore } from '@/stores/integration-store'
import type { IntegrationProvider } from '@/types'

interface IntegrationGalleryProps {
  onSelectProvider: (provider: IntegrationProvider) => void
  installedProviderIds?: Set<string>
}

const CATEGORY_LABELS: Record<string, string> = {
  messaging: 'Messaging',
  dev_tools: 'Developer Tools',
  general: 'General',
}

export function IntegrationGallery({ onSelectProvider, installedProviderIds }: IntegrationGalleryProps) {
  const { providers, providersLoading, fetchProviders } = useIntegrationStore()
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null)

  useEffect(() => {
    fetchProviders()
  }, [fetchProviders])

  const filtered = providers.filter((p) => {
    if (search && !p.name.toLowerCase().includes(search.toLowerCase()) &&
        !p.description?.toLowerCase().includes(search.toLowerCase())) {
      return false
    }
    if (categoryFilter && p.category !== categoryFilter) return false
    return true
  })

  const categories = [...new Set(providers.map((p) => p.category))]

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold">Integrations</h3>
        <p className="text-sm text-muted-foreground">Connect external tools to your plans</p>
      </div>

      {/* Search + Filter */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search integrations..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-1">
          <Button
            variant={categoryFilter === null ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setCategoryFilter(null)}
          >
            All
          </Button>
          {categories.map((cat) => (
            <Button
              key={cat}
              variant={categoryFilter === cat ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setCategoryFilter(cat)}
            >
              {CATEGORY_LABELS[cat] || cat}
            </Button>
          ))}
        </div>
      </div>

      {/* Provider Grid */}
      {providersLoading ? (
        <div className="py-8 text-center text-sm text-muted-foreground">Loading integrations...</div>
      ) : filtered.length === 0 ? (
        <div className="py-8 text-center text-sm text-muted-foreground">No integrations found</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((provider) => {
            const isInstalled = installedProviderIds?.has(provider.id)
            return (
              <button
                key={provider.id}
                onClick={() => onSelectProvider(provider)}
                className="flex items-start gap-3 p-3 rounded-lg border border-border hover:bg-accent/50 transition-colors text-left"
              >
                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                  <Plug className="w-5 h-5 text-muted-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">{provider.name}</span>
                    {isInstalled && (
                      <Badge variant="secondary" className="text-xs">Installed</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                    {provider.description}
                  </p>
                  <Badge variant="outline" className="text-xs mt-1.5">
                    {CATEGORY_LABELS[provider.category] || provider.category}
                  </Badge>
                </div>
                <ExternalLink className="w-4 h-4 text-muted-foreground shrink-0 mt-1" />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
