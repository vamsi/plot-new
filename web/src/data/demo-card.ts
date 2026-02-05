// =============================================================================
// DEMO CARD DETAIL DATA
// For development and testing - will be replaced by API data
// =============================================================================

// -----------------------------------------------------------------------------
// TYPES
// -----------------------------------------------------------------------------

export interface Label {
  id: string
  name: string
  color: string
}

export interface ChecklistItem {
  id: string
  text: string
  checked: boolean
}

export interface Dependency {
  id: string
  title: string
  done: boolean
}

export interface CardDetail {
  id: string
  title: string
  phase: string
  phaseColor: string
  status: string
  priority: string
  budget: number
  dueDate: string
  estimatedTime: string
  description: string
  labels: Label[]
  checklist: ChecklistItem[]
  dependsOn: Dependency[]
  blocking: Dependency[]
}

export interface Thread {
  id: string
  title: string
  messageCount: number
}

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: string
  artifacts?: string[]
}

export type ArtifactPreview =
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'checklist'; items: { text: string; checked: boolean }[] }
  | { type: 'document'; content: string }

export interface Artifact {
  id: string
  title: string
  type: 'Spreadsheet' | 'Email' | 'Checklist' | 'Document'
  color: string
  preview?: ArtifactPreview
}

// -----------------------------------------------------------------------------
// DEMO CARD DATA
// -----------------------------------------------------------------------------

export const DEMO_CARD: CardDetail = {
  id: '4',
  title: 'Book venue',
  phase: 'Foundation',
  phaseColor: '#3B82F6',
  status: 'in_progress',
  priority: 'critical',
  budget: 18500,
  dueDate: '2024-02-15',
  estimatedTime: '4-6 days',
  description:
    'Research, compare, and book the wedding venue. This is the most critical decision as it affects catering, photography, and guest logistics. October in Napa is peak season - venues book 12-18 months out.',
  labels: [
    { id: '1', name: 'Urgent', color: '#EF4444' },
    { id: '2', name: 'Venue', color: '#F59E0B' },
  ],
  checklist: [
    { id: '1', text: 'Research top 10 Napa venues', checked: true },
    { id: '2', text: 'Schedule site visits', checked: true },
    { id: '3', text: 'Compare pricing and packages', checked: false },
    { id: '4', text: 'Negotiate contract terms', checked: false },
    { id: '5', text: 'Sign agreement and pay deposit', checked: false },
  ],
  dependsOn: [
    { id: '1', title: 'Define wedding vision', done: true },
    { id: '2', title: 'Set budget', done: true },
  ],
  blocking: [
    { id: '3', title: 'Book caterer', done: false },
    { id: '4', title: 'Book photographer', done: false },
  ],
}

// -----------------------------------------------------------------------------
// THREADS DATA
// -----------------------------------------------------------------------------

export const DEMO_THREADS: Thread[] = [
  { id: 'thread-1', title: 'Venue Research', messageCount: 6 },
  { id: 'thread-2', title: 'Budget Negotiation', messageCount: 4 },
]

export const DEMO_MESSAGES: Record<string, Message[]> = {
  'thread-1': [
    {
      id: '1',
      role: 'assistant',
      content:
        "I've analyzed Napa venues for your 150-guest October wedding. V. Sattui Winery scores highest (94/100) based on your budget and requirements.",
      artifacts: ['venue-comparison'],
      timestamp: '10:30 AM',
    },
    {
      id: '2',
      role: 'user',
      content: 'Can you make a site visit checklist?',
      timestamp: '10:35 AM',
    },
    {
      id: '3',
      role: 'assistant',
      content: 'Done - I created a 32-point checklist covering capacity, weather backup, and logistics.',
      artifacts: ['site-checklist'],
      timestamp: '10:38 AM',
    },
  ],
  'thread-2': [
    {
      id: '4',
      role: 'user',
      content: 'The venue quoted $25,000. Is there room to negotiate?',
      timestamp: '3:20 PM',
    },
    {
      id: '5',
      role: 'assistant',
      content: 'Yes. Target: $22-23K via off-peak timing and F&B minimums.',
      artifacts: ['negotiation-guide'],
      timestamp: '3:25 PM',
    },
  ],
}

// -----------------------------------------------------------------------------
// ARTIFACTS DATA
// -----------------------------------------------------------------------------

export const DEMO_ARTIFACTS: Artifact[] = [
  {
    id: 'venue-comparison',
    title: 'Venue Comparison',
    type: 'Spreadsheet',
    color: '#22C55E',
    preview: {
      type: 'table',
      headers: ['Venue', 'Capacity', 'Cost', 'Score'],
      rows: [
        ['V. Sattui Winery', '150', '$18,500', '94'],
        ['Beringer Vineyards', '200', '$22,000', '88'],
        ['Charles Krug', '180', '$19,000', '85'],
      ],
    },
  },
  {
    id: 'site-checklist',
    title: 'Site Visit Checklist',
    type: 'Checklist',
    color: '#8B5CF6',
    preview: {
      type: 'checklist',
      items: [
        { text: 'Check guest capacity', checked: true },
        { text: 'Confirm rain backup', checked: true },
        { text: 'Review catering kitchen', checked: false },
        { text: 'Ask about noise restrictions', checked: false },
      ],
    },
  },
  {
    id: 'negotiation-guide',
    title: 'Negotiation Guide',
    type: 'Document',
    color: '#F59E0B',
    preview: {
      type: 'document',
      content:
        '# Negotiation Guide\n\n## Key Areas\n1. Off-peak timing: 15-20% discount\n2. F&B minimums\n3. Corkage fees\n\n## Target\n$22,000-23,000',
    },
  },
]
