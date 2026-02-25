// Built-in block renderer: Visual
// Renders visual/diagram artifacts with layout-aware presentation.

import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { extractText } from '@/lib/artifact-text'

interface VisualElement {
  label?: string
  text?: string
  name?: string
  type?: string
  position?: string
  color?: string
  connections?: string[]
  style?: string
  [key: string]: unknown
}

export function VisualRenderer({ content }: { content: Record<string, unknown> }) {
  const description = content.description as string | undefined
  const layout = (content.layout as string | undefined)?.toLowerCase()
  const elements = content.elements as VisualElement[] | undefined

  if (!description && !elements?.length) {
    const text = extractText(content, { jsonFence: true })
    return text ? <MarkdownMessage content={text} /> : null
  }

  const nodes = elements?.filter(el => !isConnector(el)) ?? []

  return (
    <div className="space-y-3">
      {/* Description */}
      {description && (
        <div className="text-sm leading-relaxed">
          <MarkdownMessage content={description} />
        </div>
      )}

      {/* Layout-aware rendering */}
      {nodes.length > 0 && (
        layout === 'hierarchy'
          ? <HierarchyView elements={nodes} />
          : layout === 'flowchart'
            ? <FlowchartView elements={nodes} />
            : layout === 'timeline'
              ? <TimelineView elements={nodes} />
              : layout === 'grid'
                ? <GridView elements={nodes} />
                : <DefaultView elements={nodes} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// HIERARCHY — indented tree with connecting lines
// ---------------------------------------------------------------------------

function HierarchyView({ elements }: { elements: VisualElement[] }) {
  const tree = buildTree(elements)
  return (
    <div className="rounded-lg border border-border overflow-hidden">
      <div className="divide-y divide-border/50">
        {tree.map((node, i) => (
          <TreeNode key={i} node={node} isLast={i === tree.length - 1} depth={0} />
        ))}
      </div>
    </div>
  )
}

interface TreeItem {
  el: VisualElement
  children: TreeItem[]
}

function TreeNode({ node, depth, isLast }: { node: TreeItem; depth: number; isLast: boolean }) {
  const label = getLabel(node.el)
  const elType = node.el.type ? String(node.el.type) : ''

  return (
    <>
      <div
        className={`flex items-center gap-2.5 px-3 py-2 ${depth === 0 ? 'bg-muted/30' : 'hover:bg-muted/10'}`}
        style={{ paddingLeft: `${12 + depth * 24}px` }}
      >
        {depth > 0 && (
          <span className="text-muted-foreground/40 text-xs flex-shrink-0">
            {isLast ? '└' : '├'}
          </span>
        )}
        <span className={`text-sm ${depth === 0 ? 'font-semibold text-foreground' : 'text-foreground'}`}>
          {label}
        </span>
        {elType && elType !== 'box' && (
          <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
            {elType}
          </span>
        )}
      </div>
      {node.children.map((child, i) => (
        <TreeNode key={i} node={child} depth={depth + 1} isLast={i === node.children.length - 1} />
      ))}
    </>
  )
}

function buildTree(elements: VisualElement[]): TreeItem[] {
  // Try to infer depth from position strings like "root", "level-1-left", "level-2-core-left"
  const items: { el: VisualElement; depth: number }[] = elements.map(el => ({
    el,
    depth: inferDepth(el.position),
  }))

  // Build tree by nesting based on depth
  const roots: TreeItem[] = []
  const stack: TreeItem[] = []

  for (const { el, depth } of items) {
    const node: TreeItem = { el, children: [] }

    // Pop stack until we find a parent at a lower depth
    while (stack.length > 0 && inferDepth(stack[stack.length - 1].el.position) >= depth) {
      stack.pop()
    }

    if (stack.length === 0) {
      roots.push(node)
    } else {
      stack[stack.length - 1].children.push(node)
    }
    stack.push(node)
  }

  return roots
}

function inferDepth(position?: string): number {
  if (!position) return 0
  const p = position.toLowerCase()
  if (p === 'root' || p === 'top') return 0
  const match = p.match(/level[- _]?(\d+)/)
  if (match) return parseInt(match[1], 10)
  // Count dashes/dots as depth indicator
  const depthByPrefix = (p.match(/^[-·•]+/) || [''])[0].length
  if (depthByPrefix > 0) return depthByPrefix
  return 0
}

// ---------------------------------------------------------------------------
// FLOWCHART — vertical flow with arrows between steps
// ---------------------------------------------------------------------------

function FlowchartView({ elements }: { elements: VisualElement[] }) {
  return (
    <div className="rounded-lg border border-border overflow-hidden">
      {elements.map((el, i) => {
        const label = getLabel(el)
        const elType = el.type ? String(el.type) : ''
        const connections = el.connections as string[] | undefined
        const isLast = i === elements.length - 1

        return (
          <div key={i}>
            <div className="flex items-center gap-3 px-4 py-3">
              <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-semibold">
                {i + 1}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-sm font-medium text-foreground">{label}</span>
                {elType && elType !== 'box' && (
                  <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded ml-2">
                    {elType}
                  </span>
                )}
                {connections && connections.length > 0 && (
                  <span className="text-[10px] text-muted-foreground ml-2">→ {connections.join(', ')}</span>
                )}
              </div>
            </div>
            {!isLast && (
              <div className="flex justify-start pl-[26px]">
                <div className="w-px h-4 bg-border" />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// TIMELINE — vertical timeline with dots and lines
// ---------------------------------------------------------------------------

function TimelineView({ elements }: { elements: VisualElement[] }) {
  return (
    <div className="relative pl-6">
      {/* Vertical line */}
      <div className="absolute left-[9px] top-2 bottom-2 w-px bg-border" />

      <div className="space-y-0">
        {elements.map((el, i) => {
          const label = getLabel(el)
          const elType = el.type ? String(el.type) : ''

          return (
            <div key={i} className="relative flex items-start gap-3 py-2.5">
              {/* Dot */}
              <div className="absolute left-[-15px] top-3.5 w-2.5 h-2.5 rounded-full bg-primary border-2 border-background flex-shrink-0 z-10" />
              <div className="flex-1 min-w-0">
                <span className="text-sm font-medium text-foreground">{label}</span>
                {elType && elType !== 'box' && (
                  <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded ml-2">
                    {elType}
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// GRID — 2-column card grid
// ---------------------------------------------------------------------------

function GridView({ elements }: { elements: VisualElement[] }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {elements.map((el, i) => {
        const label = getLabel(el)
        const elType = el.type ? String(el.type) : ''
        const elColor = el.color as string | undefined

        return (
          <div
            key={i}
            className="rounded-lg border border-border bg-muted/10 px-3 py-2.5"
            style={elColor ? { borderLeftColor: elColor, borderLeftWidth: 3 } : undefined}
          >
            <span className="text-sm font-medium text-foreground">{label}</span>
            {elType && elType !== 'box' && (
              <span className="text-[10px] text-muted-foreground block mt-0.5">{elType}</span>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// DEFAULT — clean card list for diagram/wireframe/unknown
// ---------------------------------------------------------------------------

function DefaultView({ elements }: { elements: VisualElement[] }) {
  return (
    <div className="rounded-lg border border-border overflow-hidden divide-y divide-border/50">
      {elements.map((el, i) => {
        const label = getLabel(el)
        const elType = el.type ? String(el.type) : ''
        const connections = el.connections as string[] | undefined

        return (
          <div key={i} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/10">
            <span className="text-sm text-foreground">{label}</span>
            {elType && elType !== 'box' && (
              <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                {elType}
              </span>
            )}
            {connections && connections.length > 0 && (
              <span className="text-[10px] text-muted-foreground ml-auto">→ {connections.join(', ')}</span>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getLabel(el: VisualElement): string {
  return String(el.label || el.text || el.name || '')
}

function isConnector(el: VisualElement): boolean {
  const t = (el.type || '').toLowerCase()
  return t === 'arrow' || t === 'connector' || t === 'edge' || t === 'link'
}
