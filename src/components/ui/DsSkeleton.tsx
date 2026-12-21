export interface DsSkeletonProps {
  lines?: number
  showTitle?: boolean
  label?: string
  className?: string
}

export function DsSkeleton({
  lines = 3,
  showTitle = true,
  label = 'جارٍ التحميل…',
  className = '',
}: DsSkeletonProps) {
  const lineCount = Math.max(1, Math.min(lines, 10))

  return (
    <div className={`ds-skeleton ${className}`.trim()} aria-busy="true">
      <span className="visually-hidden" role="status" aria-live="polite">
        {label}
      </span>
      {showTitle && <div className="ds-skeleton-line ds-skeleton-line--title" aria-hidden="true" />}
      {Array.from({ length: lineCount }, (_, index) => (
        <div
          key={index}
          className={`ds-skeleton-line ${index === lineCount - 1 ? 'ds-skeleton-line--short' : ''}`.trim()}
          aria-hidden="true"
        />
      ))}
    </div>
  )
}
