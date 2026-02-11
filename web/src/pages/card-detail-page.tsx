// =============================================================================
// CARD DETAIL REDIRECT
// Redirects old card detail URLs to the plan page with ?card= query param
// =============================================================================

import { Navigate, useParams } from 'react-router-dom'

export function CardDetailRedirect() {
  const { planId, cardId } = useParams<{ planId: string; cardId: string }>()

  return (
    <Navigate
      to={`/plans/${planId}?card=${cardId}`}
      replace
    />
  )
}
