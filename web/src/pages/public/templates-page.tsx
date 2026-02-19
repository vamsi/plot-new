// =============================================================================
// PUBLIC TEMPLATES PAGE - Browse templates (no auth required)
// =============================================================================

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Header } from '@/components/header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Search,
  Sparkles,
  Rocket,
  Package,
  Megaphone,
  Palette,
  Code,
  Users,
  Filter,
} from 'lucide-react'

// =============================================================================
// TEMPLATE DATA
// =============================================================================

const CATEGORIES = [
  { id: 'all', label: 'All', icon: Filter },
  { id: 'startup', label: 'Startup', icon: Rocket },
  { id: 'product', label: 'Product', icon: Package },
  { id: 'marketing', label: 'Marketing', icon: Megaphone },
  { id: 'design', label: 'Design', icon: Palette },
  { id: 'engineering', label: 'Engineering', icon: Code },
  { id: 'team', label: 'Team', icon: Users },
]

const TEMPLATES = [
  { id: 's1', name: 'MVP Launch Plan', description: 'Ship your first version fast with a clear roadmap', category: 'startup', popular: true },
  { id: 's2', name: 'Fundraising Roadmap', description: 'Prepare for your seed or Series A round', category: 'startup' },
  { id: 's3', name: 'Go-to-Market Strategy', description: 'Plan your market entry and early traction', category: 'startup', popular: true },
  { id: 's4', name: 'Product-Market Fit', description: 'Find and validate your PMF systematically', category: 'startup' },
  { id: 'p1', name: 'Feature Roadmap', description: 'Plan and prioritize your product features', category: 'product', popular: true },
  { id: 'p2', name: 'Sprint Planning', description: 'Organize your development sprints effectively', category: 'product' },
  { id: 'p3', name: 'User Research Plan', description: 'Understand your users through structured research', category: 'product' },
  { id: 'p4', name: 'Beta Launch', description: 'Coordinate your beta release and feedback loop', category: 'product' },
  { id: 'm1', name: 'Product Launch', description: 'Coordinate a successful product launch', category: 'marketing', popular: true },
  { id: 'm2', name: 'Content Calendar', description: 'Plan your content strategy for the quarter', category: 'marketing' },
  { id: 'm3', name: 'SEO Strategy', description: 'Improve your organic search visibility', category: 'marketing' },
  { id: 'm4', name: 'Social Campaign', description: 'Plan and execute social media campaigns', category: 'marketing' },
  { id: 'd1', name: 'Design System', description: 'Build a consistent component library', category: 'design', popular: true },
  { id: 'd2', name: 'Website Redesign', description: 'Transform your web presence step by step', category: 'design' },
  { id: 'd3', name: 'Brand Refresh', description: 'Update your brand identity cohesively', category: 'design' },
  { id: 'd4', name: 'Mobile App Design', description: 'Design for mobile-first experiences', category: 'design' },
  { id: 'e1', name: 'API Development', description: 'Build robust and documented APIs', category: 'engineering' },
  { id: 'e2', name: 'Infrastructure Setup', description: 'Set up your tech stack from scratch', category: 'engineering' },
  { id: 'e3', name: 'Migration Plan', description: 'Migrate systems safely with zero downtime', category: 'engineering', popular: true },
  { id: 'e4', name: 'Security Audit', description: 'Review and improve your security posture', category: 'engineering' },
  { id: 't1', name: 'Team Onboarding', description: 'Welcome new team members effectively', category: 'team' },
  { id: 't2', name: 'OKR Planning', description: 'Set and track objectives and key results', category: 'team', popular: true },
  { id: 't3', name: 'Quarterly Review', description: 'Reflect on progress and plan ahead', category: 'team' },
  { id: 't4', name: 'Team Offsite', description: 'Plan team building and strategy sessions', category: 'team' },
]

// =============================================================================
// COMPONENT
// =============================================================================

export function TemplatesPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('all')

  const filteredTemplates = TEMPLATES.filter((t) => {
    const matchesCategory = selectedCategory === 'all' || t.category === selectedCategory
    const matchesSearch =
      !search ||
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.description.toLowerCase().includes(search.toLowerCase())
    return matchesCategory && matchesSearch
  })

  const handleUseTemplate = (templateId: string, templateName: string) => {
    // Redirect to login with template info
    navigate('/login', { state: { templateId, templateName } })
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 px-6 py-10">
        <div className="max-w-6xl mx-auto">
          {/* Page Header */}
          <div className="text-center mb-10">
            <h1 className="text-3xl font-semibold mb-3">Templates</h1>
            <p className="text-muted-foreground max-w-md mx-auto">
              Start with a pre-built plot structure. Sign up to use any template.
            </p>
          </div>

          {/* Search and Filters */}
          <div className="flex flex-col sm:flex-row gap-4 mb-8 justify-center">
            <div className="relative max-w-md w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search templates..."
                className="pl-10"
              />
            </div>
          </div>

          <div className="flex gap-2 flex-wrap justify-center mb-8">
            {CATEGORIES.map((cat) => {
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
      </main>
    </div>
  )
}
