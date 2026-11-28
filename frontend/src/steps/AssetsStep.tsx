/**
 * Assets screen (Operator Dashboard spec §4.2): one place for every asset
 * behind the assessed services — what it supports, its criticality state and
 * the evidence behind it. This is a drill-down view fed by the deterministic
 * assessment; the probabilistic health score, degradation mechanisms and
 * spare-parts coverage described in the spec are not in this backend yet and
 * are never simulated here.
 */

import { useCallback, useEffect, useState } from 'react'
import { ApiError, getAssessment, listAssessments, runAssessment } from '../api'
import type { AssetAssessment, AssessmentReport } from '../types'
import { StatusBadge, statusFromRisk } from '../status'
import { ErrorNote } from './ErrorNote'

function AssetRows({ assets }: { assets: AssetAssessment[] }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Asset</th>
          <th>System · class</th>
          <th>State</th>
          <th>Criticality</th>
          <th>Supports (services)</th>
          <th>Tolerates (services)</th>
          <th>Evidence</th>
        </tr>
      </thead>
      <tbody>
        {assets.map((asset) => (
          <tr key={asset.node_key}>
            <td>
              <code>{asset.node_key}</code>
              {asset.name !== asset.node_key && <span className="muted"> {asset.name}</span>}
            </td>
            <td>{asset.asset_type ?? '—'}</td>
            <td>
              <StatusBadge state={statusFromRisk(asset.criticality.risk_level)} />
            </td>
            <td>
              <span className={`risk-${asset.criticality.risk_level}`}>
                {asset.criticality.score}
              </span>{' '}
              <span className="muted">{asset.criticality.drivers.join('; ')}</span>
            </td>
            <td>{asset.exposed_services.join(', ') || '—'}</td>
            <td>{asset.tolerated_services.join(', ') || '—'}</td>
            <td>
              {asset.evidence.length === 0 ? (
                <span className="empty">none</span>
              ) : (
                <span className="muted">{asset.evidence.length} citation(s)</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function AssetsStep({ facilityId }: { facilityId: string }) {
  const [report, setReport] = useState<AssessmentReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  async function run() {
    setRunning(true)
    setError(null)
    try {
      setReport(await runAssessment(facilityId, 'scanner_ui'))
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : String(cause))
    } finally {
      setRunning(false)
    }
  }

  return (
    <section>
      <h2>Assets</h2>
      <p className="note">
        Every asset behind the assessed services, with the services it supports
        and its deterministic criticality state. Per the product spec this is a
        drill-down — the service ranking stays on Overview. Health scores
        (S(90 d)), degradation mechanisms and critical-spare coverage require
        the M2 / MRO modules, which are not wired to this backend yet.
      </p>
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={running}
          onClick={() => void run()}
        >
          {running ? 'Assessing…' : 'Run new assessment'}
        </button>
        <button type="button" onClick={() => void loadLatest()}>
          Reload
        </button>
      </div>
      <ErrorNote message={error} onRetry={loadLatest} />
      {loading && <p className="loading">Loading latest assessment…</p>}
      {!loading && report === null && (
        <p className="empty">
          No assessments yet — run one above, or start from Data quality and the
          dependency graph.
        </p>
      )}
      {report !== null && (
        <>
          <p className="note">
            From assessment of graph version <strong>v{report.graph_version}</strong>{' '}
            — {report.assets.length} assets on the critical paths.
          </p>
          <AssetRows assets={report.assets} />
        </>
      )}
    </section>
  )
}
