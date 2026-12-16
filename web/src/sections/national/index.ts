import type { Section } from '../../app/sections.ts'
import { period } from '../../charts/plot.ts'
import { date, number, t } from '../../i18n.ts'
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

export default async function prepareNational(
  map: Promise<MapSection>,
  updateMap: () => void,
): Promise<Section> {
  const [days, { data, state, container }] = await Promise.all([loadProduction(), map])
  const dates = [...days.keys()]
  const years = [...new Set(dates.map((day) => Number(day.slice(0, 4))))]

  return {
    years,
    mount(root, _showDialog, signal) {
      let source: SourceId | '' = ''
      let day = dates.at(-1) ?? ''
      let scale: MixScale = 'day'
      let percent = false
      let cursor = 0
      let hour = 0
      let rows: MixPeriod[] = []
      let readings: (number | null)[] = []
      let year: number
      let moveCursor = (_index: number) => {}

      const heading = el('h2')
      const filters = get('#filters', container)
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
      const plot = el('div')
      overview.append(title, range, modes, plot)
      const timeline = el('div', 'mix-timeline')
      const controls = el('div', 'national-controls')
      const selectedTime = el('strong', 'national-time')
      const granularity = el('select', 'mix-scale')
      const reset = button(
        '',
        () => {
          day = yearDays.at(-1) ?? ''
          hour = (days.get(day)?.length ?? 1) - 1
          refresh()
        },
        'mix-reset',
        'reset',
      )
      controls.append(selectedTime, granularity, reset)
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
      timeline.append(controls, slider, ticks, dayLabel)
      const values = el('ul', 'national-values')
      const note = el('p', 'national-note')
      chart.append(overview, timeline, values, note)
      const jump = button('', () => root.scrollIntoView({ block: 'start' }), 'chart-link')
      const back = button('', () => filters.scrollIntoView({ block: 'start' }), 'map-link')
      container.append(jump)
      root.append(heading, sourceField, card, chart, back)

      let yearDays: string[] = []
      calendar.addEventListener('change', () => {
        const next = days.get(calendar.value)
        if (next?.length && yearDays.includes(calendar.value)) {
          const old = days.get(day)?.[hour]?.local
          const clock = old?.slice(11, 16)
          const offset = old?.slice(-6)
          const exact = next.findIndex(
            ({ local }) => local.slice(11, 16) === clock && local.slice(-6) === offset,
          )
          const sameClock = next.findIndex(({ local }) => local.slice(11, 16) === clock)
          hour = exact >= 0 ? exact : sameClock >= 0 ? sameClock : Math.min(hour, next.length - 1)
          day = calendar.value
        }
        refresh()
      })
      granularity.addEventListener('change', () => {
        scale = granularity.value as MixScale
        refresh()
      })
      slider.addEventListener('input', () => inspect(slider.valueAsNumber))

      const unit = () => (scale === 'hour' ? 'MW' : 'GWh')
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

      function readout() {
        slider.value = String(cursor)
        const row = rows[cursor]
        if (!row) {
          values.replaceChildren()
          selectedTime.textContent = ''
          note.textContent = t('national.noYear', { year })
          return
        }
        slider.setAttribute(
          'aria-valuetext',
          scale === 'hour' ? period(row.local, 'hour') : timeLabel(row),
        )
        selectedTime.textContent = timeLabel(row)
        calendar.value = day
        const site = state.selected
        const entries: { name: string; value: number | null; color: string; id?: SourceId }[] =
          source
            ? [{ name: label(source), value: row.values[source], color: sources[source] }]
            : sourceIds.map((id) => ({
                name: t(`national.short.${id}`),
                value: row.values[id],
                color: sources[id],
                id,
              }))
        if (source && site && !percent && readings.some((value) => value !== null)) {
          entries.push({ name: site.name, value: readings[cursor], color: 'var(--ink)' })
        }
        const max = Math.max(0, ...entries.map(({ value }) => value ?? 0))
        values.replaceChildren(
          ...entries.map(({ name, value, color, id }) => {
            const li = el('li')
            const label = id
              ? button(
                  '',
                  () => {
                    filterSource(id)
                    chartSource.focus({ preventScroll: true })
                  },
                  'mix-source',
                )
              : el('span', 'mix-source')
            const swatch = el('span', 'national-swatch')
            swatch.style.backgroundColor = color
            label.append(swatch, name)
            const bar = el('span', 'mix-bar')
            const fill = el('span')
            bar.append(fill)
            bar.setAttribute('aria-hidden', 'true')
            const shown = percent
              ? value !== null && row.total
                ? (100 * value) / row.total
                : null
              : value
            const ratio = percent ? (shown ?? 0) : max ? (100 * (value ?? 0)) / max : 0
            fill.style.width = `${ratio}%`
            fill.style.backgroundColor = color
            const digits = shown !== null && shown > 0 && shown < 0.1 ? 3 : 1
            li.append(
              label,
              bar,
              el(
                'strong',
                '',
                shown === null
                  ? '—'
                  : `${number(shown, { maximumFractionDigits: digits })} ${percent ? '%' : unit()}`,
              ),
            )
            return li
          }),
        )
        note.textContent =
          row.observed < row.expected
            ? t('national.coverage', { observed: row.observed, expected: row.expected })
            : ''
      }

      function inspect(i: number) {
        if (cursor === i || !rows[i]) return
        cursor = i
        if (scale === 'hour') hour = i
        else day = rows[i].local
        moveCursor(i)
        readout()
      }

      function draw() {
        moveCursor = drawProduction(
          plot,
          rows,
          source,
          percent ? [] : readings,
          percent,
          (row) => timeLabel(row, true),
          cursor,
          inspect,
          filterSource,
        )
      }

      function refresh() {
        yearDays = dates.filter((value) => Number(value.slice(0, 4)) === year)
        if (yearDays.length && !yearDays.includes(day)) day = yearDays.at(-1) ?? ''
        const periods = yearDays.length ? mixPeriods(days, year, scale, day) : []
        const selected =
          scale === 'hour' ? hour : periods.findIndex((row) => day.startsWith(row.key))
        const end =
          scale === 'day'
            ? Math.min(periods.length, 90 * (Math.floor(Math.max(0, selected) / 90) + 1))
            : periods.length
        const start = scale === 'day' ? Math.max(0, end - 90) : 0
        rows = periods.slice(start, end)
        cursor = Math.max(0, Math.min(rows.length - 1, selected - start))
        const site = state.selected
        const categories = site ? sourcesFor(site) : []
        source = state.generation || (categories.length === 1 ? categories[0] : '')
        const series = site && data.seriesFor(site.plant_id, year)
        const samples = new Map(
          Array.from(series?.hours.values() ?? [])
            .flat()
            .map((row) => [Date.parse(row.key), row.value]),
        )
        readings = rows.map((row) => {
          if (categories.length !== 1 || categories[0] !== source || !row.instants.length)
            return null
          const values = row.instants.map((instant) => samples.get(instant))
          if (!values.every((value): value is number => value != null)) return null
          return values.reduce((a, b) => a + b, 0) / (scale === 'hour' ? 1 : 1000)
        })
        const comparison = source && readings.some((value) => value !== null)
        const countryTitle = source
          ? t('national.sourceTitle', { source: label(source) })
          : t(`national.mix.${scale}`)
        title.textContent =
          comparison && site && !percent
            ? t('national.comparison', { plant: site.name, scope: countryTitle })
            : countryTitle
        heading.textContent = t('national.heading')
        sourceLabel.textContent = t('national.scope')
        clearPlant.textContent = t('national.clearPlant')
        jump.textContent = `${t('national.heading')} ↓`
        back.textContent = `${t('national.back')} ↑`
        const ids = ['', 'hydro', 'thermal', ...sourceIds] as const
        chartSource.replaceChildren(
          ...ids.map((id) => {
            const name =
              id === 'hydro' || id === 'thermal'
                ? t(`sources.${id}.name`)
                : id
                  ? label(id)
                  : t('map.allTypes')
            return new Option(name, id)
          }),
        )
        chartSource.value = state.filter
        card.replaceChildren()
        if (site) {
          card.append(el('strong', '', site.name), ` · ${t(`sources.${site.source_type}.name`)}`)
          if (site.capacity_mw !== null)
            card.append(
              ` · ${t('national.capacity')}: ${number(site.capacity_mw, { maximumFractionDigits: 3 })} MW`,
            )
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
