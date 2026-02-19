import { useState, useRef } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { MessageIcon, PlusIcon, ChevronDownIcon, TrashIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import type { Thread } from '@/types'
import type { SidecarMessage } from './types'

interface ThreadSelectorProps {
  threads: Thread[]
  activeThread: Thread | null
  messages: SidecarMessage[]
  onSwitch: (thread: Thread) => void
  onNew: () => void
  onDelete: (threadId: string) => void
  onRename: (threadId: string, title: string) => void
}

export function ThreadSelector({ threads, activeThread, messages, onSwitch, onNew, onDelete, onRename }: ThreadSelectorProps) {
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const titleInputRef = useRef<HTMLInputElement>(null)

  const startEditing = () => {
    if (!activeThread) return
    setEditTitle(activeThread.title || '')
    setIsEditingTitle(true)
    setTimeout(() => titleInputRef.current?.focus(), 0)
  }

  const saveTitle = () => {
    setIsEditingTitle(false)
    const trimmed = editTitle.trim()
    if (!trimmed || !activeThread || trimmed === (activeThread.title || '')) return
    onRename(activeThread.id, trimmed)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-muted/50 transition-colors text-muted-foreground hover:text-foreground min-w-0 max-w-[180px]">
          <MessageIcon size={13} className="flex-shrink-0" />
          {isEditingTitle ? (
            <input
              ref={titleInputRef}
              value={editTitle}
              onChange={e => setEditTitle(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={e => {
                if (e.key === 'Enter') saveTitle()
                if (e.key === 'Escape') setIsEditingTitle(false)
                e.stopPropagation()
              }}
              onClick={e => e.stopPropagation()}
              className="text-xs bg-transparent border-b border-primary outline-hidden min-w-0 flex-1 text-foreground"
            />
          ) : (
            <span
              className="text-xs truncate min-w-0"
              onDoubleClick={(e) => { e.stopPropagation(); startEditing() }}
              title={activeThread?.title || 'New chat'}
            >
              {activeThread?.title || 'New chat'}
            </span>
          )}
          <ChevronDownIcon size={11} className="flex-shrink-0 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {threads.map((t) => (
          <DropdownMenuItem
            key={t.id}
            onClick={() => onSwitch(t)}
            className={cn(
              'flex items-center justify-between',
              activeThread?.id === t.id && 'bg-accent'
            )}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <MessageIcon size={12} className="text-muted-foreground flex-shrink-0" />
              <span className="truncate">{t.title || 'Chat'}</span>
              <span className="text-muted-foreground text-[10px] flex-shrink-0">
                {activeThread?.id === t.id ? messages.length : t.message_count}
              </span>
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(t.id) }}
              className="p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive text-muted-foreground transition-all flex-shrink-0 [div:hover>&]:opacity-100"
            >
              <TrashIcon size={11} />
            </button>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onNew}>
          <PlusIcon size={13} className="mr-2" />
          New thread
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
