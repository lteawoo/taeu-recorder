export interface ActionHistory {
  draft: string
  past: string[]
  future: string[]
  group?: string
}

export function editStep<T extends ActionHistory>(state: T, draft: string, group?: string): T {
  if (draft === state.draft) return state
  const past = group && group === state.group ? state.past : [...state.past.slice(-39), state.draft]
  return { ...state, past, draft, group, future: [] }
}

export function travel<T extends ActionHistory>(state: T, redo: boolean): T {
  const from = redo ? state.future : state.past
  const draft = from.at(-1)
  if (draft === undefined) return state
  const past = redo ? [...state.past, state.draft] : from.slice(0, -1)
  const future = redo ? from.slice(0, -1) : [...state.future, state.draft]
  return { ...state, past, future, draft, group: undefined }
}
