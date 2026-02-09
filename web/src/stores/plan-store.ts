// =============================================================================
// PLAN STORE
// Manages plans
// =============================================================================

import { create } from 'zustand'
import { api, ApiError } from '@/lib/api'
import type {
  Plan,
  Card,
  LayoutType,
  AIProgress,
  AIGeneratePlanRequest,
  AIUpdatePlanRequest,
  AIUpdatePlanResponse,
  AISSEEventType,
  AIClassification,
  AIPhase,
  AICard,
  AIDependency,
  AIGenerationComplete,
} from '@/types'

// =============================================================================
// TYPES
// =============================================================================

interface PlanState {
  // List of plans
  plans: Plan[]
  plansLoading: boolean
  plansError: string | null

  // Current plan being viewed
  currentPlan: Plan | null
  cards: Card[]
  isLoading: boolean
  error: string | null

  // View settings
  currentView: LayoutType
  showInsights: boolean

  // AI generation state
  aiGenerating: boolean
  aiProgress: AIProgress | null
  aiError: string | null
}

interface PlanActions {
  // Plan list operations (workspace-scoped)
  fetchPlans: (workspaceSlug: string, options?: { limit?: number }) => Promise<void>
  createPlan: (workspaceSlug: string, data: CreatePlanInput) => Promise<Plan | null>
  generatePlan: (workspaceSlug: string, goal: string, budget?: number) => Promise<Plan | null>
  deletePlan: (workspaceSlug: string, planId: string) => Promise<boolean>
  duplicatePlan: (workspaceSlug: string, planId: string, newName?: string) => Promise<Plan | null>

  // Current plan operations (workspace-scoped)
  fetchPlan: (workspaceSlug: string, planId: string) => Promise<void>
  updatePlan: (workspaceSlug: string, planId: string, data: Partial<CreatePlanInput>) => Promise<Plan | null>
  setCurrentPlan: (plan: Plan | null) => void
  clearCurrentPlan: () => void

  // Card operations (local state)
  setCards: (cards: Card[]) => void
  updateCard: (cardId: string, updates: Partial<Card>) => void
  addCard: (card: Card) => void
  removeCard: (cardId: string) => void

  // View settings
  setCurrentView: (view: LayoutType) => void
  toggleInsights: () => void

  // Clear errors
  clearError: () => void
  clearPlansError: () => void

  // Clear entire store (on workspace switch)
  clearStore: () => void

  // AI operations
  generatePlanWithAI: (
    workspaceSlug: string,
    request: AIGeneratePlanRequest
  ) => Promise<string | null>
  updatePlanWithAI: (
    workspaceSlug: string,
    planId: string,
    instruction: string
  ) => Promise<AIUpdatePlanResponse | null>
  clearAIState: () => void
}

interface CreatePlanInput {
  name: string
  description?: string
  goal?: string
  total_budget?: number
  currency?: string
  start_date?: string
  end_date?: string
  is_public?: boolean
  is_template?: boolean
  tags?: string[]
}

// =============================================================================
// STORE
// =============================================================================

const initialAIProgress: AIProgress = {
  status: '',
  classification: undefined,
  phases: [],
  cards: [],
  dependencies: [],
}

export const usePlanStore = create<PlanState & PlanActions>()((set, get) => ({
  // Initial state
  plans: [],
  plansLoading: false,
  plansError: null,

  currentPlan: null,
  cards: [],
  isLoading: false,
  error: null,

  currentView: 'board',
  showInsights: false,

  aiGenerating: false,
  aiProgress: null,
  aiError: null,

  // ---------------------------------------------------------------------------
  // Plan List Operations (workspace-scoped)
  // ---------------------------------------------------------------------------

  fetchPlans: async (workspaceSlug: string, options?: { limit?: number }) => {
    set({ plansLoading: true, plansError: null })

    try {
      const plans = await api.getPlans(workspaceSlug, { is_template: false, limit: options?.limit })
      set({ plans, plansLoading: false })
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to load plans'
      set({ plansError: message, plansLoading: false })
    }
  },

  createPlan: async (workspaceSlug: string, data: CreatePlanInput) => {
    set({ isLoading: true, error: null })

    try {
      const plan = await api.createPlan(workspaceSlug, data)
      set((state) => ({
        plans: [plan, ...state.plans],
        isLoading: false,
      }))
      return plan
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to create plan'
      set({ error: message, isLoading: false })
      return null
    }
  },

  generatePlan: async (workspaceSlug: string, goal: string, budget?: number) => {
    set({ isLoading: true, error: null })

    try {
      const plan = await api.generatePlan(workspaceSlug, { goal, budget })
      set((state) => ({
        plans: [plan, ...state.plans],
        isLoading: false,
      }))
      return plan
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to generate plan'
      set({ error: message, isLoading: false })
      return null
    }
  },

  deletePlan: async (workspaceSlug: string, planId: string) => {
    set({ isLoading: true, error: null })

    try {
      await api.deletePlan(workspaceSlug, planId)
      set((state) => ({
        plans: state.plans.filter((p) => p.id !== planId),
        currentPlan: state.currentPlan?.id === planId ? null : state.currentPlan,
        isLoading: false,
      }))
      return true
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to delete plan'
      set({ error: message, isLoading: false })
      return false
    }
  },

  duplicatePlan: async (workspaceSlug: string, planId: string, newName?: string) => {
    set({ isLoading: true, error: null })

    try {
      const plan = await api.duplicatePlan(workspaceSlug, planId, newName)
      set((state) => ({
        plans: [plan, ...state.plans],
        isLoading: false,
      }))
      return plan
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to duplicate plan'
      set({ error: message, isLoading: false })
      return null
    }
  },

  // ---------------------------------------------------------------------------
  // Current Plan Operations (workspace-scoped)
  // ---------------------------------------------------------------------------

  fetchPlan: async (workspaceSlug: string, planId: string) => {
    set({ isLoading: true, error: null })

    try {
      // Fetch plan and cards in parallel
      const [plan, cards] = await Promise.all([
        api.getPlan(workspaceSlug, planId),
        api.getCards(workspaceSlug, planId),
      ])
      set({ currentPlan: plan, cards, isLoading: false })
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to load plan'
      set({ error: message, isLoading: false, currentPlan: null, cards: [] })
    }
  },

  updatePlan: async (workspaceSlug: string, planId: string, data: Partial<CreatePlanInput>) => {
    set({ isLoading: true, error: null })

    try {
      const plan = await api.updatePlan(workspaceSlug, planId, data)
      set((state) => ({
        currentPlan: plan,
        plans: state.plans.map((p) => (p.id === planId ? plan : p)),
        isLoading: false,
      }))
      return plan
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to update plan'
      set({ error: message, isLoading: false })
      return null
    }
  },

  setCurrentPlan: (plan) => set({ currentPlan: plan }),

  clearCurrentPlan: () => set({ currentPlan: null, cards: [], error: null }),

  // ---------------------------------------------------------------------------
  // Card Operations (local state only for now)
  // ---------------------------------------------------------------------------

  setCards: (cards) => set({ cards }),

  updateCard: (cardId, updates) =>
    set((state) => ({
      cards: state.cards.map((c) => (c.id === cardId ? { ...c, ...updates } : c)),
    })),

  addCard: (card) =>
    set((state) => ({
      cards: [...state.cards, card],
    })),

  removeCard: (cardId) =>
    set((state) => ({
      cards: state.cards.filter((c) => c.id !== cardId),
    })),

  // ---------------------------------------------------------------------------
  // View Settings
  // ---------------------------------------------------------------------------

  setCurrentView: (currentView) => set({ currentView }),

  toggleInsights: () => set((state) => ({ showInsights: !state.showInsights })),

  // ---------------------------------------------------------------------------
  // Error Handling
  // ---------------------------------------------------------------------------

  clearError: () => set({ error: null }),

  clearPlansError: () => set({ plansError: null }),

  // Clear all data (called on workspace switch)
  clearStore: () => set({
    plans: [],
    plansLoading: false,
    plansError: null,
    currentPlan: null,
    cards: [],
    isLoading: false,
    error: null,
    aiGenerating: false,
    aiProgress: null,
    aiError: null,
  }),

  // ---------------------------------------------------------------------------
  // AI Operations
  // ---------------------------------------------------------------------------

  generatePlanWithAI: async (workspaceSlug: string, request: AIGeneratePlanRequest) => {
    set({
      aiGenerating: true,
      aiProgress: { ...initialAIProgress },
      aiError: null,
    })

    let planId: string | null = null

    try {
      await api.generatePlanAI(
        workspaceSlug,
        { ...request, stream: true },
        (event) => {
          const eventType = event.type as AISSEEventType

          switch (eventType) {
            case 'plan_created':
              // Plan stub created — capture planId early
              planId = (event.data as { plan_id: string })?.plan_id || planId
              break

            case 'status':
              set((state) => ({
                aiProgress: state.aiProgress
                  ? { ...state.aiProgress, status: event.message || '' }
                  : { ...initialAIProgress, status: event.message || '' },
              }))
              break

            case 'classification':
              set((state) => ({
                aiProgress: state.aiProgress
                  ? { ...state.aiProgress, classification: event.data as AIClassification }
                  : { ...initialAIProgress, classification: event.data as AIClassification },
              }))
              break

            case 'phase':
              set((state) => ({
                aiProgress: state.aiProgress
                  ? {
                      ...state.aiProgress,
                      phases: [...state.aiProgress.phases, event.data as AIPhase],
                    }
                  : { ...initialAIProgress, phases: [event.data as AIPhase] },
              }))
              break

            case 'card':
              set((state) => ({
                aiProgress: state.aiProgress
                  ? {
                      ...state.aiProgress,
                      cards: [...state.aiProgress.cards, event.data as AICard],
                    }
                  : { ...initialAIProgress, cards: [event.data as AICard] },
              }))
              break

            case 'dependency':
              set((state) => ({
                aiProgress: state.aiProgress
                  ? {
                      ...state.aiProgress,
                      dependencies: [...state.aiProgress.dependencies, event.data as AIDependency],
                    }
                  : { ...initialAIProgress, dependencies: [event.data as AIDependency] },
              }))
              break

            case 'complete':
              const complete = event.data as AIGenerationComplete
              planId = complete.plan_id
              set((state) => ({
                aiGenerating: false,
                aiProgress: state.aiProgress
                  ? { ...state.aiProgress, status: 'Complete' }
                  : { ...initialAIProgress, status: 'Complete' },
              }))
              break

            case 'error':
              set({
                aiGenerating: false,
                aiError: event.message || 'Generation failed',
              })
              break
          }
        }
      )

      // Refresh plans list after generation
      if (planId) {
        const plans = await api.getPlans(workspaceSlug, { is_template: false })
        set({ plans })
      }

      return planId
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'AI generation failed'
      set({ aiGenerating: false, aiError: message })
      return null
    }
  },

  updatePlanWithAI: async (workspaceSlug: string, planId: string, instruction: string) => {
    // Note: Don't set isLoading here - the AgentSidecar handles its own loading state
    // Setting isLoading would trigger the full-page "Loading plan..." spinner
    set({ error: null })

    try {
      const result = await api.updatePlanAI(workspaceSlug, planId, { instruction })

      // Refresh the current plan and cards silently
      const { currentPlan } = get()
      if (currentPlan?.id === planId) {
        const [plan, cards] = await Promise.all([
          api.getPlan(workspaceSlug, planId),
          api.getCards(workspaceSlug, planId),
        ])
        set({ currentPlan: plan, cards })
      }

      return result
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'AI update failed'
      set({ error: message })
      return null
    }
  },

  clearAIState: () => set({
    aiGenerating: false,
    aiProgress: null,
    aiError: null,
  }),
}))
