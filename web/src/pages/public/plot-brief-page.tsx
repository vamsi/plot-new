// =============================================================================
// PLOT BRIEF PAGE
// Beautiful, shareable, magazine-style plot brief — the viral loop.
// Route: /brief/:shareToken
// =============================================================================

import { useEffect, useState, useMemo, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'
import { Logo } from '@/components/icons'
import { ThemeToggle } from '@/components/theme-toggle'
import { useOutlineData } from '@/components/outline'
import {
  BriefHero,
  BriefExecutiveSummary,
  BriefRoadmap,
  BriefGroupCards,
  BriefMetrics,
  BriefArtifacts,
  BriefFooter,
  BriefShareBar,
} from '@/components/plot-brief'
import type { SharedPlot, SharedTask, SharedArtifact, SharedPlotWithTasks } from '@/types'

// =============================================================================
// MAIN PAGE
// =============================================================================

export function PlotBriefPage() {
  const { shareToken } = useParams<{ shareToken: string }>()
  const navigate = useNavigate()
  const { isAuthenticated } = useAuthStore()

  const [plot, setPlot] = useState<SharedPlot | null>(null)
  const [tasks, setTasks] = useState<SharedTask[]>([])
  const [artifacts, setArtifacts] = useState<SharedArtifact[]>([])
  const [groupStats, setGroupStats] = useState<Array<{ group_id: string; total_tasks: number; completed_tasks: number }>>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isVisible, setIsVisible] = useState(false)
  const [isForking, setIsForking] = useState(false)

  // Fetch brief data (single API call)
  useEffect(() => {
    if (!shareToken) return

    const fetchData = async () => {
      try {
        setIsLoading(true)
        setError(null)
        const data = await api.getSharedPlotBrief(shareToken)
        setPlot(data.plot)
        setTasks(data.tasks)
        setArtifacts(data.artifacts)
        setGroupStats(data.group_stats)
      } catch (err) {
        console.error('Failed to fetch plot brief:', err)
        setError('This plot brief does not exist or has been removed.')
      } finally {
        setIsLoading(false)
      }
    }

    fetchData()
  }, [shareToken])

  // Fade-in
  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50)
    return () => clearTimeout(timer)
  }, [])

  // Build outline data from the SharedPlotWithTasks shape
  // Always provide a valid object to useOutlineData (hooks can't be conditional)
  const emptyPlot: SharedPlot = {
    id: '', name: '', slug: '', property_definitions: [],
    is_public: false, total_tasks: 0, completed_tasks: 0, tags: [],
    risks: [], created_at: '', updated_at: '',
  }
  const sharedData: SharedPlotWithTasks = useMemo(() => {
    if (!plot) return { plot: emptyPlot, tasks: [], views: [], group_stats: [] }
    return { plot, tasks, views: [], group_stats: groupStats }
  }, [plot, tasks, groupStats])

  const outline = useOutlineData(sharedData, artifacts)

  // Fork handler
  const handleFork = useCallback(async () => {
    if (!shareToken) return
    if (!isAuthenticated) {
      navigate(`/signup?redirect=${encodeURIComponent(`/brief/${shareToken}`)}&action=fork`)
      return
    }
    try {
      setIsForking(true)
      const result = await api.forkSharedPlot(shareToken)
      navigate(`/plots/${result.plot_id}`)
    } catch (err) {
      console.error('Failed to fork plot:', err)
      setIsForking(false)
    }
  }, [shareToken, isAuthenticated, navigate])

  const briefUrl = typeof window !== 'undefined' ? window.location.href : ''

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground text-sm">Loading plot brief...</p>
        </div>
      </div>
    )
  }

  // Error state
  if (error || !plot) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center max-w-md px-4">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-muted-foreground">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 8v4M12 16h.01" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-foreground mb-2">Plot Not Found</h1>
          <p className="text-muted-foreground mb-6">{error}</p>
          <Link to="/" className="text-primary hover:underline">Go to homepage</Link>
        </div>
      </div>
    )
  }

  return (
    <div
      className={cn(
        'min-h-screen flex flex-col bg-background transition-opacity duration-300',
        isVisible ? 'opacity-100' : 'opacity-0',
      )}
    >
      {/* Minimal floating header */}
      <header className="sticky top-0 z-50 glass">
        <div className="brief-container flex items-center justify-between h-12">
          <Link
            to="/"
            className="flex items-center gap-2 hover:opacity-80 transition-opacity"
          >
            <Logo size={18} />
            <span className="text-xs font-semibold text-foreground">Plot</span>
          </Link>

          <div className="flex items-center gap-2">
            {/* Link to full shared view */}
            {shareToken && (
              <Link
                to={`/share/${shareToken}`}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1"
              >
                Full view
              </Link>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Hero */}
      <BriefHero
        plotName={outline.plotName}
        description={outline.description}
        intent={outline.intent}
        icon={plot.icon}
        durationLabel={outline.durationLabel}
        totalTasks={outline.totalTasks}
        completedTasks={outline.completedTasks}
        createdByName={outline.createdByName}
        tags={outline.tags}
        plotScore={outline.score}
        artifactCount={artifacts.length}
      />

      {/* Executive Summary */}
      <BriefExecutiveSummary summary={plot.executive_summary || ''} />

      {/* Metrics */}
      <BriefMetrics
        completionPct={outline.completionPct}
        completedTasks={outline.completedTasks}
        totalTasks={outline.totalTasks}
        durationLabel={outline.durationLabel}
        totalHours={outline.totalHours}
        riskCount={outline.riskCount}
        groups={outline.groups}
      />

      {/* Visual Roadmap */}
      <BriefRoadmap groups={outline.groups} />

      {/* Artifacts Gallery — above group cards for prominence */}
      <BriefArtifacts artifacts={artifacts} />

      {/* Group Cards */}
      <BriefGroupCards groups={outline.groups} />

      {/* Share bar */}
      <BriefShareBar
        url={briefUrl}
        title={outline.plotName}
        description={outline.description}
      />

      {/* Footer with CTA */}
      <BriefFooter onUseTemplate={handleFork} isForking={isForking} />
    </div>
  )
}
