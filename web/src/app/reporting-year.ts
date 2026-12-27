import { t } from '../i18n.ts'
import { el } from '../ui.ts'

export interface ReportingYears {
  available: readonly number[]
  current(): number
  select(year: number): Promise<void>
}

export function yearPicker(years: ReportingYears, signal: AbortSignal) {
  const field = el('div', 'reporting-year')
  const label = el('label')
  const title = el('span')
  const select = el('select')
  select.append(...years.available.map((year) => new Option(String(year))))
  select.disabled = years.available.length < 2
  label.append(title, select)
  const status = el('span', 'reporting-status')
  status.role = 'status'
  field.append(label, status)
  let request = 0
  let message: 'loading' | 'error' | undefined

  function update() {
    title.textContent = t('ui.year')
    if (message !== 'loading') select.value = String(years.current())
    status.textContent = message ? t(`ui.${message}`) : ''
  }

  select.addEventListener(
    'change',
    async () => {
      const pending = ++request
      message = 'loading'
      update()
      try {
        await years.select(Number(select.value))
        if (pending !== request || signal.aborted) return
        message = undefined
      } catch (error) {
        if (pending !== request || signal.aborted) return
        console.error(error)
        message = 'error'
      }
      update()
    },
    { signal },
  )
  update()
  return { field, update }
}
