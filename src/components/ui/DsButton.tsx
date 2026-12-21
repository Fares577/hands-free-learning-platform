import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

export type DsButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'emergency' | 'assistive'
export type DsButtonSize = 'lg' | 'md'

export interface DsButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: DsButtonVariant
  size?: DsButtonSize
  busy?: boolean
  iconStart?: ReactNode
  iconEnd?: ReactNode
}

export function DsButton({
  variant = 'primary',
  size,
  busy = false,
  iconStart,
  iconEnd,
  className = '',
  disabled,
  type = 'button',
  children,
  ...rest
}: DsButtonProps) {
  const resolvedSize: DsButtonSize = size ?? (variant === 'primary' || variant === 'emergency' ? 'lg' : 'md')
  const classes = `ds-button ds-button--${variant} ds-button--${resolvedSize} ${className}`.trim()

  return (
    <button
      {...rest}
      type={type}
      className={classes}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {busy ? (
        <span className="ds-button-icon" aria-hidden="true">
          <Loader2 size={18} strokeWidth={2} className="ds-spin" />
        </span>
      ) : (
        iconStart && <span className="ds-button-icon" aria-hidden="true">{iconStart}</span>
      )}
      <span>{children}</span>
      {!busy && iconEnd && <span className="ds-button-icon" aria-hidden="true">{iconEnd}</span>}
    </button>
  )
}
