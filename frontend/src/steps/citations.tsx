/**
 * Shared citation renderer: every deterministic output in this console names
 * the provenance records behind it (record id, source kind, claim). Kept in
 * one place so Overview, Services and Evidence render citations identically.
 */

import type { EvidenceCitation } from '../types'
import { useLang } from '../i18n'

export function CitationList({ citations }: { citations: EvidenceCitation[] }) {
  const { t } = useLang()
  if (citations.length === 0) {
    return <span className="empty">{t('state.noCitations')}</span>
  }
  return (
    <ul className="citations">
      {citations.map((citation) => (
        <li key={citation.record_id}>
          <code>{citation.kind}</code> — {citation.claim} ({t('citation.record', { id: citation.record_id })})
        </li>
      ))}
    </ul>
  )
}
