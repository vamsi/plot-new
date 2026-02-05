// =============================================================================
// AUTH STORE
// Manages user authentication state with passwordless API integration
// =============================================================================

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { api, ApiError, RateLimitError, ValidationError } from '@/lib/api'
import type { UserResponse, WorkspaceResponse } from '@/lib/api'

// =============================================================================
// TYPES
// =============================================================================

interface User {
  id: string
  name: string
  email: string
  username: string | null
  avatar?: string
  isVerified: boolean
  isOnboarded: boolean
  role?: string
  company?: string
}

interface Workspace {
  id: string
  name: string
  slug: string
  tier: 'free' | 'pro' | 'team' | 'enterprise'
}

type AuthStep = 'email' | 'code' | 'authenticated'

interface AuthState {
  // State
  isAuthenticated: boolean
  isLoading: boolean
  authChecked: boolean  // True once initial auth check completes
  user: User | null
  workspaces: Workspace[]
  currentWorkspace: Workspace | null
  credits: number
  sidebarCollapsed: boolean
  error: string | null
  rateLimitRetryAfter: number | null

  // Passwordless flow state
  authStep: AuthStep
  pendingEmail: string | null
  codeExpiresIn: number | null
  isNewUser: boolean

  // Actions
  sendCode: (email: string) => Promise<boolean>
  verifyCode: (code: string) => Promise<boolean>
  completeOnboarding: (data: OnboardingData) => Promise<{ success: boolean; workspaceSlug?: string }>
  createWorkspace: (name: string) => Promise<{ success: boolean; workspaceSlug?: string }>
  fetchWorkspaces: () => Promise<void>
  setCurrentWorkspace: (slug: string) => void
  logout: () => Promise<void>
  checkAuth: () => Promise<void>
  resetAuthFlow: () => void
  clearError: () => void
  setCredits: (credits: number) => void
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
}

interface OnboardingData {
  fullName: string
  role: string
  referralSource?: string
  company?: string
  companySize?: string
  useCase?: string
  workspaceName: string
}

// =============================================================================
// HELPERS
// =============================================================================

/**
 * Maps the API user response to the internal User type.
 * Handles fallbacks for missing fields (e.g., name from username or email).
 */
function mapUserResponse(user: UserResponse): User {
  return {
    id: user.id,
    name: user.full_name || user.username || user.email.split('@')[0],
    email: user.email,
    username: user.username,
    avatar: user.avatar_url || undefined,
    isVerified: user.is_verified,
    isOnboarded: user.is_onboarded,
    role: user.role || undefined,
    company: user.company || undefined,
  }
}

type WorkspaceTier = 'free' | 'pro' | 'team' | 'enterprise'

/**
 * Maps the API workspace response to the internal Workspace type.
 * Extracts subscription tier from workspace settings with 'free' as default.
 */
function mapWorkspaceResponse(ws: WorkspaceResponse): Workspace {
  // Get tier from API response settings or default to 'free'
  // The backend will include 'tier' in workspace settings when billing is implemented
  const tierFromSettings = (ws.settings as { tier?: WorkspaceTier })?.tier
  const validTiers: WorkspaceTier[] = ['free', 'pro', 'team', 'enterprise']
  const tier: WorkspaceTier = tierFromSettings && validTiers.includes(tierFromSettings)
    ? tierFromSettings
    : 'free'

  return {
    id: ws.id,
    name: ws.name,
    slug: ws.slug,
    tier,
  }
}

// =============================================================================
// STORE
// =============================================================================

/**
 * Global auth store managing user authentication state.
 * Implements passwordless (email code) authentication flow with JWT tokens.
 *
 * Flow: email -> code -> authenticated
 * - sendCode: Initiates auth by sending verification code to email
 * - verifyCode: Verifies code and establishes authenticated session
 * - completeOnboarding: For new users, sets up profile and first workspace
 *
 * Persists sidebar state and current workspace to localStorage.
 */
export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      // Initial state
      isAuthenticated: false,
      isLoading: false,
      authChecked: false,  // Becomes true after first checkAuth completes
      user: null,
      workspaces: [],
      currentWorkspace: null,
      credits: 0,
      sidebarCollapsed: false,
      error: null,
      rateLimitRetryAfter: null,

      // Passwordless flow state
      authStep: 'email',
      pendingEmail: null,
      codeExpiresIn: null,
      isNewUser: false,

      // Step 1: Send verification code to email
      sendCode: async (email: string): Promise<boolean> => {
        set({ isLoading: true, error: null, rateLimitRetryAfter: null })

        try {
          const response = await api.sendCode(email)

          set({
            isLoading: false,
            authStep: 'code',
            pendingEmail: email,
            codeExpiresIn: response.expires_in,
            error: null,
          })

          return true
        } catch (err) {
          let errorMessage = 'Failed to send code'
          let retryAfter: number | null = null

          if (err instanceof RateLimitError) {
            errorMessage = err.message
            retryAfter = err.retryAfter || 60
          } else if (err instanceof ValidationError) {
            errorMessage = err.message
          } else if (err instanceof ApiError) {
            errorMessage = err.message
          } else if (err instanceof Error) {
            errorMessage = err.message
          }

          set({
            isLoading: false,
            error: errorMessage,
            rateLimitRetryAfter: retryAfter,
          })

          return false
        }
      },

      // Step 2: Verify code and complete authentication
      verifyCode: async (code: string): Promise<boolean> => {
        const { pendingEmail } = get()

        if (!pendingEmail) {
          set({ error: 'No email provided. Please start over.' })
          return false
        }

        set({ isLoading: true, error: null, rateLimitRetryAfter: null })

        try {
          const { user, isNewUser } = await api.verifyCode(pendingEmail, code)

          set({
            isAuthenticated: true,
            isLoading: false,
            authStep: 'authenticated',
            user: mapUserResponse(user),
            isNewUser,
            credits: 0,
            error: null,
            pendingEmail: null,
            codeExpiresIn: null,
          })

          // Fetch workspaces if user is onboarded
          if (user.is_onboarded) {
            await get().fetchWorkspaces()
          }

          return true
        } catch (err) {
          let errorMessage = 'Invalid verification code'
          let retryAfter: number | null = null

          if (err instanceof RateLimitError) {
            errorMessage = err.message
            retryAfter = err.retryAfter || 60
          } else if (err instanceof ValidationError) {
            errorMessage = err.message
          } else if (err instanceof ApiError) {
            errorMessage = err.message
          } else if (err instanceof Error) {
            errorMessage = err.message
          }

          set({
            isLoading: false,
            error: errorMessage,
            rateLimitRetryAfter: retryAfter,
          })

          return false
        }
      },

      // Complete onboarding
      completeOnboarding: async (data: OnboardingData) => {
        set({ isLoading: true, error: null })

        try {
          const response = await api.completeOnboarding({
            full_name: data.fullName,
            role: data.role,
            referral_source: data.referralSource,
            company: data.company,
            company_size: data.companySize,
            use_case: data.useCase,
            workspace_name: data.workspaceName,
          })

          const workspace = mapWorkspaceResponse(response.workspace)

          set({
            isLoading: false,
            user: mapUserResponse(response.user),
            workspaces: [workspace],
            currentWorkspace: workspace,
            error: null,
          })

          return { success: true, workspaceSlug: workspace.slug }
        } catch (err) {
          let errorMessage = 'Failed to complete onboarding'

          if (err instanceof ApiError) {
            errorMessage = err.message
          } else if (err instanceof Error) {
            errorMessage = err.message
          }

          set({
            isLoading: false,
            error: errorMessage,
          })

          return { success: false }
        }
      },

      // Create additional workspace
      createWorkspace: async (name: string) => {
        set({ isLoading: true, error: null })

        try {
          const response = await api.createWorkspace({ name })
          const workspace = mapWorkspaceResponse(response)

          set((state) => ({
            isLoading: false,
            workspaces: [...state.workspaces, workspace],
            currentWorkspace: workspace,
            error: null,
          }))

          return { success: true, workspaceSlug: workspace.slug }
        } catch (err) {
          let errorMessage = 'Failed to create workspace'

          if (err instanceof ApiError) {
            errorMessage = err.message
          } else if (err instanceof Error) {
            errorMessage = err.message
          }

          set({
            isLoading: false,
            error: errorMessage,
          })

          return { success: false }
        }
      },

      // Fetch user's workspaces
      fetchWorkspaces: async () => {
        try {
          const workspacesData = await api.getWorkspaces()
          const workspaces = workspacesData.map(mapWorkspaceResponse)

          set((state) => ({
            workspaces,
            currentWorkspace: state.currentWorkspace || workspaces[0] || null,
          }))
        } catch {
          // Silently fail - workspaces will be empty
        }
      },

      // Set current workspace by slug
      setCurrentWorkspace: (slug: string) => {
        const { workspaces } = get()
        const workspace = workspaces.find((w) => w.slug === slug)
        if (workspace) {
          set({ currentWorkspace: workspace })
        }
      },

      // Logout
      logout: async (): Promise<void> => {
        try {
          await api.logout()
        } catch {
          // Ignore logout errors
        } finally {
          set({
            isAuthenticated: false,
            authChecked: true,  // Keep true - we know auth state (logged out)
            user: null,
            workspaces: [],
            currentWorkspace: null,
            credits: 0,
            error: null,
            rateLimitRetryAfter: null,
            authStep: 'email',
            pendingEmail: null,
            codeExpiresIn: null,
            isNewUser: false,
          })
        }
      },

      // Check if user is authenticated (on app load)
      checkAuth: async (): Promise<void> => {
        if (!api.isAuthenticated()) {
          set({ isAuthenticated: false, user: null, authStep: 'email', authChecked: true })
          return
        }

        set({ isLoading: true })

        try {
          const user = await api.getCurrentUser()

          set({
            isAuthenticated: true,
            isLoading: false,
            authStep: 'authenticated',
            user: mapUserResponse(user),
          })

          // Fetch workspaces if user is onboarded
          if (user.is_onboarded) {
            await get().fetchWorkspaces()
          }

          // Mark auth check as complete
          set({ authChecked: true })
        } catch {
          set({
            isAuthenticated: false,
            isLoading: false,
            user: null,
            workspaces: [],
            currentWorkspace: null,
            authStep: 'email',
            authChecked: true,
          })
        }
      },

      // Reset auth flow (go back to email step)
      resetAuthFlow: () =>
        set({
          authStep: 'email',
          pendingEmail: null,
          codeExpiresIn: null,
          error: null,
          rateLimitRetryAfter: null,
        }),

      // Clear error
      clearError: () => set({ error: null, rateLimitRetryAfter: null }),

      // Other actions
      setCredits: (credits) => set({ credits }),
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
    }),
    {
      name: 'plane_auth',
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
        currentWorkspace: state.currentWorkspace,
      }),
    }
  )
)

// =============================================================================
// EXPORTS
// =============================================================================

export type { User, Workspace, AuthStep, OnboardingData }
