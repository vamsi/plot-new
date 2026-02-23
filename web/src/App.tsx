import { useEffect, lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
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
const TaskDetailRedirect = lazy(() => import('@/pages/task-detail-page').then(m => ({ default: m.TaskDetailRedirect })))
const TasksPage = lazy(() => import('@/pages/tasks-page').then(m => ({ default: m.TasksPage })))
const TaskFullPage = lazy(() => import('@/pages/task-detail-page').then(m => ({ default: m.TaskFullPage })))
const UsagePage = lazy(() => import('@/pages/usage-page').then(m => ({ default: m.UsagePage })))
const ArtifactListPage = lazy(() => import('@/pages/artifact-list-page').then(m => ({ default: m.ArtifactListPage })))
const ArtifactPage = lazy(() => import('@/pages/artifact-page').then(m => ({ default: m.ArtifactPage })))

// Public pages (no auth required) - in pages/public/
const PublicTemplatesPage = lazy(() => import('@/pages/public/templates-page').then(m => ({ default: m.TemplatesPage })))
const PricingPage = lazy(() => import('@/pages/public/pricing-page').then(m => ({ default: m.PricingPage })))
const FaqPage = lazy(() => import('@/pages/public/faq-page').then(m => ({ default: m.FaqPage })))
const BlogPage = lazy(() => import('@/pages/public/blog-page').then(m => ({ default: m.BlogPage })))
const SharedPlotPage = lazy(() => import('@/pages/public/shared-plot-page').then(m => ({ default: m.SharedPlotPage })))
const PlanBriefPage = lazy(() => import('@/pages/public/plan-brief-page').then(m => ({ default: m.PlanBriefPage })))
const ExecutionOsPage = lazy(() => import('@/pages/public/execution-os-page').then(m => ({ default: m.ExecutionOsPage })))
const ExplorePage = lazy(() => import('@/pages/public/explore-page').then(m => ({ default: m.ExplorePage })))

// =============================================================================
// LOADING FALLBACK
// =============================================================================

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center">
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

  useEffect(() => {
    checkAuth()
  }, [checkAuth])

  return (
    <ErrorBoundary>
    <CommandMenuProvider>
    <SettingsModalProvider>
      <div className="min-h-screen bg-background font-sans antialiased">
        <Suspense fallback={<PageLoader />}>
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
          <Route path="/brief/:shareToken" element={<PlanBriefPage />} />
          <Route path="/execution-os" element={<ExecutionOsPage />} />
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
            <Route path="/usage" element={<UsagePage />} />
            <Route path="/plots/:plotId" element={<PlotPage />} />
            <Route path="/plots/:plotId/tasks/:taskId" element={<TaskDetailRedirect />} />

          </Route>

          {/* Fallback - redirect to home */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </div>
    </SettingsModalProvider>
    </CommandMenuProvider>
    <Toaster />
    </ErrorBoundary>
  )
}

export default App
