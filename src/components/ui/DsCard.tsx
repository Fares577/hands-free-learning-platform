import type { HTMLAttributes, ReactNode } from 'react'
import { m } from 'motion/react'
import { dsFadeSlideProps } from './motionPresets'

export type DsCardVariant = 'elevated' | 'outlined' | 'interactive' | 'hero' | 'subtle'
export type DsCardPadding = 'sm' | 'md' | 'lg'

export interface DsCardProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article'
  variant?: DsCardVariant
  padding?: DsCardPadding
  animate?: boolean
  children: ReactNode
}

export function DsCard({
  as = 'div',
  variant = 'elevated',
  padding = 'md',
  animate = false,
  className = '',
  children,
  ...rest
}: DsCardProps) {
  const classes = `ds-card ds-card--${variant} ds-card--pad-${padding} ${className}`.trim()

  if (animate) {
    if (as === 'section') {
      return (
        <m.section {...dsFadeSlideProps} {...(rest as Record<string, unknown>)} className={classes}>
          {children}
        </m.section>
      )
    }
    if (as === 'article') {
      return (
        <m.article {...dsFadeSlideProps} {...(rest as Record<string, unknown>)} className={classes}>
          {children}
        </m.article>
      )
    }
    return (
      <m.div {...dsFadeSlideProps} {...(rest as Record<string, unknown>)} className={classes}>
        {children}
      </m.div>
    )
  }

  const Tag = as
  return (
    <Tag {...rest} className={classes}>
      {children}
    </Tag>
  )
}
