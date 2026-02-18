// =============================================================================
// PLAN STORE
// Manages plans and tasks
// =============================================================================

import { create } from 'zustand'
import { api, ApiError } from '@/lib/api'
import type {
  Plan,
  Task,
  LayoutType,
  PlanCollaborator,
  PropertyDefinition,
  SelectOption,
  AIProgress,
  AIGeneratePlanRequest,
  AIUpdatePlanResponse,
  AIPlanChatResponse,
  AISSEEventType,
  AIClassification,
  AIPhase,
  AITask,
  AIDependency,
  AIGenerationComplete,
} from '@/types'

// =============================================================================
// TYPES
// =============================================================================

interface PlanState {
  // List of plans
  plans: Plan[]
  plansTotal: number
  plansLoading: boolean
  plansError: string | null

  // Favorites
  favorites: Plan[]
  favoritesLoading: boolean

  // Recent plans
  recentPlans: Plan[]
  recentPlansLoading: boolean

  // Shared with me
  sharedPlans: Plan[]
  sharedPlansLoading: boolean

  // Collaborators for current plan
  collaborators: PlanCollaborator[]
  collaboratorsLoading: boolean

  // Current plan being viewed
  currentPlan: Plan | null
  tasks: Task[]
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
  // Plan list operations
  fetchPlans: (options?: { limit?: number; lifecycle?: string }) => Promise<void>
  loadMorePlans: (options?: { lifecycle?: string }) => Promise<void>
  createPlan: (data: CreatePlanInput) => Promise<Plan | null>
  generatePlan: (goal: string, budget?: number) => Promise<Plan | null>
  deletePlan: (planId: string) => Promise<boolean>
  duplicatePlan: (planId: string, newName?: string) => Promise<Plan | null>

  // Lifecycle operations
  completePlan: (planId: string) => Promise<boolean>
  archivePlan: (planId: string) => Promise<boolean>
  activatePlan: (planId: string) => Promise<boolean>

  // Favorites
  fetchFavorites: () => Promise<void>
  toggleFavorite: (planId: string) => Promise<boolean>

  // Recent plans
  fetchRecentPlans: () => Promise<void>

  // Shared with me
  fetchSharedPlans: () => Promise<void>

  // Collaborators
  fetchCollaborators: (planId: string) => Promise<void>
  addCollaborator: (planId: string, email: string, role?: string) => Promise<PlanCollaborator | null>
  updateCollaborator: (planId: string, collaboratorId: string, role: string) => Promise<boolean>
  removeCollaborator: (planId: string, collaboratorId: string) => Promise<boolean>

  // Phase operations
  createPhase: (planId: string, data: { name: string; slug: string; order?: number; color?: string; description?: string }) => Promise<boolean>
  updatePhase: (phaseId: string, data: { name?: string; color?: string; description?: string; order?: number }) => Promise<boolean>
  deletePhase: (phaseId: string) => Promise<boolean>
  reorderPhases: (planId: string, items: { id: string; order: number }[]) => Promise<boolean>

  // Property operations
  createProperty: (planId: string, data: { name: string; slug: string; property_type: string; options?: Array<{ value: string; label: string; color?: string; order?: number }> }) => Promise<PropertyDefinition | null>
  updateProperty: (propertyId: string, data: { name?: string; icon?: string; color?: string }) => Promise<boolean>
  deleteProperty: (propertyId: string) => Promise<boolean>
  createOption: (propertyId: string, data: { value: string; label: string; color?: string; order?: number }) => Promise<SelectOption | null>
  updateOption: (optionId: string, data: { label?: string; color?: string; value?: string }) => Promise<boolean>
  deleteOption: (optionId: string) => Promise<boolean>
  setPropertyValue: (taskId: string, propertyId: string, data: { value_option_id?: string; value_text?: string; value_number?: number; value_date?: string; value_bool?: boolean }) => Promise<boolean>

  // Current plan operations
  fetchPlan: (planId: string) => Promise<void>
  updatePlan: (planId: string, data: Partial<CreatePlanInput>) => Promise<Plan | null>
  setCurrentPlan: (plan: Plan | null) => void
  clearCurrentPlan: () => void

  // Task operations
  createTask: (planId: string, data: CreateTaskInput) => Promise<Task | null>
  deleteTask: (taskId: string) => Promise<boolean>
  setTasks: (tasks: Task[]) => void
  updateTask: (taskId: string, updates: Partial<Task>) => void
  addTask: (task: Task) => void
  removeTask: (taskId: string) => void

  // View settings
  setCurrentView: (view: LayoutType) => void
  toggleInsights: () => void

  // Clear errors
  clearError: () => void
  clearPlansError: () => void

  // AI operations
  generatePlanWithAI: (
    request: AIGeneratePlanRequest
  ) => Promise<string | null>
  updatePlanWithAI: (
    planId: string,
    instruction: string
  ) => Promise<AIUpdatePlanResponse | null>
  planChatAI: (
    planId: string,
    threadId: string,
    message: string
  ) => Promise<AIPlanChatResponse | null>
  clearAIState: () => void
}

interface CreateTaskInput {
  title: string
  description?: string
  phase_id?: string
  priority?: Task['priority']
  status?: Task['status']
  due_date?: string
  budget?: number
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
  settings?: Record<string, unknown>
  overview_blob?: Record<string, unknown>
  overview_text?: string
  overview_html?: string
}

// =============================================================================
// STORE
// =============================================================================

const initialAIProgress: AIProgress = {
  status: '',
  classification: undefined,
  phases: [],
  tasks: [],
  dependencies: [],
}

export const usePlanStore = create<PlanState & PlanActions>()((set, get) => ({
  // Initial state
  plans: [],
  plansTotal: 0,
  plansLoading: false,
  plansError: null,

  favorites: [],
  favoritesLoading: false,

  recentPlans: [],
  recentPlansLoading: false,

  sharedPlans: [],
  sharedPlansLoading: false,

  collaborators: [],
  collaboratorsLoading: false,

  currentPlan: null,
  tasks: [],
  isLoading: false,
  error: null,

  currentView: 'board',
  showInsights: false,

  aiGenerating: false,
  aiProgress: null,
  aiError: null,

  // ---------------------------------------------------------------------------
  // Plan List Operations
  // ---------------------------------------------------------------------------

  fetchPlans: async (options?: { limit?: number; lifecycle?: string }) => {
    set({ plansLoading: true, plansError: null })

    try {
      const result = await api.getPlans({
        is_template: false,
        limit: options?.limit,
        lifecycle: options?.lifecycle,
      })
      set({ plans: result.items, plansTotal: result.total, plansLoading: false })
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to load plans'
      set({ plansError: message, plansLoading: false })
    }
  },

  loadMorePlans: async (options?: { lifecycle?: string }) => {
    const { plans } = get()
    try {
      const result = await api.getPlans({
        is_template: false,
        lifecycle: options?.lifecycle,
        offset: plans.length,
      })
      set({ plans: [...plans, ...result.items], plansTotal: result.total })
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to load more plans'
      set({ plansError: message })
    }
  },

  createPlan: async (data: CreatePlanInput) => {
    set({ isLoading: true, error: null })

    try {
      const plan = await api.createPlan(data)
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

  generatePlan: async (goal: string, budget?: number) => {
    set({ isLoading: true, error: null })

    try {
      const plan = await api.generatePlan({ goal, budget })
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

  deletePlan: async (planId: string) => {
    set({ isLoading: true, error: null })

    try {
      await api.deletePlan(planId)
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

  duplicatePlan: async (planId: string, newName?: string) => {
    set({ isLoading: true, error: null })

    try {
      const plan = await api.duplicatePlan(planId, newName)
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
  // Lifecycle Operations
  // ---------------------------------------------------------------------------

  completePlan: async (planId: string) => {
    try {
      await api.completePlan(planId)
      set((state) => ({
        plans: state.plans.filter((p) => p.id !== planId),
      }))
      return true
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to complete plan'
      set({ plansError: message })
      return false
    }
  },

  archivePlan: async (planId: string) => {
    try {
      await api.archivePlan(planId)
      set((state) => ({
        plans: state.plans.filter((p) => p.id !== planId),
      }))
      return true
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to archive plan'
      set({ plansError: message })
      return false
    }
  },

  activatePlan: async (planId: string) => {
    try {
      await api.activatePlan(planId)
      set((state) => ({
        plans: state.plans.filter((p) => p.id !== planId),
      }))
      return true
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to activate plan'
      set({ plansError: message })
      return false
    }
  },

  // ---------------------------------------------------------------------------
  // Favorites
  // ---------------------------------------------------------------------------

  fetchFavorites: async () => {
    set({ favoritesLoading: true })
    try {
      const result = await api.getPlans({ is_favorite: true })
      set({ favorites: result.items, favoritesLoading: false })
    } catch {
      set({ favoritesLoading: false })
    }
  },

  toggleFavorite: async (planId: string) => {
    // Optimistic update
    const { plans, favorites, currentPlan } = get()
    const plan = plans.find((p) => p.id === planId) || currentPlan
    if (!plan) return false

    const newValue = !plan.is_favorite
    const updater = (p: Plan) => p.id === planId ? { ...p, is_favorite: newValue } : p

    set({
      plans: plans.map(updater),
      currentPlan: currentPlan?.id === planId ? { ...currentPlan, is_favorite: newValue } : currentPlan,
      favorites: newValue
        ? [...favorites, { ...plan, is_favorite: true }]
        : favorites.filter((f) => f.id !== planId),
    })

    try {
      await api.toggleFavorite(planId)
      return true
    } catch (err) {
      // Revert on failure
      const revert = (p: Plan) => p.id === planId ? { ...p, is_favorite: !newValue } : p
      set({
        plans: get().plans.map(revert),
        currentPlan: get().currentPlan?.id === planId
          ? { ...get().currentPlan!, is_favorite: !newValue }
          : get().currentPlan,
        favorites: !newValue
          ? [...get().favorites, { ...plan, is_favorite: true }]
          : get().favorites.filter((f) => f.id !== planId),
      })
      return false
    }
  },

  // ---------------------------------------------------------------------------
  // Recent Plans
  // ---------------------------------------------------------------------------

  fetchRecentPlans: async () => {
    set({ recentPlansLoading: true })
    try {
      const result = await api.getPlans({ limit: 25 })
      set({ recentPlans: result.items, recentPlansLoading: false })
    } catch {
      set({ recentPlansLoading: false })
    }
  },

  // ---------------------------------------------------------------------------
  // Shared with me
  // ---------------------------------------------------------------------------

  fetchSharedPlans: async () => {
    set({ sharedPlansLoading: true })
    try {
      const result = await api.getSharedPlans()
      set({ sharedPlans: result.items, sharedPlansLoading: false })
    } catch {
      set({ sharedPlansLoading: false })
    }
  },

  // ---------------------------------------------------------------------------
  // Collaborators
  // ---------------------------------------------------------------------------

  fetchCollaborators: async (planId: string) => {
    set({ collaboratorsLoading: true })
    try {
      const collaborators = await api.getCollaborators(planId)
      set({ collaborators, collaboratorsLoading: false })
    } catch {
      set({ collaboratorsLoading: false })
    }
  },

  addCollaborator: async (planId: string, email: string, role?: string) => {
    try {
      const collaborator = await api.addCollaborator(planId, { email, role })
      set((state) => ({ collaborators: [...state.collaborators, collaborator] }))
      return collaborator
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to add collaborator'
      throw new Error(message)
    }
  },

  updateCollaborator: async (planId: string, collaboratorId: string, role: string) => {
    // Optimistic update
    const { collaborators } = get()
    set({
      collaborators: collaborators.map((c) =>
        c.id === collaboratorId ? { ...c, role: role as PlanCollaborator['role'] } : c
      ),
    })
    try {
      await api.updateCollaborator(planId, collaboratorId, { role })
      return true
    } catch {
      // Revert
      set({ collaborators })
      return false
    }
  },

  removeCollaborator: async (planId: string, collaboratorId: string) => {
    const { collaborators } = get()
    // Optimistic removal
    set({ collaborators: collaborators.filter((c) => c.id !== collaboratorId) })
    try {
      await api.removeCollaborator(planId, collaboratorId)
      return true
    } catch {
      // Revert
      set({ collaborators })
      return false
    }
  },

  // ---------------------------------------------------------------------------
  // Phase Operations
  // ---------------------------------------------------------------------------

  createPhase: async (planId, data) => {
    try {
      await api.createPhase(planId, data)
      const [plan, tasks] = await Promise.all([api.getPlan(planId), api.getTasks(planId)])
      set({ currentPlan: plan, tasks })
      return true
    } catch {
      return false
    }
  },

  updatePhase: async (phaseId, data) => {
    try {
      await api.updatePhase(phaseId, data)
      const planId = get().currentPlan?.id
      if (planId) {
        const [plan, tasks] = await Promise.all([api.getPlan(planId), api.getTasks(planId)])
        set({ currentPlan: plan, tasks })
      }
      return true
    } catch {
      return false
    }
  },

  deletePhase: async (phaseId) => {
    try {
      await api.deletePhase(phaseId)
      const planId = get().currentPlan?.id
      if (planId) {
        const [plan, tasks] = await Promise.all([api.getPlan(planId), api.getTasks(planId)])
        set({ currentPlan: plan, tasks })
      }
      return true
    } catch {
      return false
    }
  },

  reorderPhases: async (planId, items) => {
    try {
      await api.reorderPhases(planId, items)
      const [plan, tasks] = await Promise.all([api.getPlan(planId), api.getTasks(planId)])
      set({ currentPlan: plan, tasks })
      return true
    } catch {
      return false
    }
  },

  // ---------------------------------------------------------------------------
  // Property Operations
  // ---------------------------------------------------------------------------

  createProperty: async (planId, data) => {
    try {
      const prop = await api.createProperty(planId, data)
      const plan = await api.getPlan(planId)
      set({ currentPlan: plan })
      return prop
    } catch {
      return null
    }
  },

  updateProperty: async (propertyId, data) => {
    try {
      await api.updateProperty(propertyId, data)
      const planId = get().currentPlan?.id
      if (planId) {
        const plan = await api.getPlan(planId)
        set({ currentPlan: plan })
      }
      return true
    } catch {
      return false
    }
  },

  deleteProperty: async (propertyId) => {
    try {
      await api.deleteProperty(propertyId)
      const planId = get().currentPlan?.id
      if (planId) {
        const plan = await api.getPlan(planId)
        set({ currentPlan: plan })
      }
      return true
    } catch {
      return false
    }
  },

  createOption: async (propertyId, data) => {
    try {
      const option = await api.createOption(propertyId, data)
      const planId = get().currentPlan?.id
      if (planId) {
        const plan = await api.getPlan(planId)
        set({ currentPlan: plan })
      }
      return option
    } catch {
      return null
    }
  },

  updateOption: async (optionId, data) => {
    try {
      await api.updateOption(optionId, data)
      const planId = get().currentPlan?.id
      if (planId) {
        const plan = await api.getPlan(planId)
        set({ currentPlan: plan })
      }
      return true
    } catch {
      return false
    }
  },

  deleteOption: async (optionId) => {
    try {
      await api.deleteOption(optionId)
      const planId = get().currentPlan?.id
      if (planId) {
        const plan = await api.getPlan(planId)
        set({ currentPlan: plan })
      }
      return true
    } catch {
      return false
    }
  },

  setPropertyValue: async (taskId, propertyId, data) => {
    try {
      await api.setPropertyValue(taskId, propertyId, data)
      const planId = get().currentPlan?.id
      if (planId) {
        const tasks = await api.getTasks(planId)
        set({ tasks })
      }
      return true
    } catch {
      return false
    }
  },

  // ---------------------------------------------------------------------------
  // Current Plan Operations
  // ---------------------------------------------------------------------------

  fetchPlan: async (planId: string) => {
    set({ isLoading: true, error: null })

    try {
      // Fetch plan and tasks in parallel
      const [plan, tasks] = await Promise.all([
        api.getPlan(planId),
        api.getTasks(planId),
      ])
      set({ currentPlan: plan, tasks, isLoading: false })
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to load plan'
      set({ error: message, isLoading: false, currentPlan: null, tasks: [] })
    }
  },

  updatePlan: async (planId: string, data: Partial<CreatePlanInput>) => {
    set({ isLoading: true, error: null })

    try {
      const plan = await api.updatePlan(planId, data)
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

  clearCurrentPlan: () => set({ currentPlan: null, tasks: [], error: null }),

  // ---------------------------------------------------------------------------
  // Task Operations
  // ---------------------------------------------------------------------------

  createTask: async (planId: string, data: CreateTaskInput) => {
    try {
      const task = await api.createTask(planId, data)
      set((state) => ({ tasks: [...state.tasks, task] }))
      // Refresh plan to update total_tasks counter
      const plan = await api.getPlan(planId)
      set({ currentPlan: plan })
      return task
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to create task'
      set({ error: message })
      return null
    }
  },

  deleteTask: async (taskId: string) => {
    const { tasks, currentPlan } = get()
    const removedTask = tasks.find((t) => t.id === taskId)

    // Optimistic removal
    set({ tasks: tasks.filter((t) => t.id !== taskId) })

    try {
      await api.deleteTask(taskId)
      // Refresh plan to update total_tasks counter
      if (currentPlan) {
        const plan = await api.getPlan(currentPlan.id)
        set({ currentPlan: plan })
      }
      return true
    } catch {
      // Revert on failure — don't set store error (that would 404 the plan page)
      if (removedTask) {
        set((state) => ({ tasks: [...state.tasks, removedTask] }))
      }
      return false
    }
  },

  setTasks: (tasks) => set({ tasks }),

  updateTask: (taskId, updates) =>
    set((state) => ({
      tasks: state.tasks.map((t) => (t.id === taskId ? { ...t, ...updates } : t)),
    })),

  addTask: (task) =>
    set((state) => ({
      tasks: [...state.tasks, task],
    })),

  removeTask: (taskId) =>
    set((state) => ({
      tasks: state.tasks.filter((t) => t.id !== taskId),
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

  // ---------------------------------------------------------------------------
  // AI Operations
  // ---------------------------------------------------------------------------

  generatePlanWithAI: async (request: AIGeneratePlanRequest) => {
    set({
      aiGenerating: true,
      aiProgress: { ...initialAIProgress },
      aiError: null,
    })

    let planId: string | null = null

    try {
      await api.generatePlanAI(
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

            case 'task':
              set((state) => ({
                aiProgress: state.aiProgress
                  ? {
                      ...state.aiProgress,
                      tasks: [...state.aiProgress.tasks, event.data as AITask],
                    }
                  : { ...initialAIProgress, tasks: [event.data as AITask] },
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
        const result = await api.getPlans({ is_template: false })
        set({ plans: result.items, plansTotal: result.total })
      }

      return planId
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'AI generation failed'
      set({ aiGenerating: false, aiError: message })
      return null
    }
  },

  updatePlanWithAI: async (planId: string, instruction: string) => {
    // Note: Don't set isLoading here - the AgentSidecar handles its own loading state
    // Setting isLoading would trigger the full-page "Loading plan..." spinner
    set({ error: null })

    try {
      const result = await api.updatePlanAI(planId, { instruction })

      // Refresh the current plan and tasks silently
      const { currentPlan } = get()
      if (currentPlan?.id === planId) {
        const [plan, tasks] = await Promise.all([
          api.getPlan(planId),
          api.getTasks(planId),
        ])
        set({ currentPlan: plan, tasks })
      }

      return result
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'AI update failed'
      set({ error: message })
      return null
    }
  },

  planChatAI: async (planId: string, threadId: string, message: string) => {
    set({ error: null })

    try {
      const result = await api.planChatAI(planId, threadId, message)

      // Refresh the current plan and tasks silently
      const { currentPlan } = get()
      if (currentPlan?.id === planId) {
        const [plan, tasks] = await Promise.all([
          api.getPlan(planId),
          api.getTasks(planId),
        ])
        set({ currentPlan: plan, tasks })
      }

      return result
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'AI plan chat failed'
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
