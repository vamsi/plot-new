import { Button } from '@/components/ui/button'
import { AlertIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

interface ClarificationCardProps {
  question: string
  options: Array<{ label: string; value: string }>
  onSelect: (value: string) => void
  disabled?: boolean
}

export function ClarificationCard({ question, options, onSelect, disabled }: ClarificationCardProps) {
  return (
    <div className="mt-2 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
      <div className="flex items-start gap-2 mb-2.5">
        <AlertIcon size={14} className="text-amber-500 flex-shrink-0 mt-0.5" />
        <p className="text-xs text-foreground leading-relaxed">{question}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        {options.map((option) => (
          <Button
            key={option.value}
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onSelect(option.value)}
            className={cn(
              'justify-start text-xs h-8 font-normal',
              'hover:bg-amber-500/10 hover:border-amber-500/30'
            )}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  )
}
