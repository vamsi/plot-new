// =============================================================================
// BLOCK REGISTRY (Frontend)
// Central registry for artifact type renderers and view components.
// Mirrors the backend BlockRegistry pattern.
// =============================================================================

import type { ComponentType } from 'react'

// =============================================================================
// TYPES
// =============================================================================

export interface ArtifactTypeRegistration {
  typeKey: string
  label: string
  color: string
  icon: string
  renderer?: ComponentType<{ content: Record<string, unknown> }>
  previewRenderer?: ComponentType<{ content: Record<string, unknown> }>
  /** Render config from JSON-declarative blocks (for generic renderer) */
  renderConfig?: RenderFieldConfig[]
}

export interface RenderFieldConfig {
  field: string
  as: string
  label?: string
  title?: string
  body?: string
}

export interface ViewRegistration {
  layoutKey: string
  label: string
  icon: string
  component: ComponentType<Record<string, unknown>>
}

export interface ExporterInfo {
  artifactType: string
  formatKey: string
  label: string
  mimeType: string
  extension: string
}

// =============================================================================
// REGISTRY
// =============================================================================

class BlockRegistry {
  private artifactTypes = new Map<string, ArtifactTypeRegistration>()
  private views = new Map<string, ViewRegistration>()

  // ── Artifact Types ──────────────────────────────────────────────────

  registerArtifactType(reg: ArtifactTypeRegistration): void {
    const existing = this.artifactTypes.get(reg.typeKey)
    this.artifactTypes.set(reg.typeKey, {
      ...existing,
      ...reg,
    })
  }

  getArtifactRenderer(type: string): ComponentType<{ content: Record<string, unknown> }> | undefined {
    return this.artifactTypes.get(type)?.renderer
  }

  getPreviewRenderer(type: string): ComponentType<{ content: Record<string, unknown> }> | undefined {
    return this.artifactTypes.get(type)?.previewRenderer
  }

  getArtifactConfig(type: string): { label: string; color: string; icon: string } | undefined {
    const reg = this.artifactTypes.get(type)
    if (!reg) return undefined
    return { label: reg.label, color: reg.color, icon: reg.icon }
  }

  getAllArtifactTypes(): ArtifactTypeRegistration[] {
    return Array.from(this.artifactTypes.values())
  }

  getArtifactType(type: string): ArtifactTypeRegistration | undefined {
    return this.artifactTypes.get(type)
  }

  // ── Views ───────────────────────────────────────────────────────────

  registerView(reg: ViewRegistration): void {
    this.views.set(reg.layoutKey, reg)
  }

  getViewComponent(layout: string): ComponentType<Record<string, unknown>> | undefined {
    return this.views.get(layout)?.component
  }

  getAllViews(): ViewRegistration[] {
    return Array.from(this.views.values())
  }
}

// Singleton
export const blockRegistry = new BlockRegistry()
