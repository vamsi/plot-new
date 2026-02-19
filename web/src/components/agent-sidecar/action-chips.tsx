import { CheckIcon, PlugIcon } from '@/components/icons'
import type { ChatActionResult } from './types'

const ACTION_LABELS: Record<string, (a: ChatActionResult) => string> = {
  update_status: (a) => `Status → ${a.new || '?'}`,
  update_priority: (a) => `Priority → ${a.new || '?'}`,
  toggle_checklist_item: (a) => `${a.checked ? '\u2611' : '\u2610'} ${a.title || 'Checklist'}`,
  add_checklist_item: (a) => `+ ${a.title || 'Checklist item'}`,
  update_description: () => 'Description updated',
  generate_attachment: (a) => `Generated: ${a.title || 'Attachment'}`,
  update_due_date: (a) => `Due → ${a.new || '?'}`,
}

export function ActionChips({ actions }: { actions: ChatActionResult[] }) {
  if (actions.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1 mt-1.5">
      {actions.map((a, i) => {
        // Integration actions
        if (a.action?.startsWith('integration.')) {
          const parts = a.action.split('.')
          const provider = parts[1] || ''
          const actionKey = parts[2] || ''
          const label = `${provider}: ${actionKey}`
          return (
            <span
              key={i}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] font-medium"
            >
              <PlugIcon size={9} />
              {label}
            </span>
          )
        }
        const labelFn = ACTION_LABELS[a.action]
        const label = labelFn ? labelFn(a) : a.action
        return (
          <span
            key={i}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium"
          >
            <CheckIcon size={9} />
            {label}
          </span>
        )
      })}
    </div>
  )
}
