import type { HTMLMotionProps, Transition } from 'motion/react'

export const DS_MOTION_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1]

export const dsFastTransition: Transition = {
  duration: 0.16,
  ease: DS_MOTION_EASE,
}

export const dsBaseTransition: Transition = {
  duration: 0.22,
  ease: DS_MOTION_EASE,
}

export const dsFadeSlideProps: Pick<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'exit' | 'transition'> = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: dsBaseTransition,
}

export const dsPanelRevealProps: Pick<HTMLMotionProps<'section'>, 'initial' | 'animate' | 'exit' | 'transition'> = {
  initial: { opacity: 0, scale: 0.985 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.985 },
  transition: dsFastTransition,
}

export const dsPageEntranceProps: Pick<HTMLMotionProps<'main'>, 'initial' | 'animate' | 'transition'> = {
  initial: { opacity: 0.96 },
  animate: { opacity: 1 },
  transition: { ...dsFastTransition, duration: 0.18 },
}

export const dsStaggerContainerProps: Pick<HTMLMotionProps<'div'>, 'initial' | 'animate'> = {
  initial: 'hidden',
  animate: 'visible',
}

export const dsStaggerItemVariants = {
  hidden: { opacity: 0.92 },
  visible: (index = 0) => ({
    opacity: 1,
    transition: { ...dsFastTransition, delay: Math.min(index, 3) * 0.025 },
  }),
}
