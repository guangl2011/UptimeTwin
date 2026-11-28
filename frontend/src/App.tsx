/**
 * App shell — the Phase 2 onboarding scanner, dressed in the product shell:
 * top bar (brand, site selector, read-only chips) and left sidebar nav.
 * Real screens: Overview (assessment report), Dependency graph (topology
 * review), Data quality (inventory intake). Sections whose backend is not
 * built render an explicit placeholder — never fake data.
 * Every step talks to the real backend APIs; there is no mock data path.
 */

import { useCallback, useEffect, useState } from 'react'
import { ApiError, createFacility, listFacilities, listVersions } from './api'
import type { Facility } from './types'
import { ErrorNote } from './steps/ErrorNote'
import { AssetsStep } from './steps/AssetsStep'
import { InventoryStep } from './steps/InventoryStep'
import { ReportStep } from './steps/ReportStep'
import { TopologyStep } from './steps/TopologyStep'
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

const SEGMENTS: Array<{ value: string; label: string }> = [
  { value: 'cold_chain', label: 'Cold chain' },
  { value: 'aidc', label: 'AIDC data center' },
  { value: 'hospital', label: 'Hospital' },
]

/** Sidebar order mirrors product spec §2.2: Overview, Assets, Services,
 *  Dependency graph, Maintenance planner, Evidence, Data quality, Work
 *  orders. Items without a built backend open a placeholder panel instead
 *  of invented data. */
const NAV: Array<{ id: Screen; label: string; built: boolean }> = [
  { id: 'report', label: 'Overview', built: true },
  { id: 'assets', label: 'Assets', built: true },
  { id: 'services', label: 'Services', built: false },
  { id: 'topology', label: 'Dependency graph', built: true },
  { id: 'planner', label: 'Maintenance planner', built: false },
  { id: 'evidence', label: 'Evidence', built: false },
  { id: 'inventory', label: 'Data quality', built: true },
  { id: 'workorders', label: 'Work orders · InsmartFix', built: false },
]

const PLACEHOLDER_COPY: Record<string, string> = {
  services: 'Per-service drilldowns are not part of this demo yet — the full service table with tier, redundancy, risk and thermal buffer is on the Overview screen.',
  planner:
    'The maintenance planner (counterfactual plan comparison) is not wired to a backend yet. Plans are never issued automatically; nothing runs until an engineer confirms.',
  evidence:
    'The evidence browser is not part of this demo yet. Every finding on the Overview screen already cites its dated, traceable evidence records.',
  workorders:
    'InsmartFix work-order drafts are not wired to a backend yet. Drafts would only ever be proposals — nothing runs until an engineer confirms.',
}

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
        <span className="chip accent">Shadow mode</span>
        <span className="chip">Read-only · zero control authority</span>
      </div>
    </header>
  )
}

function Sidebar({
  screen,
  onNavigate,
}: {
  screen: Screen
  onNavigate: (screen: Screen) => void
}) {
  return (
    <nav className="sidebar">
      {NAV.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`nav-item${screen === item.id ? ' active' : ''}`}
          disabled={!item.built}
          title={item.built ? undefined : 'not part of this demo yet'}
          onClick={() => onNavigate(item.id)}
        >
          {item.label}
        </button>
      ))}
    </nav>
  )
}

function Placeholder({ screen }: { screen: Screen }) {
  return (
    <section>
      <h2>{NAV.find((item) => item.id === screen)?.label}</h2>
      <p className="empty">{PLACEHOLDER_COPY[screen]}</p>
    </section>
  )
}

function FacilityPicker({
  onSelected,
}: {
  onSelected: (facility: Facility) => void
}) {
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [segment, setSegment] = useState('cold_chain')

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
      <h2>Choose a site</h2>
      {loading && <p className="loading">Loading sites…</p>}
      <ErrorNote message={error} onRetry={load} />
      {!loading && facilities.length === 0 && (
        <p className="empty">
          No sites yet — create the first one below to start the onboarding scan.
        </p>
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

      <h3>New site</h3>
      <div className="actions">
        <input
          value={name}
          placeholder="site name, e.g. Riverside Cold Storage"
          onChange={(event) => setName(event.target.value)}
        />
        <select value={segment} onChange={(event) => setSegment(event.target.value)}>
          {SEGMENTS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="primary"
          disabled={name.trim() === ''}
          onClick={() => void submit()}
        >
          Create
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

  if (facility === null) {
    return (
      <div className="app">
        <TopBar facility={null} facilities={[]} onSelected={(f) => void selectFacility(f)} />
        <div className="landing">
          <p className="eyebrow">Site overview</p>
          <h1>UptimeTwin Console</h1>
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
          {(screen === 'services' ||
            screen === 'planner' ||
            screen === 'evidence' ||
            screen === 'workorders') && <Placeholder screen={screen} />}
        </main>
      </div>
    </div>
  )
}
