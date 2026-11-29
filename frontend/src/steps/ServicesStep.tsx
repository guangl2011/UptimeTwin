/**
 * Services screen (Operator Dashboard spec §4.3): every assessed service with
 * its RDS S-1 tier and C/K/T breakdown, redundancy design and current
 * margin, thermal service variable, and evidence. Risk history and
 * tier-override history are live on the backend; rendering those histories
 * here is the next integration step and is labeled as such — never simulated.
 */

import { useCallback, useEffect, useState } from 'react'
import { ApiError, getAssessment, listAssessments } from '../api'
import type { AssessmentReport, ServiceAssessment, ThermalExposure } from '../types'
import { StatusBadge, statusFromRisk } from '../status'
import { useLang } from '../i18n'
import { CitationList } from './citations'
import { ErrorNote } from './ErrorNote'

function ServiceVariable({ thermal }: { thermal: ThermalExposure | null | undefined }) {
  const { t } = useLang()
  if (!thermal || (thermal.temp_limit_c === null && thermal.temp_now_c === null)) {
    return (
      <>
        — <span className="muted">{t('services.variableNotRecorded')}</span>
      </>
    )
  }
  return (
    <>
      {thermal.temp_now_c === null
        ? t('services.variableUnknownNow')
        : t('services.variableNow', { t: thermal.temp_now_c })}
      {thermal.temp_limit_c !== null && (
        <> · {t('services.variableLimit', { t: thermal.temp_limit_c })}</>
      )}
    </>
  )
}

function ServiceDetail({ service }: { service: ServiceAssessment }) {
  const { t } = useLang()
  const tier = service.tier
  return (
    <section className="service-detail">
      <h4>
        <code>{service.service_id}</code> {service.name}
        {service.life_safety && (
          <span className="badge life_safety">{t('badge.lifeSafety')}</span>
        )}
      </h4>
      <table>
        <tbody>
          <tr>
            <th>{t('services.thState')}</th>
            <td>
              <StatusBadge state={statusFromRisk(service.criticality.risk_level)} />{' '}
              {t('services.criticalityLine', {
                score: service.criticality.score,
                drivers: service.criticality.drivers.join('; '),
              })}
            </td>
          </tr>
          <tr>
            <th>{t('services.thTier')}</th>
            <td>
              {tier ? (
                <>
                  <span className={`badge tier tier-${tier.tier}`}>{tier.tier}</span>{' '}
                  {t('services.ciLine', {
                    ci: tier.ci,
                    c: tier.consequence,
                    k: tier.coupling,
                    t: tier.time_dim,
                  })}
                  {tier.life_safety && <> · {t('services.lifeSafetyAttr')}</>}
                  {tier.sla && <> · SLA</>}
                  <span className="muted"> — {tier.drivers.join('; ')}</span>
                </>
              ) : (
                <>
                  — <span className="muted">{t('services.noTier')}</span>
                </>
              )}
            </td>
          </tr>
          <tr>
            <th>{t('services.thRedundancy')}</th>
            <td>
              {t('services.designLine', {
                design: service.redundancy,
                verdict: service.exposure.first_fault_tolerated
                  ? t('services.tolerated')
                  : t('services.notTolerated'),
              })}
              {service.exposure.concurrent_faults_tolerated > 0 && (
                <> · {t('services.concurrent', { n: service.exposure.concurrent_faults_tolerated })}</>
              )}
              {service.single_points_of_failure.length > 0 && (
                <>
                  {' '}·{' '}
                  {t('services.spofLine', {
                    list: service.single_points_of_failure
                      .map((spof) => `${spof.asset_id} (${spof.reason})`)
                      .join(', '),
                  })}
                </>
              )}
            </td>
          </tr>
          <tr>
            <th>{t('services.thThermal')}</th>
            <td>
              {service.thermal ? (
                <>
                  {service.thermal.buffer_hours_after_worst_fault === null
                    ? t('services.noPostFaultDeficit')
                    : `${t('services.afterWorst', {
                        h: service.thermal.buffer_hours_after_worst_fault.toFixed(2),
                      })}${
                        service.thermal.response_hours !== null
                          ? ` ${t('services.vsResponse', { r: service.thermal.response_hours })}`
                          : ` ${t('services.responseUnknown')}`
                      }`}
                  {service.thermal.ride_through_min !== null && (
                    <> · {t('services.rideThrough', { n: service.thermal.ride_through_min })}</>
                  )}
                </>
              ) : (
                <>— <span className="muted">{t('services.noThermalAttrs')}</span></>
              )}
            </td>
          </tr>
          <tr>
            <th>{t('services.thVariable')}</th>
            <td>
              <ServiceVariable thermal={service.thermal} />
            </td>
          </tr>
          <tr>
            <th>{t('services.thEvidence')}</th>
            <td>
              <CitationList citations={service.evidence} />
            </td>
          </tr>
          <tr>
            <th>{t('services.thGaps')}</th>
            <td>
              {service.data_gaps.length === 0 ? (
                <span className="empty">{t('state.none')}</span>
              ) : (
                service.data_gaps.join('; ')
              )}
            </td>
          </tr>
          <tr>
            <th>{t('services.thRiskHistory')}</th>
            <td>
              — <span className="muted">{t('services.riskHistoryPending')}</span>
            </td>
          </tr>
          <tr>
            <th>{t('services.thOverrideHistory')}</th>
            <td>
              — <span className="muted">{t('services.overrideHistoryPending')}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  )
}

export function ServicesStep({ facilityId }: { facilityId: string }) {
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

  return (
    <section>
      <h2>{t('services.title')}</h2>
      <p className="note">{t('services.note')}</p>
      <div className="actions">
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
            {t('state.fromVersion', { n: report.graph_version, count: report.services.length })}{' '}
            {t('services.selectNote')}
          </p>
          {report.services.map((service) => (
            <ServiceDetail key={service.service_id} service={service} />
          ))}
        </>
      )}
    </section>
  )
}
