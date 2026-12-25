import type { Section } from '../../app/sections.ts'
import { yearPicker, type ReportingYears } from '../../app/reporting-year.ts'
import { period } from '../../charts/plot.ts'
import { desktop } from '../../app/layout.ts'
import { panelControls, label } from './controls.ts'
import { timelineFor } from './timeline.ts'
import { date, number, t } from '../../i18n.ts'
import { button, el } from '../../ui.ts'
import { loadMonthlyOil, loadProduction, productionYears } from './assets.ts'
import { drawProduction } from './chart.ts'
import {
  type Hour,
  sources,
  sourceIds,
  type MixPeriod,
  type MixScale,
  type SourceId,
} from './data.ts'
import type { GenerationFilter } from '../../state.ts'
import type { MapSection } from '../map/index.ts'
import './national.css'

export default async function prepareNational(
  map: Promise<MapSection>,
  updateMap: () => void,
  reportingYears: () => ReportingYears,
): Promise<Section & { loadYear(year: number): Promise<void> }> {
  const [monthlyOil, { state, container, setPeriod }] = await Promise.all([
    loadMonthlyOil().catch((error) => {
      console.warn('Monthly oil data unavailable', error)
      return new Map<string, number | null>()
    }),
    map,
  ])
  const days = new Map<string, Hour[]>()
  const datesByYear = new Map<number, string[]>()
  const failed = new Set<number>()
  const selectPeriod = timelineFor(days, monthlyOil)
  const domains = new Map<string, [number, number]>()

  function yearDomain(year: number, scale: MixScale, source: SourceId | '', yearDays: string[]) {
    if (!yearDays.length) return [0, 0] as [number, number]
    const key = `${year}/${scale}/${source}`
    const cached = domains.get(key)
    if (cached) return cached
    const days = scale === 'hour' ? yearDays : yearDays.slice(0, 1)
    let min = 0
    let max = 0
    for (const day of days) {
      for (const row of selectPeriod(year, scale, day, '').periods) {
        if (source) {
          min = Math.min(min, row.values[source] ?? 0)
          max = Math.max(max, row.values[source] ?? 0)
        } else if (row.total !== null) {
          // Signed stacked areas extend independently above and below zero.
          const negative = sourceIds.reduce((sum, id) => sum + Math.min(0, row.values[id] ?? 0), 0)
          min = Math.min(min, negative)
          max = Math.max(max, row.total - negative)
        }
      }
    }
    const domain: [number, number] = [min, max]
    domains.set(key, domain)
    return domain
  }

  return {
    years: productionYears,
    async loadYear(year) {
      if (datesByYear.has(year)) return
      try {
        const records = await loadProduction(year)
        const dates = [...records.keys()].filter((day) => day.startsWith(`${year}-`))
        if (dates.length !== records.size) throw new Error(`Unexpected reporting year in ${year} data`)
        for (const [day, rows] of records) days.set(day, rows)
        datesByYear.set(year, dates)
        failed.delete(year)
      } catch (error) {
        failed.add(year)
        console.warn('National data unavailable', error)
      }
    },
    mount(root, _showDialog, signal) {
      let source: SourceId | '' = ''
      let day = ''
      let scale: MixScale = 'month'
      let percent = false
      let cursor = 0
      let preferredHour = ''
      let periods: MixPeriod[] = []
      let windowStart = 0
      let rows: MixPeriod[] = []
      let absoluteDomain: [number, number] = [0, 0]
      let year: number
      let moveCursor = (_index: number) => {}

      function filterSource(value: GenerationFilter) {
        state.filterGeneration(value)
        updateMap()
        refresh()
      }
      const chart = el('div', 'national-chart')
      const overview = el('div', 'mix-overview')
      const title = el('h3')
      const range = el('p', 'national-note')
      const modes = el('wa-button-group', 'mix-units')
      const percentage = button('%', () => {
        percent = true
        refresh()
      })
      const amount = button('', () => {
        percent = false
        refresh()
      })
      modes.append(percentage, amount)
      const plot = el('div', 'mix-plot')
      const credit = el('p', 'national-note mix-credit')
      overview.append(title, range, modes, plot, credit)
      const timeline = el('div', 'mix-timeline')
      const controls = el('div', 'national-controls')
      const reportingYear = yearPicker(reportingYears(), signal)
      const selectedTime = el('strong', 'national-time')
      const currentValue = el('span', 'mix-current')
      const granularity = el('select', 'mix-scale')
      const reset = button(
        '',
        () => {
          day = yearDays.at(-1) ?? ''
          preferredHour = days.get(day)?.at(-1)?.local ?? ''
          refresh()
        },
        'mix-reset',
        'reset',
      )
      const reading = el('div', 'mix-reading')
      reading.append(selectedTime, currentValue)
      const periodControls = el('div', 'mix-period-controls')
      periodControls.append(reportingYear.field, granularity, reset)
      controls.append(reading, periodControls)
      const slider = el('input')
      slider.type = 'range'
      slider.min = '0'
      slider.step = '1'
      slider.className = 'mix-slider'
      const ticks = el('div', 'mix-ticks')
      ticks.setAttribute('aria-hidden', 'true')
      const dayLabel = el('label', 'mix-date')
      const dayText = el('span')
      const calendar = el('input')
      calendar.type = 'date'
      dayLabel.append(dayText, calendar)
      const track = el('div', 'mix-track')
      const previous = button('', () => step(-1), 'mix-step', 'back')
      const next = button('', () => step(1), 'mix-step', 'arrow')
      track.append(previous, slider, next)
      timeline.append(controls, track, ticks, dayLabel)
      const values = el('ul', 'national-values')
      const note = el('p', 'national-note')
      chart.append(overview, note, timeline, values)
      const { update, chartSource } = panelControls(root, container, chart, filterSource)
      let yearDays: string[] = []
      calendar.addEventListener('change', () => {
        if (yearDays.includes(calendar.value)) day = calendar.value
        refresh()
      })
      granularity.addEventListener('change', () => {
        scale = granularity.value as MixScale
        refresh()
      })
      slider.addEventListener('input', () => inspect(slider.valueAsNumber))

      let energyFactor = 1
      const unit = () => (scale === 'hour' ? 'MW' : energyFactor === 1000 ? 'MWh' : 'GWh')

      function measurement(value: number | null, total: number | null, share: boolean) {
        if (value === null || (share && !total)) return '—'
        if (share && total) return `${number((100 * value) / total)} %`
        return `${number(value * energyFactor)} ${unit()}`
      }

      function timeLabel(row: MixPeriod, short = false) {
        if (scale === 'hour' && short) return row.local.slice(11, 16)
        const dateLabel = date(
          row.key.slice(0, scale === 'month' ? 7 : 10),
          scale === 'month'
            ? { month: short ? 'short' : 'long', year: short ? undefined : 'numeric' }
            : short
              ? { month: 'short', day: 'numeric' }
              : { dateStyle: 'long' },
        )
        return scale === 'hour' ? `${dateLabel} · ${period(row.local, 'hour')}` : dateLabel
      }

      function valueRow(
        name: string,
        color: string,
        read: (row: MixPeriod) => number | null,
        id?: SourceId,
      ) {
        const node = el('li')
        const caption = id
          ? button(
              '',
              () => {
                filterSource(id)
                if (!desktop()) root.scrollIntoView({ block: 'start' })
                chartSource.focus({ preventScroll: true })
              },
              'mix-source',
            )
          : el('span', 'mix-source')
        const swatch = el('span', 'national-swatch')
        swatch.style.backgroundColor = color
        caption.append(swatch, name)
        const bar = el('span', 'mix-bar')
        const fill = el('span')
        bar.append(fill)
        bar.setAttribute('aria-hidden', 'true')
        fill.style.backgroundColor = color
        const value = el('strong')
        node.append(caption, bar, value)
        return { node, fill, value, read }
      }

      let valueRows: ReturnType<typeof valueRow>[] = []

      function readout() {
        const index = windowStart + cursor
        previous.disabled = index === 0
        next.disabled = index >= periods.length - 1
        slider.value = String(cursor)
        const row = rows[cursor]
        setPeriod(row ? { scale, key: row.key } : undefined)
        if (!row) {
          selectedTime.textContent = currentValue.textContent = ''
          note.textContent = failed.has(year) ? t('national.unavailable') : t('national.noYear', { year })
          return
        }
        slider.setAttribute(
          'aria-valuetext',
          scale === 'hour' ? period(row.local, 'hour') : timeLabel(row),
        )
        selectedTime.textContent = timeLabel(row)
        calendar.value = day
        const selected = source ? row.values[source] : row.total
        const shareTotal = row.observed === row.expected ? row.total : null
        currentValue.textContent = percent && !source && shareTotal === null
          ? '—'
          : measurement(selected, shareTotal, percent && !!source)
        if (!percent && !source && row.total !== null && shareTotal === null) {
          currentValue.textContent += ` · ${t('national.partialMix')}`
        }
        const current = valueRows.map(({ read }) => read(row))
        const max = Math.max(0, ...current.map((value) => Math.abs(value ?? 0)))
        const denominator = percent ? shareTotal : max
        for (const [i, { fill, value }] of valueRows.entries()) {
          fill.style.width = denominator ? `${(100 * Math.abs(current[i] ?? 0)) / denominator}%` : '0%'
          value.textContent = measurement(current[i], shareTotal, percent)
        }
        const observed = source ? row.coverage[source] : row.observed
        const notes = []
        if (observed < row.expected) {
          notes.push(t('national.coverage'))
        }
        if (percent && shareTotal === null) notes.push(t('national.noShare'))
        if (!source || source === 'nafta') {
          if (row.reportedOil) notes.push(t('national.oilMonthly'))
          else if (row.estimatedOil) notes.push(t('national.oilEstimate'))
        }
        note.textContent = notes.join(' ')
      }

      function inspect(i: number) {
        if (cursor === i || !rows[i]) return
        cursor = i
        if (scale === 'hour') preferredHour = rows[i].local
        else day = rows[i].local
        moveCursor(i)
        readout()
      }

      function step(direction: -1 | 1) {
        const index = cursor + direction
        if (rows[index]) {
          inspect(index)
          return
        }
        const target = periods[windowStart + index]
        if (target && scale === 'day') {
          day = target.local
          refresh()
        }
      }

      function draw() {
        if (!plot.clientWidth) return
        moveCursor = drawProduction(
          plot,
          rows,
          source,
          percent,
          absoluteDomain,
          energyFactor,
          (row) => timeLabel(row, true),
          cursor,
          inspect,
          filterSource,
        )
      }

      function refresh() {
        yearDays = datesByYear.get(year) ?? []
        if (yearDays.length && !yearDays.includes(day)) {
          const target = `${year}${day.slice(4)}`
          const month = target.slice(0, 7)
          day = yearDays.includes(target)
            ? target
            : (yearDays.findLast((value) => value.startsWith(month)) ?? yearDays.at(-1) ?? '')
        }
        const selection = selectPeriod(year, scale, day, preferredHour)
        periods = selection.periods
        windowStart = selection.windowStart
        rows = selection.rows
        cursor = selection.cursor
        const signed = rows.some((row) => sourceIds.some((id) => (row.values[id] ?? 0) < 0))
        percentage.disabled = signed
        percentage.title = signed ? t('national.signed') : ''
        if (signed) percent = false
        source = state.generation
        absoluteDomain = yearDomain(year, scale, source, yearDays)
        const peak = source ? Math.max(-absoluteDomain[0], absoluteDomain[1]) : 0
        energyFactor = scale !== 'hour' && peak > 0 && peak < 1 ? 1000 : 1
        title.textContent = source
          ? t('national.sourceTitle', { source: label(source) })
          : t(`national.mix.${scale}`)
        update(state.filter)
        reportingYear.update()
        for (const [step, key] of [
          [previous, 'previous'],
          [next, 'next'],
        ] as const) {
          step.title = t(`chart.${key}`)
          step.setAttribute('aria-label', step.title)
        }
        calendar.min = yearDays[0] ?? ''
        calendar.max = yearDays.at(-1) ?? ''
        dayText.textContent = t('national.date')
        const hasPeriods = rows.length > 0
        dayLabel.hidden = scale === 'month' || !hasPeriods
        granularity.setAttribute('aria-label', t('national.scale'))
        granularity.replaceChildren(
          ...(['hour', 'day', 'month'] as const).map(
            (key) => new Option(t(`resolution.${key}`), key),
          ),
        )
        granularity.value = scale
        granularity.disabled = reset.disabled = !hasPeriods
        reset.title = t('national.latest')
        reset.setAttribute('aria-label', reset.title)
        slider.setAttribute('aria-label', t(scale === 'hour' ? 'national.hour' : 'national.period'))
        slider.max = String(Math.max(0, rows.length - 1))
        const first = rows[0],
          last = rows.at(-1)
        range.textContent =
          first && last
            ? scale === 'hour'
              ? date(day, { dateStyle: 'long' })
              : `${timeLabel(first, true)} – ${timeLabel(last)} · ${t('national.slovenia')}`
            : ''
        const monthly = scale === 'month'
        ticks.classList.toggle('monthly', monthly)
        const tickRows = monthly
          ? rows
          : first && last
            ? [first, rows[Math.floor((rows.length - 1) / 2)], last]
            : []
        ticks.replaceChildren(
          ...tickRows.map((row) => {
            const text = monthly
              ? date(row.key, { month: 'narrow' }).toUpperCase()
              : timeLabel(row, true)
            return el('span', '', text)
          }),
        )
        modes.setAttribute('aria-label', t('national.units'))
        modes.setAttribute('role', 'group')
        overview.hidden = track.hidden = ticks.hidden = !hasPeriods
        credit.textContent = t('national.sourceCredit')
        percentage.setAttribute('aria-label', t('national.share'))
        amount.textContent = unit()
        percentage.setAttribute('aria-pressed', String(percent))
        amount.setAttribute('aria-pressed', String(!percent))
        const activeSource = source
        valueRows = !rows.length
          ? []
          : activeSource
            ? [
                valueRow(
                  label(activeSource),
                  sources[activeSource],
                  (row) => row.values[activeSource],
                ),
              ]
            : sourceIds.map((id) =>
                valueRow(t(`national.short.${id}`), sources[id], (row) => row.values[id], id),
              )
        values.replaceChildren(...valueRows.map(({ node }) => node))
        readout()
        draw()
      }

      const resize = new ResizeObserver(draw)
      resize.observe(plot)
      signal.addEventListener('abort', () => resize.disconnect(), { once: true })
      return (nextYear) => {
        year = nextYear
        refresh()
      }
    },
  }
}
