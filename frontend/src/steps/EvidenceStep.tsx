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
import { ErrorNote } from './ErrorNote'

interface EvidenceRow {
  record_id: number
  kind: SourceKind
  claim: string
  citedBy: string[]
}

const KIND_LABELS: Record<SourceKind, string> = {
  inventory_import: 'Inventory import',
  technician_entry: 'Technician entry',
  oem_doc: 'OEM document',
  alarm: 'Alarm',
  work_order: 'Work order',
  sensor: 'Sensor',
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
          KIND_LABELS[row.kind].toLowerCase().includes(needle) ||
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
      <h2>Evidence</h2>
      <p className="note">
        Every evidence record cited by the latest assessment (findings,
        services, assets), grouped by source type. Per-source citation counts
        on the other screens point at these records.
      </p>
      <div className="actions">
        <input
          value={filter}
          placeholder="filter by claim, source type, record # or citing output…"
          onChange={(event) => setFilter(event.target.value)}
        />
        <button type="button" onClick={() => void loadLatest()}>
          Reload
        </button>
      </div>
      <ErrorNote message={error} onRetry={loadLatest} />
      {loading && <p className="loading">Loading latest assessment…</p>}
      {!loading && report === null && (
        <p className="empty">No assessments yet — evidence appears after the first assessment run.</p>
      )}
      {report !== null && (
        <>
          <p className="note">
            From assessment of graph version <strong>v{report.graph_version}</strong> —{' '}
            {rows.length} distinct record(s){needle !== '' && `, ${visible.length} matching`}.
            Records marked ▲ observation are recorded events or measurements
            (alarms, sensors); the rest are imported design or entry records.
            Per-record timestamp, content hash and content version, and
            conflicting-record grouping are not exposed by this backend yet.
          </p>
          {grouped.length === 0 ? (
            <p className="empty">{needle !== '' ? 'No records match this filter.' : 'No evidence records in this assessment.'}</p>
          ) : (
            grouped.map(([kind, group]) => (
              <div key={kind}>
                <h3>
                  {KIND_LABELS[kind]}{' '}
                  <span className="muted">
                    ({group.length}) {OBSERVATION_KINDS.has(kind) ? '▲ observation' : '· record'}
                  </span>
                </h3>
                <table>
                  <thead>
                    <tr>
                      <th>Record</th>
                      <th>Claim</th>
                      <th>Cited by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.map((row) => (
                      <tr key={row.record_id}>
                        <td>
                          <code>#{row.record_id}</code>{' '}
                          {OBSERVATION_KINDS.has(row.kind) && <span title="observed record">▲</span>}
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
