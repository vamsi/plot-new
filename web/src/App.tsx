import { useState, useEffect, lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { CommandMenuProvider } from '@/components/command-menu'
import { SettingsModalProvider } from '@/components/settings-modal'
import { ErrorBoundary } from '@/components/error-boundary'
import { Toaster } from '@/components/ui/sonner'
import { AuthGuard } from '@/providers/auth-guard'
import { AppLayout } from '@/components/app-layout'
import { useAuthStore } from '@/stores/auth-store'

// =============================================================================
// LAZY-LOADED PAGE COMPONENTS
// Code splitting - each page is loaded only when navigated to
// =============================================================================

const WelcomePage = lazy(() => import('@/pages/welcome-page').then(m => ({ default: m.WelcomePage })))
const AuthPage = lazy(() => import('@/pages/auth-page').then(m => ({ default: m.AuthPage })))
const OnboardingPage = lazy(() => import('@/pages/onboarding-page').then(m => ({ default: m.OnboardingPage })))
const HomePage = lazy(() => import('@/pages/home-page').then(m => ({ default: m.HomePage })))
const PlotsPage = lazy(() => import('@/pages/plots-page').then(m => ({ default: m.PlotsPage })))
const SharedPlotsPage = lazy(() => import('@/pages/shared-plots-page').then(m => ({ default: m.SharedPlotsPage })))
const TemplatesPage = lazy(() => import('@/pages/templates-page').then(m => ({ default: m.TemplatesPage })))
const GeneratingPage = lazy(() => import('@/pages/generating-page').then(m => ({ default: m.GeneratingPage })))
const PlotPage = lazy(() => import('@/pages/plot-page').then(m => ({ default: m.PlotPage })))
const TasksPage = lazy(() => import('@/pages/tasks-page').then(m => ({ default: m.TasksPage })))
const TaskFullPage = lazy(() => import('@/pages/task-detail-page').then(m => ({ default: m.TaskFullPage })))
const UsagePage = lazy(() => import('@/pages/usage-page').then(m => ({ default: m.UsagePage })))
const BillingPage = lazy(() => import('@/pages/billing-page').then(m => ({ default: m.BillingPage })))
const ArtifactListPage = lazy(() => import('@/pages/artifact-list-page').then(m => ({ default: m.ArtifactListPage })))
const ArtifactPage = lazy(() => import('@/pages/artifact-page').then(m => ({ default: m.ArtifactPage })))
const GenerationsPage = lazy(() => import('@/pages/generations-page').then(m => ({ default: m.GenerationsPage })))
const NotificationsPage = lazy(() => import('@/pages/notifications-page').then(m => ({ default: m.NotificationsPage })))
const AgentsPage = lazy(() => import('@/pages/agents-page').then(m => ({ default: m.AgentsPage })))
const AgentDetailPage = lazy(() => import('@/pages/agent-detail-page').then(m => ({ default: m.AgentDetailPage })))
const SpacesPage = lazy(() => import('@/pages/spaces-page').then(m => ({ default: m.SpacesPage })))
const SpacePage = lazy(() => import('@/pages/space-page').then(m => ({ default: m.SpacePage })))

// Public pages (no auth required) - in pages/public/
const PublicTemplatesPage = lazy(() => import('@/pages/public/templates-page').then(m => ({ default: m.TemplatesPage })))
const PricingPage = lazy(() => import('@/pages/public/pricing-page').then(m => ({ default: m.PricingPage })))
const FaqPage = lazy(() => import('@/pages/public/faq-page').then(m => ({ default: m.FaqPage })))
const BlogPage = lazy(() => import('@/pages/public/blog-page').then(m => ({ default: m.BlogPage })))
const SharedPlotPage = lazy(() => import('@/pages/public/shared-plot-page').then(m => ({ default: m.SharedPlotPage })))
const ExplorePage = lazy(() => import('@/pages/public/explore-page').then(m => ({ default: m.ExplorePage })))
const OfflinePage = lazy(() => import('@/pages/offline-page').then(m => ({ default: m.OfflinePage })))

// =============================================================================
// LOADING FALLBACK
// =============================================================================

function PageLoader() {
  return (
    <div className="min-h-dvh flex items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
    </div>
  )
}

// =============================================================================
// ROOT PAGE — Serves WelcomePage for unauthed, HomePage for authed
// =============================================================================

function RootPage() {
  const { isAuthenticated, authChecked, user } = useAuthStore()

  if (!authChecked) return <PageLoader />
  if (!isAuthenticated) return <WelcomePage />
  if (user && !user.isOnboarded) return <Navigate to="/onboarding" replace />

  return (
    <AppLayout>
      <HomePage />
    </AppLayout>
  )
}

function App() {
  const checkAuth = useAuthStore((state) => state.checkAuth)
  // Only show the offline page if the app started offline (cold start).
  // If the user goes offline mid-session, keep their current view and
  // show a toast instead — they may still have in-memory data.
  const [showOfflinePage, setShowOfflinePage] = useState(!navigator.onLine)

  useEffect(() => {
    checkAuth()
  }, [checkAuth])

  // Offline/online detection
  useEffect(() => {
    const onOffline = () => {
      toast.error('You are offline', { id: 'offline', duration: Infinity })
    }
    const onOnline = () => {
      setShowOfflinePage(false) // Clear offline page if it was shown on cold start
      toast.dismiss('offline')
      toast.success('Back online', { duration: 3000 })
    }
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    return () => {
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
    }
  }, [])

  return (
    <ErrorBoundary>
    <CommandMenuProvider>
    <SettingsModalProvider>
      <div className="min-h-dvh bg-background font-sans antialiased">
        <Suspense fallback={<PageLoader />}>
          {showOfflinePage ? <OfflinePage /> : (
          <Routes>
          {/* Root — dual-purpose: unauthed=WelcomePage, authed=HomePage */}
          <Route path="/" element={<RootPage />} />

          {/* Public routes */}
          <Route path="/login" element={<AuthPage />} />
          <Route path="/signup" element={<AuthPage />} />
          <Route path="/register" element={<Navigate to="/signup" replace />} />
          <Route path="/templates" element={<PublicTemplatesPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/faq" element={<FaqPage />} />
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/share/:shareToken" element={<SharedPlotPage />} />
          <Route path="/explore" element={<ExplorePage />} />

          {/* Onboarding (auth required but not onboarded) */}
          <Route path="/onboarding" element={<OnboardingPage />} />

          {/* Public generating route (supports anonymous preview) */}
          <Route path="/generating" element={<GeneratingPage />} />

          {/* Authenticated routes - wrapped in AuthGuard */}
          <Route element={<AuthGuard />}>
            <Route path="/shared" element={<SharedPlotsPage />} />
            <Route path="/plots" element={<PlotsPage />} />
            <Route path="/library" element={<Navigate to="/plots" replace />} />
            <Route path="/my-templates" element={<TemplatesPage />} />
            <Route path="/new" element={<Navigate to="/" replace />} />
            <Route path="/plots/:plotId/generating" element={<GeneratingPage />} />
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/tasks/:taskId" element={<TaskFullPage />} />
            <Route path="/artifacts" element={<ArtifactListPage />} />
            <Route path="/artifacts/:artifactId" element={<ArtifactPage />} />
            <Route path="/generations" element={<GenerationsPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/agents" element={<AgentsPage />} />
            <Route path="/agents/:agentId" element={<AgentDetailPage />} />
            <Route path="/spaces" element={<SpacesPage />} />
            <Route path="/spaces/:spaceId" element={<SpacePage />} />
            <Route path="/usage" element={<UsagePage />} />
            <Route path="/billing" element={<BillingPage />} />
            <Route path="/plots/:plotId" element={<PlotPage />} />
            <Route path="/plots/:plotId/tasks/:taskId" element={<PlotPage />} />

          </Route>

          {/* Fallback - redirect to home */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
          )}
        </Suspense>
      </div>
    </SettingsModalProvider>
    </CommandMenuProvider>
    <Toaster />
    </ErrorBoundary>
  )
}

export default App
