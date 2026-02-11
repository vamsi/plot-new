// =============================================================================
// CHANGELOG PAGE - Product updates and releases
// =============================================================================

import { Header } from '@/components/header'
import { Sparkles, Zap, Bug, Wrench } from 'lucide-react'

// =============================================================================
// CHANGELOG DATA
// =============================================================================

const RELEASES = [
  {
    version: '1.2.0',
    date: 'Feb 3, 2025',
    title: 'Collaboration Features',
    changes: [
      { type: 'feature', text: 'Real-time collaboration for team workspaces' },
      { type: 'feature', text: 'Comment threads on cards and tasks' },
      { type: 'feature', text: 'Activity feed showing team updates' },
      { type: 'improvement', text: 'Faster plan generation with improved AI model' },
      { type: 'fix', text: 'Fixed export formatting issues in PDF' },
    ],
  },
  {
    version: '1.1.0',
    date: 'Jan 20, 2025',
    title: 'Templates & Export',
    changes: [
      { type: 'feature', text: 'Added 20+ new templates across categories' },
      { type: 'feature', text: 'Export plans to PDF, Markdown, and JSON' },
      { type: 'feature', text: 'Custom template creation for Pro users' },
      { type: 'improvement', text: 'Better task dependency visualization' },
      { type: 'improvement', text: 'Improved mobile responsiveness' },
      { type: 'fix', text: 'Fixed issue with plan duplication' },
    ],
  },
  {
    version: '1.0.0',
    date: 'Jan 5, 2025',
    title: 'Initial Release',
    changes: [
      { type: 'feature', text: 'AI-powered plan generation from natural language' },
      { type: 'feature', text: 'Workspace management with multiple plans' },
      { type: 'feature', text: 'Card-based task organization' },
      { type: 'feature', text: 'Timeline and Kanban views' },
      { type: 'feature', text: 'AI chat for refining and updating plans' },
      { type: 'feature', text: 'Dark mode support' },
    ],
  },
]

const CHANGE_ICONS = {
  feature: { icon: Sparkles, color: 'text-primary' },
  improvement: { icon: Zap, color: 'text-yellow-500' },
  fix: { icon: Bug, color: 'text-green-500' },
  breaking: { icon: Wrench, color: 'text-red-500' },
}

// =============================================================================
// COMPONENT
// =============================================================================

export function ChangelogPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 px-6 py-16">
        <div className="max-w-2xl mx-auto">
          {/* Header */}
          <div className="text-center mb-12">
            <h1 className="text-3xl font-semibold mb-3">Changelog</h1>
            <p className="text-muted-foreground">
              New features, improvements, and fixes.
            </p>
          </div>

          {/* Timeline */}
          <div className="space-y-12">
            {RELEASES.map((release) => (
              <div key={release.version} className="relative">
                {/* Version Badge */}
                <div className="flex items-center gap-3 mb-4">
                  <span className="px-2.5 py-1 bg-primary text-primary-foreground text-xs font-medium rounded-full">
                    v{release.version}
                  </span>
                  <span className="text-sm text-muted-foreground">{release.date}</span>
                </div>

                {/* Title */}
                <h2 className="text-xl font-semibold mb-4">{release.title}</h2>

                {/* Changes */}
                <ul className="space-y-3">
                  {release.changes.map((change, i) => {
                    const { icon: Icon, color } = CHANGE_ICONS[change.type as keyof typeof CHANGE_ICONS]
                    return (
                      <li key={i} className="flex items-start gap-3">
                        <Icon className={`w-4 h-4 mt-0.5 flex-shrink-0 ${color}`} />
                        <span className="text-sm">{change.text}</span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="mt-16 pt-8 border-t border-border text-center">
            <p className="text-sm text-muted-foreground">
              Want to see something specific? Let us know at{' '}
              <a href="mailto:feedback@plane.app" className="text-primary hover:underline">
                feedback@plane.app
              </a>
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}
