/**
 * Maintenance planner screen (Operator Dashboard spec §4.5). The planner
 * backend (plan cards, do(a) intervention simulation, feasibility checks,
 * work-order creation) is not wired to this frontend yet — this screen never
 * fabricates plan comparisons. What it shows is the real readiness data the
 * planner will consume: per-service time-to-loss inputs (thermal buffer vs
 * response) and the redundancy constraints any plan must respect.
 */

import { useCallback, useEffect, useState } from 'react'
import { ApiError, getAssessment, listAssessments } from '../api'
import type { AssessmentReport } from '../types'
import { StatusBadge, statusFromRisk } from '../status'
import { useLang } from '../i18n'
import { ErrorNote } from './ErrorNote'

function BufferCell({
  bufferHours,
  responseHours,
}: {
  bufferHours: number | null
  responseHours: number | null
}) {
  const { t } = useLang()
  if (bufferHours === null) return <span className="thermal-ok">{t('planner.noDeficit')}</span>
  if (responseHours === null) {
    return <span title={t('planner.abstainedTitle')}>■ {t('planner.abstained')}</span>
  }
  return bufferHours < responseHours ? (
    <span className="thermal-tight">{t('planner.bufferTight', { b: bufferHours.toFixed(2), r: responseHours })}</span>
  ) : (
    <span className="thermal-ok">{t('planner.bufferOk', { b: bufferHours.toFixed(2), r: responseHours })}</span>
  )
}

export function PlannerStep({ facilityId }: { facilityId: string }) {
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

  const tight = report?.services.filter(
    (service) =>
      service.thermal?.buffer_hours_after_worst_fault !== null &&
      service.thermal?.buffer_hours_after_worst_fault !== undefined,
  )
  const constrained = report?.services.filter(
    (service) =>
      !service.exposure.first_fault_tolerated ||
      service.single_points_of_failure.length > 0,
  )

  return (
    <section>
      <h2>{t('planner.title')}</h2>
      <p className="note">{t('planner.note')}</p>
      <ErrorNote message={error} onRetry={loadLatest} />
      {loading && <p className="loading">{t('state.loading')}</p>}
      {!loading && report === null && (
        <p className="empty">{t('state.noAssessments')}</p>
      )}
      {report !== null && (
        <>
          <h3>{t('planner.timeToLossTitle')}</h3>
          <p className="note">{t('planner.timeToLossNote')}</p>
          <table>
            <thead>
              <tr>
                <th>{t('th.service')}</th>
                <th>{t('th.state')}</th>
                <th>{t('planner.thBuffer')}</th>
                <th>{t('planner.thRideThrough')}</th>
              </tr>
            </thead>
            <tbody>
              {(tight ?? []).map((service) => (
                <tr key={service.service_id}>
                  <td>
                    <code>{service.service_id}</code> {service.name}
                  </td>
                  <td>
                    <StatusBadge state={statusFromRisk(service.criticality.risk_level)} />
                  </td>
                  <td>
                    <BufferCell
                      bufferHours={
                        service.thermal?.buffer_hours_after_worst_fault ?? null
                      }
                      responseHours={service.thermal?.response_hours ?? null}
                    />
                  </td>
                  <td>
                    {service.thermal?.ride_through_min === null ||
                    service.thermal?.ride_through_min === undefined
                      ? '—'
                      : t('planner.rideThrough', { n: service.thermal.ride_through_min })}
                  </td>
                </tr>
              ))}
              {(tight ?? []).length === 0 && (
                <tr>
                  <td colSpan={4}>
                    <span className="empty">{t('planner.noThermalSite')}</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <h3>{t('planner.constraintsTitle')}</h3>
          <p className="note">{t('planner.constraintsNote')}</p>
          <table>
            <thead>
              <tr>
                <th>{t('th.service')}</th>
                <th>{t('th.firstFault')}</th>
                <th>{t('planner.thConcurrent')}</th>
                <th>{t('th.spofs')}</th>
              </tr>
            </thead>
            <tbody>
              {(constrained ?? []).map((service) => (
                <tr key={service.service_id}>
                  <td>
                    <code>{service.service_id}</code> {service.name}
                  </td>
                  <td>
                    {service.exposure.first_fault_tolerated
                      ? t('services.tolerated')
                      : t('services.notTolerated')}
                  </td>
                  <td>
                    {service.exposure.concurrent_faults_tolerated > 0
                      ? t('planner.beyondFirst', { n: service.exposure.concurrent_faults_tolerated })
                      : t('planner.noneBeyondFirst')}
                  </td>
                  <td>
                    {service.single_points_of_failure.length === 0
                      ? '—'
                      : service.single_points_of_failure
                          .map((spof) => spof.asset_id)
                          .join(', ')}
                  </td>
                </tr>
              ))}
              {(constrained ?? []).length === 0 && (
                <tr>
                  <td colSpan={4}>
                    <span className="empty">{t('planner.noConstrained')}</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <p className="note">{t('planner.unavailable')}</p>
        </>
      )}
    </section>
  )
}
