/** Shared inline error surface: names what failed, offers the retry action. */

import { useLang } from '../i18n'

interface Props {
  message: string | null
  onRetry?: () => void
}

export function ErrorNote({ message, onRetry }: Props) {
  const { t } = useLang()
  if (message === null) return null
  return (
    <p className="error" role="alert">
      {message}{' '}
      {onRetry !== undefined && (
        <button type="button" className="link" onClick={onRetry}>
          {t('state.retry')}
        </button>
      )}
    </p>
  )
}
