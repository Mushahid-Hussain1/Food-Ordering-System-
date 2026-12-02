import { motion, useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'

interface FoodSectionRevealProps {
  children: ReactNode
  className?: string
  delay?: number
}

/** Fades and lifts a section in the first time it scrolls into view. */
export default function FoodSectionReveal({ children, className = '', delay = 0 }: FoodSectionRevealProps) {
  const reduce = useReducedMotion()
  return (
    <motion.section
      className={className}
      initial={reduce ? false : { opacity: 0, y: 36 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.section>
  )
}
