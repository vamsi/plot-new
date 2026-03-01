import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { Logo, ExternalIcon } from '@/components/icons'
import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { ARTIFACT_ICONS } from '@/constants'
import type { ArtifactIconType } from '@/constants'
import type { Artifact } from '@/types'
import { MessageActions } from './message-actions'
import { TaskChangeChip } from './task-change-chip'
import { ActionChips } from './action-chips'
import { ClarificationCard } from './clarification-card'
import { ProposalCard } from './proposal-card'
import type { ProposalChange } from './proposal-card'
import { SkillResultCard } from './skill-result-card'
import { formatTime, capitalize } from './types'
import type { SidecarMessage } from './types'

interface MessageBubbleProps {
  message: SidecarMessage
  isTaskContext: boolean
  taskId?: string | null
  artifacts?: Artifact[]
  onHighlightTask?: (taskId: string | null) => void
  onTaskClick?: (taskId: string) => void
  onArtifactClick?: (id: string) => void
  onTaskUpdated?: () => void
  onArtifactCreated?: () => void
  onSendMessage?: (text: string) => void
  onAcceptProposal?: (proposalId: string) => void
  onAcceptProposalSelected?: (proposalId: string, indices: number[]) => void
  onRejectProposal?: (proposalId: string) => void
  proposalLoading?: boolean
}

function buildChangeList(proposal: NonNullable<SidecarMessage['proposal']>): ProposalChange[] {
  const changes: ProposalChange[] = []
  let idx = 0
  for (const title of proposal.removedTitles) {
    changes.push({ type: 'remove', title, index: idx++ })
  }
  for (const mod of proposal.modifiedTasks) {
    changes.push({ type: 'modify', title: mod.title, index: idx++ })
  }
  for (const nt of proposal.newTasks) {
    changes.push({ type: 'add', title: nt.title, index: idx++ })
  }
  return changes
}

export function MessageBubble({
  message,
  isTaskContext,
  taskId,
  artifacts,
  onHighlightTask,
  onTaskClick,
  onArtifactClick,
  onTaskUpdated,
  onArtifactCreated,
  onSendMessage,
  onAcceptProposal,
  onAcceptProposalSelected,
  onRejectProposal,
  proposalLoading,
}: MessageBubbleProps) {
  const isUser = message.role === 'user'
  const [expanded, setExpanded] = useState(false)
  const hasChanges = message.taskChanges && (
    message.taskChanges.added.length > 0 ||
    message.taskChanges.modified.length > 0 ||
    message.taskChanges.removed.length > 0
  )

  return (
    <>
      <div className={cn('flex gap-2.5 group', isUser ? 'flex-row-reverse' : 'flex-row')}>
        {!isUser && (
          <div className="w-6 h-6 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
            <Logo size={14} className="text-primary" />
          </div>
        )}
        <div className={cn('min-w-0 max-w-[85%]', isUser && 'text-right')}>
          <div
            className={cn(
              'inline-block rounded-xl px-3.5 py-2.5 text-sm leading-relaxed max-w-full wrap-break-word',
              isUser
                ? 'bg-primary/10 text-foreground border border-primary/15 rounded-br-sm'
                : 'bg-card border border-border rounded-bl-sm'
            )}
          >
            {!isUser ? (
              <>
                <MarkdownMessage content={message.content} />
                {message.isStreaming && (
                  <span className="inline-block w-[2px] h-[1em] bg-foreground/70 animate-pulse ml-0.5 align-text-bottom" />
                )}
              </>
            ) : (
              <p className="whitespace-pre-wrap">{message.content}</p>
            )}
          </div>

          {/* Task change chips (legacy) */}
          {hasChanges && message.taskChanges && (
            <div className="mt-2 space-y-0.5 min-w-0">
              {message.taskChanges.added.map(task => (
                <TaskChangeChip key={task.id} task={task} type="added" onHover={onHighlightTask || (() => {})} onClick={onTaskClick || (() => {})} />
              ))}
              {message.taskChanges.modified.map(task => (
                <TaskChangeChip key={task.id} task={task} type="modified" onHover={onHighlightTask || (() => {})} onClick={onTaskClick || (() => {})} />
              ))}
              {message.taskChanges.removed.map(task => (
                <TaskChangeChip key={task.id} task={task} type="removed" onHover={onHighlightTask || (() => {})} onClick={onTaskClick || (() => {})} />
              ))}
            </div>
          )}

          {/* Clarification card */}
          {message.clarification && onSendMessage && (
            <ClarificationCard
              question={message.clarification.question}
              options={message.clarification.options}
              onSelect={onSendMessage}
            />
          )}

          {/* Proposal card */}
          {message.proposal && onAcceptProposal && onAcceptProposalSelected && onRejectProposal && (
            <ProposalCard
              proposalId={message.proposal.proposalId}
              summary={message.proposal.summary}
              changes={buildChangeList(message.proposal)}
              applied={message.proposal.applied}
              rejected={message.proposal.rejected}
              onAcceptAll={onAcceptProposal}
              onAcceptSelected={onAcceptProposalSelected}
              onReject={onRejectProposal}
              loading={proposalLoading}
            />
          )}

          {/* Skill result card (from auto-delegated skills) */}
          {message.skillResult && (
            <SkillResultCard skillResult={message.skillResult} />
          )}

          {/* Action chips (from task-level chat actions) */}
          {message.actions && message.actions.length > 0 && (
            <ActionChips actions={message.actions} />
          )}

          {/* Artifact chips */}
          {message.artifact_ids && message.artifact_ids.length > 0 && artifacts && (
            <div className={cn('flex gap-1.5 mt-2 flex-wrap', isUser && 'justify-end')}>
              {message.artifact_ids.map((aid) => {
                const artifact = artifacts.find((x) => x.id === aid)
                if (!artifact) return null
                const iconKey = capitalize(artifact.artifact_type) as ArtifactIconType
                const Icon = ARTIFACT_ICONS[iconKey] || ARTIFACT_ICONS.Document
                return (
                  <button
                    key={aid}
                    onClick={() => onArtifactClick?.(aid)}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-card border border-border hover:border-border-hover text-xs transition-colors"
                  >
                    <Icon size={11} style={{ color: artifact.type_color || '#6B7280' }} />
                    <span className="font-medium">{artifact.title}</span>
                    <ExternalIcon size={9} className="text-muted-foreground" />
                  </button>
                )
              })}
            </div>
          )}

          {/* Timestamp + token count + actions */}
          <div className={cn('flex items-center gap-1.5 mt-1', isUser && 'justify-end')}>
            {message.created_at && (
              <span className="text-[10px] text-muted-foreground/60">{formatTime(message.created_at)}</span>
            )}
            {!isUser && message.tokens_used && (message.tokens_used.total || message.tokens_used.input + message.tokens_used.output) > 0 && (
              <span className="text-[10px] text-muted-foreground/40" title={`In: ${message.tokens_used.input} / Out: ${message.tokens_used.output}`}>
                {message.tokens_used.total || (message.tokens_used.input + message.tokens_used.output)} tokens
              </span>
            )}
            {!isUser && isTaskContext && taskId && (
              <MessageActions
                content={message.content}
                taskId={taskId}
                onExpand={() => setExpanded(true)}
                onTaskUpdated={onTaskUpdated}
                onArtifactCreated={onArtifactCreated}
              />
            )}
          </div>
        </div>
      </div>

      {/* Expanded message modal */}
      {expanded && (
        <Dialog open={expanded} onOpenChange={setExpanded}>
          <DialogContent className="sm:max-w-4xl h-[85vh] flex flex-col gap-0 p-0">
            <div className="px-5 pt-5 pb-3 pr-10">
              <DialogTitle className="text-base font-semibold">Message</DialogTitle>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4 border-t border-border">
              <div className="text-sm leading-relaxed prose prose-sm dark:prose-invert max-w-none">
                <MarkdownMessage content={message.content} />
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
