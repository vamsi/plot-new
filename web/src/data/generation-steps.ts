// =============================================================================
// GENERATING PAGE - STEPS & VIEWS
// =============================================================================

export interface GenerationStep {
  id: string
  label: string
  duration: number
}

export const GENERATION_STEPS: GenerationStep[] = [
  { id: 'analyze', label: 'Analyzing your goal', duration: 1200 },
  { id: 'structure', label: 'Structuring phases', duration: 1500 },
  { id: 'tasks', label: 'Creating tasks', duration: 2000 },
  { id: 'deps', label: 'Calculating dependencies', duration: 1800 },
  { id: 'insights', label: 'Generating insights', duration: 1500 },
]
