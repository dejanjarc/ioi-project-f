import type { Section } from '../../app/sections.ts'
import { period } from '../../charts/plot.ts'
import type { Series } from '../../charts/series.ts'
import { date, language, number, t } from '../../i18n.ts'
import { button, el, get } from '../../ui.ts'
import { drawProduction } from './chart.ts'
import {
  loadProduction,
  mixPeriods,
  sources,
  sourceIds,
  sourcesFor,
  type MixPeriod,
  type MixScale,
  type SourceId,
} from './data.ts'
import type { GenerationFilter } from '../../state.ts'
import type { MapSection } from '../map/index.ts'
import './national.css'

const label = (source: SourceId) => t(`national.sources.${source}`)

function sourceOptions(short: boolean) {
  const ids = ['', 'hydro', 'thermal', ...sourceIds] as const
  return ids.map((id) => {
    if (!id) return new Option(t('map.allTypes'), id)
    if (id === 'hydro' || id === 'thermal') {
      const source = t(`sources.${id}.name`)
      return new Option(short ? source : t('national.mapOnly', { source }), id)
    }
    return new Option(short ? t(`national.short.${id}`) : label(id), id)
  })
}

/** Match the selected local hour, keeping the offset when the hour repeats. */
function hourIndex(rows: MixPeriod[], preferred: string) {
  const clock = preferred.slice(11, 16)
  const exact = rows.findIndex((row) => row.local.slice(11) === preferred.slice(11))
  if (exact !== -1) return exact
  const next = rows.findIndex((row) => row.local.slice(11, 16) >= clock)
  return next === -1 ? Math.max(0, rows.length - 1) : next
}

export default async function prepareNational(
  map: Promise<MapSection>,
  updateMap: () => void,
): Promise<Section> {
  const [days, { data, state, container, setPeriod }] = await Promise.all([loadProduction(), map])
  const dates = [...days.keys()]
  const years = [...new Set(dates.map((day) => Number(day.slice(0, 4))))]

  const periodCache = new Map<string, MixPeriod[]>()
  const plantSamples = new WeakMap<Series, Map<number, number | null>>()
  const domainCache = new Map<string, [number, number]>()

  function periodsFor(year: number, scale: MixScale, day: string) {
    const key = scale === 'hour' ? day : `${year}/${scale}`
    const cached = periodCache.get(key)
    if (cached) return cached
    const periods = mixPeriods(days, year, scale, day)
    periodCache.set(key, periods)
    return periods
  }

  function samplesFor(series: Series) {
    let samples = plantSamples.get(series)
    if (!samples) {
      samples = new Map()
      for (const dayHours of series.hours.values()) {
        for (const row of dayHours) samples.set(Date.parse(row.key), row.value)
      }
      plantSamples.set(series, samples)
    }
    return samples
  }

  function plantReading(
    samples: ReadonlyMap<number, number | null>,
    row: MixPeriod,
    scale: MixScale,
  ) {
    if (!row.instants.length) return null
    let total = 0
    for (const instant of row.instants) {
      const value = samples.get(instant)
      if (value == null) return null
      total += value
    }
    return total / (scale === 'hour' ? 1 : 1000)
  }

  /** Use the full year, including comparable plant readings that may exceed the country series. */
  function yearDomain(year: number, scale: MixScale, source: SourceId | '') {
    const key = `${year}/${scale}/${source}`
    const cached = domainCache.get(key)
    if (cached) return cached
    const yearDates = dates.filter((day) => day.startsWith(`${year}-`))
    const rows =
      scale === 'hour'
        ? yearDates.flatMap((day) => periodsFor(year, scale, day))
        : periodsFor(year, scale, '')
    let min = 0
    let max = 0
    function include(value: number | null) {
      if (value === null) return
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
    for (const row of rows) include(source ? row.values[source] : row.total)

    if (source && rows.length) {
      for (const plant of data.plants) {
        const categories = sourcesFor(plant)
        if (categories.length !== 1 || categories[0] !== source) continue
        const samples = samplesFor(data.seriesFor(plant.plant_id, year))
        if (!samples.size) continue
        for (const row of rows) include(plantReading(samples, row, scale))
      }
    }

    const domain: [number, number] = [min, max]
    domainCache.set(key, domain)
    return domain
  }

  return {
    years,
    mount(root, _showDialog, signal) {
      let source: SourceId | '' = ''
      let day = dates.at(-1) ?? ''
      let scale: MixScale = 'month'
      let percent = false
      let cursor = 0
      let preferredHour = ''
      let periods: MixPeriod[] = []
      let windowStart = 0
      let rows: MixPeriod[] = []
      let readings: (number | null)[] = []
      let absoluteDomain: [number, number] = [0, 0]
      let year: number
      let renderedLanguage: typeof language | undefined
      let renderedFilter: GenerationFilter | undefined
      let renderedPlant: typeof state.selected
      let moveCursor = (_index: number) => {}

      const heading = el('h2')
      const mobile = matchMedia('(max-width: 899px)')
      const mapSource = el('select', 'map-source')
      get('#filters', container).after(mapSource)
      mapSource.onchange = () => filterSource(mapSource.value as GenerationFilter)
      const sourceField = el('div', 'national-field')
      const sourceLabel = el('label')
      const chartSource = el('select')
      chartSource.id = 'national-chart-source'
      sourceLabel.htmlFor = chartSource.id
      sourceField.append(sourceLabel, chartSource)
      function filterSource(value: GenerationFilter) {
        state.filterGeneration(value)
        updateMap()
        refresh()
      }
      chartSource.addEventListener('change', () =>
        filterSource(chartSource.value as GenerationFilter),
      )
      const card = el('aside', 'national-note')
      const clearPlant = button(
        '',
        () => {
          state.selected = undefined
          updateMap()
          refresh()
          chartSource.focus({ preventScroll: true })
        },
        'text-button',
      )
      const chart = el('div', 'national-chart')
      const overview = el('div', 'mix-overview')
      const title = el('h3')
      const range = el('p', 'national-note')
      const modes = el('div', 'segmented mix-units')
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
      overview.append(title, range, modes, plot)
      const timeline = el('div', 'mix-timeline')
      const controls = el('div', 'national-controls')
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
      controls.append(reading, granularity, reset)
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
      chart.append(overview, timeline, values, note)
      const jump = button('', () => root.scrollIntoView({ block: 'start' }), 'chart-link')
      const back = button('', () => container.parentElement?.scrollIntoView(), 'map-link')
      const content = el('div', 'national-panel-content')
      content.id = 'national-data'
      content.append(sourceField, card, chart)
      const toggle = button(
        '',
        () => {
          root.classList.toggle('collapsed')
          translateToggle()
        },
        'national-toggle',
        'back',
      )
      toggle.setAttribute('aria-controls', content.id)

      function translateToggle() {
        const collapsed = root.classList.contains('collapsed')
        toggle.setAttribute('aria-expanded', String(!collapsed))
        toggle.title = t(collapsed ? 'national.expand' : 'national.collapse')
        toggle.setAttribute('aria-label', toggle.title)
      }

      const header = el('div', 'national-header')
      header.append(heading, back, toggle)
      get('.map-keys', container).append(jump)
      root.append(header, content)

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
                if (mobile.matches) root.scrollIntoView({ block: 'start' })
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
          note.textContent = t('national.noYear', { year })
          return
        }
        slider.setAttribute(
          'aria-valuetext',
          scale === 'hour' ? period(row.local, 'hour') : timeLabel(row),
        )
        selectedTime.textContent = timeLabel(row)
        calendar.value = day
        const selected = source ? row.values[source] : row.total
        currentValue.textContent = measurement(selected, row.total, percent && !!source)
        const current = valueRows.map(({ read }) => read(row))
        const max = Math.max(0, ...current.map((value) => value ?? 0))
        const denominator = percent ? row.total : max
        for (const [i, { fill, value }] of valueRows.entries()) {
          fill.style.width = denominator ? `${(100 * (current[i] ?? 0)) / denominator}%` : '0%'
          value.textContent = measurement(current[i], row.total, percent)
        }
        note.textContent =
          row.observed < row.expected
            ? t('national.coverage', { observed: row.observed, expected: row.expected })
            : ''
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
          percent ? [] : readings,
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
        yearDays = dates.filter((value) => Number(value.slice(0, 4)) === year)
        if (yearDays.length && !yearDays.includes(day)) day = yearDays.at(-1) ?? ''
        periods = yearDays.length ? periodsFor(year, scale, day) : []
        const selected =
          scale === 'hour'
            ? hourIndex(periods, preferredHour)
            : periods.findIndex((row) => day.startsWith(row.key))
        const end =
          scale === 'day'
            ? Math.min(periods.length, 90 * (Math.floor(Math.max(0, selected) / 90) + 1))
            : periods.length
        windowStart = scale === 'day' ? Math.max(0, end - 90) : 0
        rows = periods.slice(windowStart, end)
        cursor = Math.max(0, Math.min(rows.length - 1, selected - windowStart))
        const site = state.selected
        renderedLanguage = language
        renderedFilter = state.filter
        renderedPlant = site
        const categories = site ? sourcesFor(site) : []
        source = state.generation || (categories.length === 1 ? categories[0] : '')
        const series = site && data.seriesFor(site.plant_id, year)
        const samples =
          series && categories.length === 1 && categories[0] === source
            ? samplesFor(series)
            : undefined
        readings = samples?.size ? rows.map((row) => plantReading(samples, row, scale)) : []
        absoluteDomain = yearDomain(year, scale, source)
        // Keep the unit fixed across the year too.
        const peak = source ? Math.max(-absoluteDomain[0], absoluteDomain[1]) : 0
        energyFactor = scale !== 'hour' && peak > 0 && peak < 1 ? 1000 : 1
        const comparison = source && readings.some((value) => value !== null)
        const countryTitle = source
          ? t('national.sourceTitle', { source: label(source) })
          : t(`national.mix.${scale}`)
        title.textContent =
          comparison && site && !percent
            ? t('national.comparison', { plant: site.name, scope: countryTitle })
            : countryTitle
        heading.textContent = t('national.heading')
        translateToggle()
        sourceLabel.textContent = t('national.scope')
        clearPlant.textContent = t('national.clearPlant')
        jump.textContent = `${t('national.chartLink')} ↓`
        back.textContent = `${t('national.back')} ↑`
        chartSource.replaceChildren(...sourceOptions(false))
        chartSource.value = state.filter
        mapSource.setAttribute('aria-label', t('map.filters'))
        mapSource.replaceChildren(...sourceOptions(true))
        mapSource.value = state.filter
        for (const [step, key] of [
          [previous, 'previous'],
          [next, 'next'],
        ] as const) {
          step.title = t(`chart.${key}`)
          step.setAttribute('aria-label', step.title)
        }
        card.replaceChildren()
        if (site) {
          card.append(el('strong', '', site.name), ` · ${t(`sources.${site.source_type}.name`)}`)
          if (site.capacity_mw !== null)
            card.append(` · ${t('national.capacity')}: ${number(site.capacity_mw)} MW`)
          if (!comparison) {
            const key =
              site.source_type === 'wind'
                ? 'noWindHour'
                : series?.hours.size
                  ? 'noDay'
                  : 'noPlantHour'
            card.append(el('p', '', t(`national.${key}`)))
          }
          card.append(clearPlant)
        }
        calendar.min = yearDays[0] ?? ''
        calendar.max = yearDays.at(-1) ?? ''
        dayText.textContent = t('national.date')
        dayLabel.hidden = scale === 'month'
        granularity.setAttribute('aria-label', t('national.scale'))
        granularity.replaceChildren(
          ...(['hour', 'day', 'month'] as const).map(
            (key) => new Option(t(`resolution.${key}`), key),
          ),
        )
        granularity.value = scale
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
        overview.hidden = timeline.hidden = !rows.length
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
        if (comparison && site && !percent) {
          valueRows.push(valueRow(site.name, 'var(--ink)', () => readings[cursor]))
        }
        values.replaceChildren(...valueRows.map(({ node }) => node))
        readout()
        draw()
      }

      const resize = new ResizeObserver(draw)
      resize.observe(plot)
      signal.addEventListener('abort', () => resize.disconnect(), { once: true })
      return (nextYear) => {
        if (
          year === nextYear &&
          renderedLanguage === language &&
          renderedFilter === state.filter &&
          renderedPlant === state.selected
        )
          return
        year = nextYear
        refresh()
      }
    },
  }
}
