/**
 * Evidence screen (Operator Dashboard spec §4.6): a searchable list of every
 * evidence citation in the latest stored assessment, grouped by source type,
 * with the outputs that cite each record. Record-level time, hash and
 * content-version fields are not exposed by this backend yet and are labeled
 * as such; conflicting-record grouping needs the inference pipeline and is
 * likewise not simulated.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ApiError, getAssessment, listAssessments } from '../api'
import type { AssessmentReport, EvidenceCitation, SourceKind } from '../types'
import { useLang, type MessageKey } from '../i18n'
import { ErrorNote } from './ErrorNote'

interface EvidenceRow {
  record_id: number
  kind: SourceKind
  claim: string
  citedBy: string[]
}

const KIND_LABEL_KEYS: Record<SourceKind, MessageKey> = {
  inventory_import: 'kind.inventory_import',
  technician_entry: 'kind.technician_entry',
  oem_doc: 'kind.oem_doc',
  alarm: 'kind.alarm',
  work_order: 'kind.work_order',
  sensor: 'kind.sensor',
}

/** Observation-class sources (recorded events/measurements) vs imported
 *  design records — the observed/inferred distinction the spec asks for,
 *  expressed through the source kinds the model actually stores. */
const OBSERVATION_KINDS: ReadonlySet<SourceKind> = new Set(['alarm', 'sensor'])

function collectRows(report: AssessmentReport): EvidenceRow[] {
  const byRecord = new Map<number, EvidenceRow>()
  const add = (citation: EvidenceCitation, citedBy: string) => {
    const existing = byRecord.get(citation.record_id)
    if (existing === undefined) {
      byRecord.set(citation.record_id, { ...citation, citedBy: [citedBy] })
    } else if (!existing.citedBy.includes(citedBy)) {
      existing.citedBy.push(citedBy)
    }
  }
  report.findings.forEach((finding) =>
    finding.evidence.forEach((citation) =>
      add(citation, `Finding: ${finding.title}`),
    ),
  )
  report.services.forEach((service) =>
    service.evidence.forEach((citation) =>
      add(citation, `Service: ${service.name} (${service.service_id})`),
    ),
  )
  report.assets.forEach((asset) =>
    asset.evidence.forEach((citation) =>
      add(citation, `Asset: ${asset.name || asset.node_key}`),
    ),
  )
  return [...byRecord.values()].sort((a, b) => a.record_id - b.record_id)
}

export function EvidenceStep({ facilityId }: { facilityId: string }) {
  const { t } = useLang()
  const [report, setReport] = useState<AssessmentReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState('')

  const loadLatest = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const history = await listAssessments(facilityId)
      if (history.length === 0) {
        setReport(null)
      } else {
        const newest = history.reduce((a, b) => (a.id >= b.id ? a : b))
        setReport(await getAssessment(facilityId, newest.id))
      }
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : String(cause))
    } finally {
      setLoading(false)
    }
  }, [facilityId])

  useEffect(() => {
    void loadLatest()
  }, [loadLatest])

  const rows = useMemo(
    () => (report === null ? [] : collectRows(report)),
    [report],
  )
  const needle = filter.trim().toLowerCase()
  const visible = needle
    ? rows.filter(
        (row) =>
          row.claim.toLowerCase().includes(needle) ||
          t(KIND_LABEL_KEYS[row.kind]).toLowerCase().includes(needle) ||
          String(row.record_id).includes(needle) ||
          row.citedBy.some((target) => target.toLowerCase().includes(needle)),
      )
    : rows

  const grouped = useMemo(() => {
    const groups = new Map<SourceKind, EvidenceRow[]>()
    visible.forEach((row) => {
      const list = groups.get(row.kind) ?? []
      list.push(row)
      groups.set(row.kind, list)
    })
    return [...groups.entries()]
  }, [visible])

  return (
    <section>
      <h2>{t('evidence.title')}</h2>
      <p className="note">{t('evidence.note')}</p>
      <div className="actions">
        <input
          value={filter}
          placeholder={t('evidence.filterPlaceholder')}
          onChange={(event) => setFilter(event.target.value)}
        />
        <button type="button" onClick={() => void loadLatest()}>
          {t('action.reload')}
        </button>
      </div>
      <ErrorNote message={error} onRetry={loadLatest} />
      {loading && <p className="loading">{t('state.loading')}</p>}
      {!loading && report === null && (
        <p className="empty">{t('state.noAssessments')}</p>
      )}
      {report !== null && (
        <>
          <p className="note">
            {t('evidence.fromVersion', {
              n: report.graph_version,
              count: rows.length,
              matching: needle !== '' ? t('evidence.matching', { n: visible.length }) : '',
            })}
          </p>
          {grouped.length === 0 ? (
            <p className="empty">
              {needle !== '' ? t('evidence.noMatch') : t('evidence.noRecords')}
            </p>
          ) : (
            grouped.map(([kind, group]) => (
              <div key={kind}>
                <h3>
                  {t(KIND_LABEL_KEYS[kind])}{' '}
                  <span className="muted">
                    ({group.length}){' '}
                    {OBSERVATION_KINDS.has(kind) ? t('evidence.observation') : t('evidence.record')}
                  </span>
                </h3>
                <table>
                  <thead>
                    <tr>
                      <th>{t('evidence.thRecord')}</th>
                      <th>{t('evidence.thClaim')}</th>
                      <th>{t('evidence.thCitedBy')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.map((row) => (
                      <tr key={row.record_id}>
                        <td>
                          <code>#{row.record_id}</code>{' '}
                          {OBSERVATION_KINDS.has(row.kind) && (
                            <span title={t('evidence.observationTitle')}>▲</span>
                          )}
                        </td>
                        <td>{row.claim}</td>
                        <td>{row.citedBy.join('; ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))
          )}
        </>
      )}
    </section>
  )
}
