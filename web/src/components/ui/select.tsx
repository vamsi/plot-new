import * as React from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Styled native <select> that hides the browser chevron and renders
 * a consistent Lucide icon instead. Drop-in replacement for <select>.
 */
const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <div className="relative">
    <select
      ref={ref}
      className={cn(
        'appearance-none w-full h-8 pl-2 pr-7 text-sm bg-secondary rounded-md border-none outline-hidden',
        'focus:ring-2 focus:ring-primary/50 text-foreground truncate',
        className,
      )}
      {...props}
    >
      {children}
    </select>
    <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
  </div>
))
Select.displayName = 'Select'

export { Select }
