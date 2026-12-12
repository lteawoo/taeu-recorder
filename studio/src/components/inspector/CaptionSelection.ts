import { createContext } from 'react'

export interface CaptionSelection {
  item: number | null
  index: number | null
  cue: number | null
}

export const SelectedCaption = createContext<{
  selection: CaptionSelection | null
  clear: () => void
}>({ selection: null, clear: () => {} })
