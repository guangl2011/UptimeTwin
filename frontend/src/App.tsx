/**
 * App shell — the Phase 2 onboarding scanner, dressed in the product shell:
 * top bar (brand, site selector, read-only chips), left sidebar nav, and a
 * sidebar footer with the user menu (switch operator, pick language) and
 * settings. Real screens: Overview (assessment report), Dependency graph
 * (topology review), Data quality (inventory intake). Sections whose
 * backend is not integrated render an explicit disclosure — never fake
 * data. Every step talks to the real backend APIs; there is no mock path.
 */

import { useCallback, useEffect, useState } from 'react'
import { ApiError, createFacility, listFacilities, listVersions } from './api'
import type { Facility } from './types'
import { useLang } from './i18n'
import { useUsers } from './users'
import { ErrorNote } from './steps/ErrorNote'
import { AssetsStep } from './steps/AssetsStep'
import { EvidenceStep } from './steps/EvidenceStep'
import { InventoryStep } from './steps/InventoryStep'
import { PlannerStep } from './steps/PlannerStep'
import { ReportStep } from './steps/ReportStep'
import { ServicesStep } from './steps/ServicesStep'
import { TopologyStep } from './steps/TopologyStep'
import { WorkOrdersStep } from './steps/WorkOrdersStep'
import './styles.css'

type Screen =
  | 'inventory'
  | 'topology'
  | 'report'
  | 'assets'
  | 'services'
  | 'planner'
  | 'evidence'
  | 'workorders'

const SEGMENT_KEYS = ['cold_chain', 'aidc', 'hospital'] as const

/** Sidebar order mirrors product spec §2.2: Overview, Assets, Services,
 *  Dependency graph, Maintenance planner, Evidence, Data quality, Work
 *  orders. All eight screens are built; where a backend capability is not
 *  yet integrated the screen labels the gap explicitly instead of
 *  inventing data. */
const NAV_KEYS: Array<{ id: Screen; key: 'nav.report' | 'nav.assets' | 'nav.services' | 'nav.topology' | 'nav.planner' | 'nav.evidence' | 'nav.inventory' | 'nav.workorders' }> = [
  { id: 'report', key: 'nav.report' },
  { id: 'assets', key: 'nav.assets' },
  { id: 'services', key: 'nav.services' },
  { id: 'topology', key: 'nav.topology' },
  { id: 'planner', key: 'nav.planner' },
  { id: 'evidence', key: 'nav.evidence' },
  { id: 'inventory', key: 'nav.inventory' },
  { id: 'workorders', key: 'nav.workorders' },
]

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
        <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2z" />
      </svg>
    </span>
  )
}

function TopBar({
  facility,
  facilities,
  onSelected,
}: {
  facility: Facility | null
  facilities: Facility[]
  onSelected: (facility: Facility) => void
}) {
  const { t } = useLang()
  return (
    <header className="topbar">
      <div className="brand">
        <BrandMark />
        <span className="brand-name">UptimeTwin</span>
        <span className="brand-by">by Enerfy</span>
      </div>
      {facility !== null && facilities.length > 0 && (
        <select
          className="site-select"
          value={facility.id}
          onChange={(event) => {
            const next = facilities.find((f) => f.id === event.target.value)
            if (next !== undefined) onSelected(next)
          }}
        >
          {facilities.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      )}
      <div className="push">
        <span className="chip accent">{t('topbar.shadow')}</span>
        <span className="chip">{t('topbar.readonly')}</span>
      </div>
    </header>
  )
}

/** Initials avatar for the current user (or a neutral dot when unset). */
function UserAvatar({ name }: { name: string | null }) {
  const initials =
    name === null
      ? '·'
      : name
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part.charAt(0).toUpperCase())
          .join('')
  return <span className="avatar" aria-hidden="true">{initials}</span>
}

function LanguagePicker() {
  const { lang, setLang } = useLang()
  return (
    <div className="lang-picker" role="radiogroup">
      <button
        type="button"
        className={`lang-option${lang === 'en' ? ' active' : ''}`}
        onClick={() => setLang('en')}
      >
        English
      </button>
      <button
        type="button"
        className={`lang-option${lang === 'zh' ? ' active' : ''}`}
        onClick={() => setLang('zh')}
      >
        中文
      </button>
    </div>
  )
}

function UserPanel({ onClose }: { onClose: () => void }) {
  const { t } = useLang()
  const { users, loading, error, currentUser, selectUser, addUser } = useUsers()
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  async function submit() {
    if (name.trim() === '') return
    setAdding(true)
    setAddError(null)
    try {
      await addUser(name.trim(), role.trim() === '' ? null : role.trim())
      setName('')
      setRole('')
    } catch (cause) {
      setAddError(cause instanceof ApiError ? cause.message : String(cause))
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="footer-panel" role="dialog" aria-label={t('user.title')}>
      <p className="panel-heading">{t('user.title')}</p>
      {currentUser !== null && (
        <p className="panel-current">
          <UserAvatar name={currentUser.name} /> {currentUser.name}
          {currentUser.role !== null && (
            <span className="muted"> · {currentUser.role}</span>
          )}
        </p>
      )}
      {loading && <p className="loading">{t('picker.loading')}</p>}
      <ErrorNote message={error} onRetry={onClose} />
      {!loading && users.length === 0 && <p className="empty">{t('user.empty')}</p>}
      {users.length > 0 && (
        <ul className="user-list">
          {users.map((user) => (
            <li key={user.id}>
              <button
                type="button"
                className={currentUser?.id === user.id ? 'active' : ''}
                onClick={() => {
                  selectUser(user)
                  onClose()
                }}
              >
                <UserAvatar name={user.name} /> {user.name}
                {user.role !== null && (
                  <span className="muted"> · {user.role}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="panel-heading">{t('user.add')}</p>
      <div className="panel-form">
        <input
          value={name}
          placeholder={t('user.namePlaceholder')}
          onChange={(event) => setName(event.target.value)}
        />
        <input
          value={role}
          placeholder={t('user.rolePlaceholder')}
          onChange={(event) => setRole(event.target.value)}
        />
        <button
          type="button"
          className="primary"
          disabled={name.trim() === '' || adding}
          onClick={() => void submit()}
        >
          {t('user.addButton')}
        </button>
      </div>
      <ErrorNote message={addError} />
      <p className="panel-heading">{t('user.language')}</p>
      <LanguagePicker />
      <p className="note">{t('user.attribution')}</p>
    </div>
  )
}

function SettingsPanel() {
  const { t } = useLang()
  return (
    <div className="footer-panel" role="dialog" aria-label={t('settings.title')}>
      <p className="panel-heading">{t('settings.title')}</p>
      <p className="panel-heading">{t('settings.language')}</p>
      <LanguagePicker />
      <p className="panel-heading">{t('settings.shadowTitle')}</p>
      <p className="note">{t('settings.shadow')}</p>
      <p className="panel-heading">{t('settings.identityTitle')}</p>
      <p className="note">{t('settings.identity')}</p>
    </div>
  )
}

/** Sidebar footer: the user menu (with the language selector) and settings,
 *  pinned below the navigation per the product request. */
function SidebarFooter() {
  const { t } = useLang()
  const { currentUser } = useUsers()
  const [open, setOpen] = useState<'user' | 'settings' | null>(null)

  return (
    <div className="sidebar-footer">
      {open !== null && (
        <div className="footer-panel-wrap">
          {open === 'user' ? <UserPanel onClose={() => setOpen(null)} /> : <SettingsPanel />}
        </div>
      )}
      <button
        type="button"
        className={`footer-item${open === 'user' ? ' active' : ''}`}
        onClick={() => setOpen(open === 'user' ? null : 'user')}
      >
        <UserAvatar name={currentUser?.name ?? null} />
        <span className="footer-label">
          {currentUser !== null ? currentUser.name : t('user.title')}
        </span>
      </button>
      <button
        type="button"
        className={`footer-item${open === 'settings' ? ' active' : ''}`}
        onClick={() => setOpen(open === 'settings' ? null : 'settings')}
      >
        <span className="footer-icon" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </span>
        <span className="footer-label">{t('settings.title')}</span>
      </button>
    </div>
  )
}

function Sidebar({
  screen,
  onNavigate,
}: {
  screen: Screen
  onNavigate: (screen: Screen) => void
}) {
  const { t } = useLang()
  return (
    <nav className="sidebar">
      <div className="nav-items">
        {NAV_KEYS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item${screen === item.id ? ' active' : ''}`}
            onClick={() => onNavigate(item.id)}
          >
            {t(item.key)}
          </button>
        ))}
      </div>
      <SidebarFooter />
    </nav>
  )
}

function FacilityPicker({
  onSelected,
}: {
  onSelected: (facility: Facility) => void
}) {
  const { t } = useLang()
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [segment, setSegment] = useState<string>('cold_chain')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setFacilities(await listFacilities())
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : String(cause))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function submit() {
    setError(null)
    try {
      const created = await createFacility({
        id: null,
        name: name.trim(),
        segment,
      })
      onSelected(created)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : String(cause))
    }
  }

  return (
    <section>
      <h2>{t('picker.choose')}</h2>
      {loading && <p className="loading">{t('picker.loading')}</p>}
      <ErrorNote message={error} onRetry={load} />
      {!loading && facilities.length === 0 && (
        <p className="empty">{t('picker.empty')}</p>
      )}
      {facilities.length > 0 && (
        <ul className="facility-list">
          {facilities.map((facility) => (
            <li key={facility.id}>
              <button type="button" onClick={() => onSelected(facility)}>
                {facility.name}{' '}
                <span className="muted">
                  ({facility.id} · {facility.segment})
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <h3>{t('picker.newSite')}</h3>
      <div className="actions">
        <input
          value={name}
          placeholder={t('picker.namePlaceholder')}
          onChange={(event) => setName(event.target.value)}
        />
        <select value={segment} onChange={(event) => setSegment(event.target.value)}>
          {SEGMENT_KEYS.map((key) => (
            <option key={key} value={key}>
              {t(`seg.${key}` as const)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="primary"
          disabled={name.trim() === ''}
          onClick={() => void submit()}
        >
          {t('picker.create')}
        </button>
      </div>
    </section>
  )
}

export default function App() {
  const [facility, setFacility] = useState<Facility | null>(null)
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [screen, setScreen] = useState<Screen>('inventory')
  const [hasVersions, setHasVersions] = useState(false)

  async function selectFacility(selected: Facility) {
    setFacility(selected)
    try {
      const versions = await listVersions(selected.id)
      setHasVersions(versions.length > 0)
      setScreen(versions.length > 0 ? 'report' : 'inventory')
    } catch {
      // Conservative default: show the inventory step; its own error surface
      // reports backend problems when actions run.
      setHasVersions(false)
      setScreen('inventory')
    }
  }

  // Refresh the site list for the top-bar selector whenever the active site
  // changes (covers newly created sites too).
  useEffect(() => {
    if (facility === null) return
    let cancelled = false
    listFacilities()
      .then((loaded) => {
        if (!cancelled) setFacilities(loaded)
      })
      .catch(() => {
        // The picker's own error surface reports backend problems; the
        // selector just falls back to the current single site.
        if (!cancelled && facility !== null) setFacilities([facility])
      })
    return () => {
      cancelled = true
    }
  }, [facility])

  const { t } = useLang()

  if (facility === null) {
    return (
      <div className="app">
        <TopBar facility={null} facilities={[]} onSelected={(f) => void selectFacility(f)} />
        <div className="landing">
          <p className="eyebrow">{t('landing.eyebrow')}</p>
          <h1>{t('landing.title')}</h1>
          <FacilityPicker onSelected={(selected) => void selectFacility(selected)} />
        </div>
      </div>
    )
  }

  return (
    <div className="app">
      <TopBar
        facility={facility}
        facilities={facilities}
        onSelected={(selected) => void selectFacility(selected)}
      />
      <div className="layout">
        <Sidebar screen={screen} onNavigate={setScreen} />
        <main className="content">
          {screen === 'inventory' && (
            <InventoryStep
              facility={facility}
              hasVersions={hasVersions}
              onImported={() => {
                setHasVersions(true)
                setScreen('topology')
              }}
              onSkipToTopology={() => setScreen('topology')}
            />
          )}
          {screen === 'topology' && (
            <TopologyStep
              facilityId={facility.id}
              onCommitted={() => setScreen('report')}
            />
          )}
          {screen === 'report' && (
            <ReportStep facilityId={facility.id} onBack={() => setScreen('topology')} />
          )}
          {screen === 'assets' && <AssetsStep facilityId={facility.id} />}
          {screen === 'services' && <ServicesStep facilityId={facility.id} />}
          {screen === 'planner' && <PlannerStep facilityId={facility.id} />}
          {screen === 'evidence' && <EvidenceStep facilityId={facility.id} />}
          {screen === 'workorders' && <WorkOrdersStep facilityId={facility.id} />}
        </main>
      </div>
    </div>
  )
}
