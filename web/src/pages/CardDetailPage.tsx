// =============================================================================
// CARD DETAIL REDIRECT
// Redirects old card detail URLs to the plan page with ?card= query param
// =============================================================================

import { Navigate, useParams } from 'react-router-dom'
import { useWorkspace } from '@/providers/workspace-provider'

export function CardDetailRedirect() {
  const { planId, cardId } = useParams<{ planId: string; cardId: string }>()
  const { workspaceSlug } = useWorkspace()

  return (
    <Navigate
      to={`/${workspaceSlug}/plans/${planId}?card=${cardId}`}
      replace
    />
  )
}
