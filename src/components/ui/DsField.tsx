import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { AlertCircle } from 'lucide-react'

type CommonFieldProps = {
  id?: string
  label: string
  hint?: string
  error?: string
  className?: string
}

export type DsInputFieldProps = CommonFieldProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
    as?: 'input'
  }

export type DsTextareaFieldProps = CommonFieldProps &
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & {
    as: 'textarea'
  }

export type DsSelectFieldProps = CommonFieldProps &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> & {
    as: 'select'
    children: ReactNode
  }

export type DsFieldProps = DsInputFieldProps | DsTextareaFieldProps | DsSelectFieldProps

function stripCommonFieldProps(props: DsFieldProps): Record<string, unknown> {
  const cleaned: Record<string, unknown> = { ...props }
  delete cleaned.as
  delete cleaned.id
  delete cleaned.label
  delete cleaned.hint
  delete cleaned.error
  delete cleaned.className
  delete cleaned.children
  return cleaned
}

export function DsField(props: DsFieldProps) {
  const generatedId = useId()
  const fieldId = props.id ?? generatedId
  const hintId = props.hint ? `${fieldId}-hint` : undefined
  const errorId = props.error ? `${fieldId}-error` : undefined
  const describedBy = [props['aria-describedby'], hintId, errorId].filter(Boolean).join(' ') || undefined
  const wrapperClass = `ds-field ${props.className ?? ''}`.trim()
  const controlProps = stripCommonFieldProps(props)

  function renderControl() {
    if (props.as === 'textarea') {
      return (
        <textarea
          {...(controlProps as TextareaHTMLAttributes<HTMLTextAreaElement>)}
          id={fieldId}
          className="ds-field-control"
          aria-invalid={props.error ? true : undefined}
          aria-describedby={describedBy}
        />
      )
    }

    if (props.as === 'select') {
      return (
        <select
          {...(controlProps as SelectHTMLAttributes<HTMLSelectElement>)}
          id={fieldId}
          className="ds-field-control"
          aria-invalid={props.error ? true : undefined}
          aria-describedby={describedBy}
        >
          {props.children}
        </select>
      )
    }

    return (
      <input
        {...(controlProps as InputHTMLAttributes<HTMLInputElement>)}
        id={fieldId}
        className="ds-field-control"
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy}
      />
    )
  }

  return (
    <div className={wrapperClass}>
      <label className="ds-field-label" htmlFor={fieldId}>
        {props.label}
      </label>
      {renderControl()}
      {props.hint && (
        <p id={hintId} className="ds-field-hint">
          {props.hint}
        </p>
      )}
      {props.error && (
        <p id={errorId} className="ds-field-error" role="alert">
          <AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>{props.error}</span>
        </p>
      )}
    </div>
  )
}
