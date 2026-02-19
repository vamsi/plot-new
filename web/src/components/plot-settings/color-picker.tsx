import { useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { PHASE_COLORS } from '@/components/plot-views/shared'

export function ColorPicker({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="size-3.5 rounded-full flex-shrink-0 ring-1 ring-black/10 transition-transform hover:scale-125"
          style={{ backgroundColor: color }}
          aria-label="Change color"
        />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2.5" align="start" sideOffset={8}>
        <div className="grid grid-cols-6 gap-1.5">
          {PHASE_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => {
                onChange(c)
                setOpen(false)
              }}
              className={cn(
                'size-6 rounded-full transition-all hover:scale-110',
                c === color
                  ? 'ring-2 ring-foreground ring-offset-2 ring-offset-background'
                  : 'ring-1 ring-black/10'
              )}
              style={{ backgroundColor: c }}
              aria-label={`Color ${c}`}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
