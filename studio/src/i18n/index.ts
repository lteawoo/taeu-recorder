import { useSyncExternalStore } from 'react'
import { en } from './en'
import { ko } from './ko'

export type Language = 'en' | 'ko'
export type MessageKey = keyof typeof en

/** 설정 화면의 선택지. 이름은 각 언어 자신의 말로 적는다 */
export const LANGUAGES: { id: Language; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'ko', label: '한국어' },
]

const STORAGE_KEY = 'studio.language'
const dictionaries: Record<Language, Record<MessageKey, string>> = { en, ko }
const listeners = new Set<() => void>()

function initial(): Language {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === 'en' || stored === 'ko') {
    return stored
  }
  return navigator.language.toLowerCase().startsWith('ko') ? 'ko' : 'en'
}

let current = initial()
document.documentElement.lang = current

export const getLanguage = (): Language => current

export function setLanguage(next: Language) {
  if (next === current) {
    return
  }
  current = next
  localStorage.setItem(STORAGE_KEY, next)
  document.documentElement.lang = next
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 언어가 바뀌면 다시 그리게 한다. App 최상단이 구독하므로 아래 컴포넌트는 t()만 부르면 된다 */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, getLanguage)
}

type Vars = Record<string, string | number>

/** 정한 언어의 문구. AI에게 주는 글처럼 화면 언어와 무관하게 한 언어로 써야 할 때 쓴다 */
export function translate(language: Language, key: MessageKey, vars?: Vars): string {
  const text = dictionaries[language][key]
  return vars ? text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : text
}

/** 지금 화면 언어의 문구. `{name}` 자리는 vars의 값으로 채운다 */
export function t(key: MessageKey, vars?: Vars): string {
  return translate(current, key, vars)
}
