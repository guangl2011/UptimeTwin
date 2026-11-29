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
import { useLang } from '../i18n'
import { ErrorNote } from './ErrorNote'

function AssetRows({ assets }: { assets: AssetAssessment[] }) {
  const { t } = useLang()
  return (
    <table>
      <thead>
        <tr>
          <th>{t('th.asset')}</th>
          <th>{t('assets.thSystemClass')}</th>
          <th>{t('th.state')}</th>
          <th>{t('th.criticality')}</th>
          <th>{t('assets.thSupports')}</th>
          <th>{t('assets.thTolerates')}</th>
          <th>{t('assets.thEvidence')}</th>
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
                <span className="empty">{t('state.none')}</span>
              ) : (
                <span className="muted">{t('assets.citations', { n: asset.evidence.length })}</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function AssetsStep({ facilityId }: { facilityId: string }) {
  const { t } = useLang()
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
      <h2>{t('assets.title')}</h2>
      <p className="note">{t('assets.note')}</p>
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={running}
          onClick={() => void run()}
        >
          {running ? t('action.assessing') : t('action.run')}
        </button>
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
            {t('state.fromVersion', { n: report.graph_version, count: report.assets.length })}
          </p>
          <AssetRows assets={report.assets} />
        </>
      )}
    </section>
  )
}
