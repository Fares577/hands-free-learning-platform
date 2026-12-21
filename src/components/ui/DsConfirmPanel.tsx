import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { DsButton } from './DsButton'

export interface DsConfirmPanelProps {
  title: string
  description?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  confirmVariant?: 'primary' | 'danger'
  busy?: boolean
  headingId?: string
  focusOnMount?: boolean
  className?: string
  onConfirm: () => void
  onCancel: () => void
}

export function DsConfirmPanel({
  title,
  description,
  confirmLabel,
  cancelLabel = 'إلغاء',
  confirmVariant = 'primary',
  busy = false,
  headingId,
  focusOnMount = true,
  className = '',
  onConfirm,
  onCancel,
}: DsConfirmPanelProps) {
  const generatedId = useId()
  const titleId = headingId ?? `${generatedId}-title`
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (!focusOnMount) return
    const frame = window.requestAnimationFrame(() => {
      headingRef.current?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [focusOnMount])

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && !busy) {
      event.stopPropagation()
      onCancel()
    }
  }

  return (
    <section
      className={`ds-confirm ${className}`.trim()}
      role="alert"
      aria-labelledby={titleId}
      onKeyDown={handleKeyDown}
    >
      <div className="ds-confirm-header">
        <AlertTriangle size={20} strokeWidth={1.75} className="ds-confirm-icon" aria-hidden="true" />
        <div>
          <h3 id={titleId} ref={headingRef} tabIndex={-1} className="ds-confirm-title">
            {title}
          </h3>
          {description && <div className="ds-confirm-description">{description}</div>}
        </div>
      </div>
      <div className="ds-confirm-actions">
        <DsButton variant={confirmVariant} size="md" busy={busy} onClick={onConfirm}>
          {confirmLabel}
        </DsButton>
        <DsButton variant="ghost" size="md" disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </DsButton>
      </div>
    </section>
  )
}
