import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

export function formatDate(date: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(date))
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

export function getPriorityLabel(priority: string): string {
  const labels: Record<string, string> = {
    critical: '!!!',
    high: '!!',
    medium: '!',
    low: '—',
  }
  return labels[priority] || '—'
}

export function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    todo: 'text-muted-foreground',
    in_progress: 'text-primary',
    done: 'text-success',
    blocked: 'text-destructive',
    cancelled: 'text-muted-foreground',
  }
  return colors[status] || 'text-muted-foreground'
}

export function getPhaseColor(phase: string): string {
  const colors: Record<string, string> = {
    foundation: '#CFA544',
    core: '#5A9CF0',
    details: '#9A7AF4',
    logistics: '#38C9A2',
    sprint: '#E8884C',
    final: '#3CD68C',
  }
  return colors[phase] || '#888888'
}
