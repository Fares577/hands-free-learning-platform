import type { ReactNode } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react'

export type DsAlertVariant = 'info' | 'success' | 'warning' | 'error'

export interface DsAlertProps {
  variant?: DsAlertVariant
  title?: string
  action?: ReactNode
  className?: string
  live?: 'polite' | 'assertive' | 'off'
  children: ReactNode
}

function AlertIcon({ variant }: { variant: DsAlertVariant }) {
  if (variant === 'success') return <CheckCircle2 size={20} strokeWidth={1.75} className="ds-alert-icon" aria-hidden="true" />
  if (variant === 'warning') return <AlertTriangle size={20} strokeWidth={1.75} className="ds-alert-icon" aria-hidden="true" />
  if (variant === 'error') return <AlertCircle size={20} strokeWidth={1.75} className="ds-alert-icon" aria-hidden="true" />
  return <Info size={20} strokeWidth={1.75} className="ds-alert-icon" aria-hidden="true" />
}

export function DsAlert({
  variant = 'info',
  title,
  action,
  className = '',
  live,
  children,
}: DsAlertProps) {
  const role = variant === 'error' || variant === 'warning' ? 'alert' : 'status'
  const ariaLive = live ?? (role === 'alert' ? 'assertive' : 'polite')

  return (
    <div className={`ds-alert ds-alert--${variant} ${className}`.trim()} role={role} aria-live={ariaLive}>
      <AlertIcon variant={variant} />
      <div className="ds-alert-body">
        {title && <p className="ds-alert-title">{title}</p>}
        <div className="ds-alert-content">{children}</div>
        {action && <div className="ds-alert-action">{action}</div>}
      </div>
    </div>
  )
}
