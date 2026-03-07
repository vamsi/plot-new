// =============================================================================
// TEMPLATES PAGE - Browse and use plot templates
// =============================================================================

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppLayout } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ArrowRight, Search, Sparkles } from 'lucide-react'
import { TEMPLATE_CATEGORIES, TEMPLATES, getStarterPlaybook, getTemplateById } from '@/data'

// =============================================================================
// COMPONENT
// =============================================================================

export function TemplatesPage() {
  const navigate = useNavigate()

  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('all')
  const focusedTemplates = TEMPLATES.filter((template) => template.useCase).slice(0, 4)

  const filteredTemplates = TEMPLATES.filter((t) => {
    const matchesCategory = selectedCategory === 'all' || t.category === selectedCategory
    const matchesSearch =
      !search ||
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.description.toLowerCase().includes(search.toLowerCase())
    return matchesCategory && matchesSearch
  })

  const handleUseTemplate = (templateId: string, templateName: string) => {
    const template = getTemplateById(templateId)
    navigate('/', {
      state: {
        templateId,
        templateName,
        starterUseCase: template?.useCase,
        starterPrompt: template?.prompt,
      },
    })
  }

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-6xl mx-auto">
        {/* Page Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-semibold">Templates</h1>
          <p className="text-muted-foreground">Start from a launch, build, or campaign workflow that already has the right shape.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          {focusedTemplates.map((template) => (
            <button
              key={template.id}
              onClick={() => handleUseTemplate(template.id, template.name)}
              className="rounded-2xl border border-border bg-card p-5 text-left hover:border-primary/40 hover:shadow-sm transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-medium text-foreground">{template.name}</div>
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{template.description}</p>
              {template.useCase && (
                <div className="mt-3 inline-flex rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">
                  {getStarterPlaybook(template.useCase)?.label}
                </div>
              )}
            </button>
          ))}
        </div>

        {/* Search and Filters */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates..."
              className="pl-10"
            />
          </div>

          <div className="flex gap-2 flex-wrap">
            {TEMPLATE_CATEGORIES.map((cat) => {
              const Icon = cat.icon
              const isActive = selectedCategory === cat.id
              return (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm transition-colors ${
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted hover:bg-muted/80 text-foreground'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {cat.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Templates Grid */}
        {filteredTemplates.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">No templates found</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredTemplates.map((template) => (
              <div
                key={template.id}
                className="p-5 rounded-lg border border-border bg-card hover:bg-card-hover hover:border-border-hover transition-all"
              >
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-medium">{template.name}</h3>
                      {template.popular && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium">
                          Popular
                        </span>
                      )}
                      {template.useCase && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-medium">
                          {getStarterPlaybook(template.useCase)?.label}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">{template.description}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleUseTemplate(template.id, template.name)}
                  className="w-full mt-2"
                >
                  <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                  Use Template
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
