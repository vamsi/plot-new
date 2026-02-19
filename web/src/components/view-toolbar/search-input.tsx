// =============================================================================
// SEARCH INPUT
// Expandable search field for the view toolbar
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { SearchIcon, XIcon } from '@/components/icons'

export function SearchInput({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [isExpanded, setIsExpanded] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isExpanded && inputRef.current) {
      inputRef.current.focus()
    }
  }, [isExpanded])

  const handleClear = () => {
    onChange('')
    setIsExpanded(false)
  }

  if (!isExpanded && !value) {
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setIsExpanded(true)}
        className="gap-2 text-muted-foreground"
      >
        <SearchIcon size={14} />
        Search
      </Button>
    )
  }

  return (
    <div className="relative flex items-center">
      <SearchIcon size={14} className="absolute left-2.5 text-muted-foreground" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => !value && setIsExpanded(false)}
        placeholder="Search..."
        className="h-8 w-48 pl-8 pr-8 text-sm bg-secondary rounded-lg border-none outline-hidden focus:ring-2 focus:ring-primary/50 placeholder:text-muted-foreground"
      />
      {value && (
        <button
          onClick={handleClear}
          className="absolute right-2 p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
        >
          <XIcon size={12} />
        </button>
      )}
    </div>
  )
}
