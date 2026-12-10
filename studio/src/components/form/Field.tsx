import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface Props {
  label: string
  className?: string
  children: ReactNode
}

export function Field({ label, className, children }: Props) {
  return (
    <label className={cn('grid gap-1.5', className)}>
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}
