import { api } from '@/lib/api'
import type { RenderFieldConfig } from '@/lib/block-registry'
import { blockRegistry } from '@/lib/block-registry'

let hydrationPromise: Promise<void> | null = null

function toRenderConfig(value: unknown[] | null): RenderFieldConfig[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value
    .filter((item): item is RenderFieldConfig => typeof item === 'object' && item !== null && 'field' in item && 'as' in item)
}

export async function hydrateRemoteBlocks(): Promise<void> {
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      try {
        const types = await api.getArtifactTypes()
        for (const type of types) {
          blockRegistry.registerArtifactType({
            typeKey: type.type_key,
            label: type.label,
            color: type.color,
            icon: type.icon,
            renderConfig: toRenderConfig(type.render_config),
          })
        }
      } catch {
        // Non-fatal: the app still works with locally registered built-ins.
      }
    })()
  }
  return hydrationPromise
}
