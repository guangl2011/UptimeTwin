/**
 * Work orders · InsmartFix screen (Operator Dashboard spec §4.8). The
 * work-order pipeline (drafts, confirmations, InsmartFix status sync,
 * structured close-out) is not wired to this frontend yet — the backend
 * lifecycle exists, but this screen still shows no orders. It does show the
 * real redundancy constraints that future work orders will carry as start
 * conditions.
 */

import { useCallback, useEffect, useState } from 'react'
import { ApiError, getAssessment, listAssessments } from '../api'
import type { AssessmentReport } from '../types'
import { useLang } from '../i18n'
import { ErrorNote } from './ErrorNote'

export function WorkOrdersStep({ facilityId }: { facilityId: string }) {
  const { t } = useLang()
  const [report, setReport] = useState<AssessmentReport | null>(null)
  const [loading, setLoading] = useState(true)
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

  const spofRows =
    report?.services.flatMap((service) =>
      service.single_points_of_failure.map((spof) => ({
        asset: spof.asset_id,
        reason: spof.reason,
        service: service.service_id,
      })),
    ) ?? []

  return (
    <section>
      <h2>{t('workorders.title')}</h2>
      <p className="note">{t('workorders.note')}</p>
      <div className="actions">
        <button type="button" onClick={() => void loadLatest()}>
          {t('action.reload')}
        </button>
      </div>
      <ErrorNote message={error} onRetry={loadLatest} />
      {loading && <p className="loading">{t('state.loading')}</p>}
      {!loading && report !== null && (
        <>
          <h3>{t('workorders.constraintsTitle')}</h3>
          <p className="note">
            {t('workorders.constraintsNote', { n: report.graph_version })}
          </p>
          <h4>{t('workorders.spofTitle')}</h4>
          <table>
            <thead>
              <tr>
                <th>{t('th.asset')}</th>
                <th>{t('workorders.thWhySpof')}</th>
                <th>{t('workorders.thRisksTo')}</th>
              </tr>
            </thead>
            <tbody>
              {spofRows.map((row) => (
                <tr key={`${row.service}-${row.asset}`}>
                  <td>
                    <code>{row.asset}</code>
                  </td>
                  <td>{row.reason}</td>
                  <td>
                    <code>{row.service}</code>
                  </td>
                </tr>
              ))}
              {spofRows.length === 0 && (
                <tr>
                  <td colSpan={3}>
                    <span className="empty">{t('workorders.noSpofs')}</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <h4>{t('workorders.noToleranceTitle')}</h4>
          <table>
            <thead>
              <tr>
                <th>{t('th.service')}</th>
                <th>{t('workorders.thFirstFault')}</th>
                <th>{t('workorders.thMargin')}</th>
              </tr>
            </thead>
            <tbody>
              {report.services
                .filter((service) => !service.exposure.first_fault_tolerated)
                .map((service) => (
                  <tr key={service.service_id}>
                    <td>
                      <code>{service.service_id}</code> {service.name}
                    </td>
                    <td>{t('workorders.interrupts')}</td>
                    <td>
                      {service.exposure.concurrent_faults_tolerated > 0
                        ? t('workorders.furtherFaults', {
                            n: service.exposure.concurrent_faults_tolerated,
                          })
                        : t('workorders.noneRemaining')}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          <p className="note">{t('workorders.unavailable')}</p>
        </>
      )}
    </section>
  )
}
