// =============================================================================
// ARTIFACT TYPE CONFIG — Icon + color mapping for artifact types
// =============================================================================

export const ARTIFACT_TYPE_CONFIG: Record<string, { icon: string; bg: string }> = {
  spreadsheet: { icon: '📊', bg: 'bg-emerald-500/10' },
  document: { icon: '📄', bg: 'bg-blue-500/10' },
  checklist: { icon: '✅', bg: 'bg-amber-500/10' },
  email: { icon: '✉️', bg: 'bg-purple-500/10' },
  visual: { icon: '🎨', bg: 'bg-pink-500/10' },
  code: { icon: '💻', bg: 'bg-indigo-500/10' },
  custom: { icon: '📎', bg: 'bg-gray-500/10' },
}

export function getArtifactTypeConfig(artifact: { artifact_type_key?: string; artifact_type: string }) {
  const typeKey = artifact.artifact_type_key ?? artifact.artifact_type
  return ARTIFACT_TYPE_CONFIG[typeKey] || ARTIFACT_TYPE_CONFIG.custom
}
