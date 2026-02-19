import type { TaskChange } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

export interface AgentContext {
  plotId: string
  plotName: string
  taskId: string | null
  taskTitle: string | null
}

export interface ChatActionResult {
  action: string
  title?: string
  old?: string
  new?: string
  checked?: boolean
  [key: string]: unknown
}

export interface SidecarMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at?: string
  attachment_ids?: string[]
  actions?: ChatActionResult[]
  tokens_used?: { input: number; output: number; total?: number }
  taskChanges?: {
    added: TaskChange[]
    modified: TaskChange[]
    removed: TaskChange[]
  }
}

export interface AgentTask {
  id: string
  title: string
  completed: boolean
}

// =============================================================================
// HELPERS
// =============================================================================

export function formatTime(dateStr: string): string {
  try {
    const date = new Date(dateStr)
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function stripMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .trim()
}
