/**
 * Shared citation renderer: every deterministic output in this console names
 * the provenance records behind it (record id, source kind, claim). Kept in
 * one place so Overview, Services and Evidence render citations identically.
 */

import type { EvidenceCitation } from '../types'

export function CitationList({ citations }: { citations: EvidenceCitation[] }) {
  if (citations.length === 0) {
    return <span className="empty">no citations</span>
  }
  return (
    <ul className="citations">
      {citations.map((citation) => (
        <li key={citation.record_id}>
          <code>{citation.kind}</code> — {citation.claim} (provenance #
          {citation.record_id})
        </li>
      ))}
    </ul>
  )
}
