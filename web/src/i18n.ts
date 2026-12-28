import type dictionary from '../../data/localization.json'

export type Language = 'en' | 'sl'
export let language: Language = 'en'
try {
  if (localStorage.getItem('language') === 'sl') language = 'sl'
} catch {}
let messages: typeof dictionary
let numberFormat: Intl.NumberFormat
const dates = new Map<string, Intl.DateTimeFormat>()

export function setLanguage(next: Language) {
  language = next
  document.documentElement.lang = next
  document.title = t('ui.title')
  dates.clear()
  numberFormat = new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  try {
    localStorage.setItem('language', next)
  } catch {}
}

export async function init() {
  const response = await fetch(new URL('../../data/localization.json', import.meta.url))
  messages = await response.json()
  setLanguage(language)
}

function locale() {
  return language === 'en' ? 'en-GB' : 'sl-SI'
}

export function t(path: string, values: Record<string, string | number> = {}, fallback = path) {
  function find(lang: Language) {
    let value: unknown = messages[lang]
    for (const key of path.split('.')) value = (value as Record<string, unknown>)?.[key]
    return typeof value === 'string' ? value : undefined
  }
  return (find(language) ?? find('en') ?? fallback).replace(/\{(\w+)\}/g, (_, key) =>
    String(values[key]),
  )
}

export function number(value: number) {
  return numberFormat.format(value)
}

/** Keep calendar dates at local noon and use explicit offsets for hourly samples. */
export function date(key: string, options: Intl.DateTimeFormatOptions) {
  if (language === 'sl') {
    if (options.dateStyle) options = { day: 'numeric', month: 'short', year: 'numeric' }
    else if (options.month === 'long') options = { ...options, month: 'short' }
  }
  const id = JSON.stringify(options)
  if (!dates.has(id))
    dates.set(id, new Intl.DateTimeFormat(locale(), { ...options, timeZone: 'Europe/Ljubljana' }))
  const instant = key.includes('T') ? key : `${key + (key.length === 7 ? '-01' : '')}T12:00:00Z`
  return dates.get(id)?.format(new Date(instant)) ?? ''
}
