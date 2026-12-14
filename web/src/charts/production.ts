import { extent } from 'd3'
import { date, t } from '../i18n.ts'
import { button, el } from '../ui.ts'
import type { ChartOptions } from './model.ts'
import { drawPlot, period, type Annotations } from './plot.ts'
import { supported, type Observation, type Resolution } from './series.ts'

interface ProductionOptions extends ChartOptions {
  annotations?: Annotations
  monthlyOnly?: string
  unavailable?: string
  negativeNote?: string
  gapNote?: string
}

/** Keep adjacent periods comparable with one annual domain per unit. */
function domain(rows: Observation[]): [number, number] {
  const [low, high] = extent(rows, (d) => d.value)
  return [Math.min(0, low ?? 0), Math.max(0, high ?? 0) || 1]
}

/** Build resolution controls once per view and redraw the plot on period changes. */
export function production(parent: HTMLElement, options: ProductionOptions) {
  const { state, color, tip, annotations } = options
  const { series } = state
  parent.classList.add('production')
  parent.style.setProperty('--source', color)
  const toolbar = el('div', 'chart-tools')
  const description = el('p', 'muted')
  const plot = el('div', 'plot')
  const notes = el('div', 'notes')
  const timeline = el('div', 'timeline')
  const selectedPeriod = el('strong', 'year')
  const days = Array.from(series.days.values()).flat()
  const hours = Array.from(series.hours.values()).flat()
  const domains = { month: domain(series.months), day: domain(days), hour: domain(hours) }
  parent.replaceChildren(toolbar, description, plot, timeline, notes)

  /** Offer only periods with finer readings and keep the range input focused. */
  function setupTimeline(mode: Resolution) {
    timeline.replaceChildren()
    timeline.hidden = mode === 'month'
    if (mode === 'month') {
      selectedPeriod.textContent = String(series.year)
      return
    }

    const daily = mode === 'day'
    const periods = Array.from(daily ? series.days.keys() : series.hours.keys())
    if (daily && !series.days.has(state.month)) state.setMonth(periods[0])
    if (!daily && !series.hours.has(state.date)) {
      state.date = periods.find((key) => key.startsWith(state.month)) ?? periods[0]
      state.month = state.date.slice(0, 7)
    }

    const input = el('input')
    input.type = 'range'
    input.min = '0'
    input.max = String(periods.length - 1)
    input.value = String(periods.indexOf(daily ? state.month : state.date))
    input.setAttribute('aria-label', t(daily ? 'chart.month' : 'chart.day'))
    const previous = button(
      t('chart.previous'),
      () => {
        input.stepDown()
        update()
      },
      '',
      'back',
    )
    const next = button(
      t('chart.next'),
      () => {
        input.stepUp()
        update()
      },
      '',
      'arrow',
    )

    const track = el('div', 'track-wrap')
    const captions = el('div', 'captions')
    for (const row of series.months) {
      const label = el('span', '', date(row.key, { month: 'short' }))
      const index = periods.findIndex((key) => key.startsWith(row.key))
      if (index < 0) continue
      label.style.left = `${periods.length === 1 ? 50 : (100 * index) / (periods.length - 1)}%`
      captions.append(label)
    }

    const mobileDate = el('output', 'mobile-date')
    track.append(mobileDate, input, captions)

    const updateLabel = () => {
      previous.disabled = input.value === input.min
      next.disabled = input.value === input.max
      const value = period(periods[input.valueAsNumber], daily ? 'month' : 'day')
      input.setAttribute('aria-valuetext', value)
      selectedPeriod.textContent = value
      mobileDate.value = value
    }

    function update() {
      const key = periods[input.valueAsNumber]
      if (daily) state.setMonth(key)
      else {
        state.month = key.slice(0, 7)
        state.date = key
      }
      tip.hide()
      updateLabel()
      updateNotes(mode)
      draw()
    }
    input.oninput = update
    timeline.append(previous, track, next)
    updateLabel()
  }

  function instructions(mode: Resolution) {
    if (mode === 'month') {
      if (supported(series, 'day')) return t('chart.drillMonth')
      return supported(series, 'hour') ? '' : (options.monthlyOnly ?? '')
    }
    if (mode === 'day') return t(supported(series, 'hour') ? 'chart.drillDay' : 'chart.daysOnly')
    return `${t('chart.time')} (Europe/Ljubljana)`
  }

  function change(mode: Resolution, focus = false) {
    if (!supported(series, mode)) return
    state.resolution = mode
    tip.hide()
    const heading = el('h2', '', t(`chart.${mode}Title`))
    const controls = el('div', 'controls')

    const tabs = el('div', 'segmented')
    tabs.role = 'group'
    tabs.setAttribute('aria-label', t('chart.resolution'))
    for (const choice of ['month', 'day', 'hour'] as const) {
      const b = button(t(`resolution.${choice}`), () => change(choice, true))
      b.disabled = !supported(series, choice)
      b.setAttribute('aria-pressed', String(choice === mode))
      tabs.append(b)
    }

    const dates = el('div', 'controls')
    setupTimeline(mode)
    if (mode !== 'month') {
      const previous = mode === 'hour' && supported(series, 'day') ? 'day' : 'month'
      dates.append(button(t('ui.back'), () => change(previous, true), '', 'back'))
    }
    dates.append(selectedPeriod)
    if (mode !== 'month')
      dates.append(button(t('chart.year'), () => change('month', true), 'text-button'))
    controls.append(dates, tabs)
    toolbar.replaceChildren(heading, controls)
    description.textContent = instructions(mode)
    description.hidden = !description.textContent
    updateNotes(mode)
    if (focus)
      tabs.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
    draw()
  }

  function updateNotes(mode: Resolution) {
    notes.replaceChildren()
    const add = (text: string) => notes.append(el('p', '', text))
    const key = mode === 'month' ? String(series.year) : mode === 'day' ? state.month : state.date
    const notesForPeriod = new Set(
      Object.entries(annotations ?? {})
        .filter(([date]) => date.startsWith(key))
        .map(([, event]) => event.note),
    )
    for (const note of notesForPeriod) add(note)

    const coverage = mode === 'month' ? series.months : (series.days.get(state.month) ?? [])
    if (
      options.gapNote &&
      coverage.some((d) => d.observed !== d.expected && (mode !== 'hour' || d.key === state.date))
    ) {
      add(options.gapNote)
    }
    if (options.negativeNote && series.months.some((d) => d.value !== null && d.value < 0))
      add(options.negativeNote)
  }

  function draw() {
    const mode = state.resolution
    const rows =
      mode === 'month'
        ? series.months
        : mode === 'hour'
          ? series.hours.get(state.date)
          : series.days.get(state.month)
    if (!rows?.length) {
      plot.textContent = options.unavailable ?? t('chart.missing')
      return
    }

    drawPlot(plot, {
      rows,
      mode,
      domain: domains[mode],
      color,
      tip,
      annotations,
      canDrill: (row) =>
        mode === 'month'
          ? series.days.has(row.key)
          : mode === 'day' && supported(series, 'hour') && series.hours.has(row.key),
      onDrill(row) {
        if (mode === 'month') state.setMonth(row.key)
        else state.date = row.key
        change(mode === 'month' ? 'day' : 'hour', true)
      },
    })
  }

  change(state.resolution)
  return draw
}
