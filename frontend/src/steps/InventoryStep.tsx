/**
 * Step 1 — inventory intake: paste-or-upload CSV/JSON, dry-run preview,
 * then commit the import as the facility's first graph version. Ambiguous
 * rows are shown with their reasons — the parser abstains, the UI shows it.
 */

import { useState } from 'react'
import { ApiError, importInventory, previewInventory } from '../api'
import type { Facility, InventoryPreview, UnresolvedRow } from '../types'
import { useLang } from '../i18n'
import { ErrorNote } from './ErrorNote'

type ImportOutcome = { versionNo: number; nodesCreated: number; unresolved: UnresolvedRow[] }

interface Props {
  facility: Facility
  hasVersions: boolean
  onImported: (outcome: ImportOutcome) => void
  onSkipToTopology: () => void
}

function readFile(file: File): Promise<string> {
  return file.text()
}

export function InventoryStep({ facility, hasVersions, onImported, onSkipToTopology }: Props) {
  const { t } = useLang()
  const [content, setContent] = useState('')
  const [filename, setFilename] = useState('inventory.csv')
  const [preview, setPreview] = useState<InventoryPreview | null>(null)
  const [busy, setBusy] = useState<'preview' | 'import' | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (hasVersions) {
    return (
      <section>
        <h2>{t('inventory.title', { name: facility.name })}</h2>
        <p>{t('inventory.hasVersion', { name: facility.name })}</p>
        <button type="button" onClick={onSkipToTopology}>
          {t('inventory.goTopology')}
        </button>
      </section>
    )
  }

  async function handleFileChange(file: File | undefined) {
    if (file === undefined) return
    setError(null)
    setPreview(null)
    setFilename(file.name)
    try {
      setContent(await readFile(file))
    } catch (cause) {
      setError(t('inventory.readFailed', { name: file.name, error: String(cause) }))
    }
  }

  async function runPreview() {
    setBusy('preview')
    setError(null)
    try {
      setPreview(await previewInventory(content, filename))
    } catch (cause) {
      setPreview(null)
      setError(cause instanceof ApiError ? cause.message : String(cause))
    } finally {
      setBusy(null)
    }
  }

  async function runImport() {
    setBusy('import')
    setError(null)
    try {
      const imported = await importInventory(facility.id, content, filename)
      onImported({
        versionNo: imported.version_no,
        nodesCreated: imported.nodes_created,
        unresolved: imported.unresolved,
      })
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : String(cause))
    } finally {
      setBusy(null)
    }
  }

  return (
    <section>
      <h2>{t('inventory.title', { name: facility.name })}</h2>
      <p>{t('inventory.intro')}</p>
      <label className="file-label">
        {t('inventory.upload')}
        <input
          type="file"
          accept=".csv,.json,text/csv,application/json"
          onChange={(event) => void handleFileChange(event.target.files?.[0])}
        />
      </label>
      <textarea
        rows={10}
        value={content}
        placeholder={'asset_id,asset_type,name\nCOMP-1,compressor,Compressor 1'}
        onChange={(event) => setContent(event.target.value)}
      />
      <div className="actions">
        <button
          type="button"
          disabled={content.trim() === '' || busy !== null}
          onClick={() => void runPreview()}
        >
          {busy === 'preview' ? t('inventory.parsing') : t('inventory.preview')}
        </button>
        <button
          type="button"
          className="primary"
          disabled={
            preview === null || preview.parseable_nodes === 0 || busy !== null
          }
          onClick={() => void runImport()}
        >
          {busy === 'import' ? t('inventory.importing') : t('inventory.import')}
        </button>
      </div>
      <ErrorNote message={error} />
      {preview !== null && <PreviewTable preview={preview} />}
    </section>
  )
}

function PreviewTable({ preview }: { preview: InventoryPreview }) {
  const { t } = useLang()
  const empty = preview.parseable_nodes === 0 && preview.unresolved.length === 0
  return (
    <div className="preview">
      <h3>{t('inventory.previewTitle', { name: preview.filename })}</h3>
      {empty && <p className="empty">{t('inventory.noRows')}</p>}
      <p>
        {t('inventory.parseable', { n: preview.parseable_nodes })}
        {preview.unresolved.length > 0 &&
          `, ${t('inventory.needAttention', { n: preview.unresolved.length })}`}
      </p>
      {preview.unresolved.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>{t('inventory.thRow')}</th>
              <th>{t('inventory.thReason')}</th>
              <th>{t('inventory.thDetail')}</th>
            </tr>
          </thead>
          <tbody>
            {preview.unresolved.map((row) => (
              <tr key={`${row.row}-${row.reason}`}>
                <td>{row.row}</td>
                <td>
                  <code>{row.reason}</code>
                </td>
                <td>{row.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
