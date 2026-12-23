import { interpolateRgb, max, min, scaleBand, scaleSequential, select } from 'd3'
import type { Series, Observation } from './series.ts'
import { t, date, number } from '../i18n.ts'
import type { ChartOptions, Comparison } from './model.ts'
import { button, el, type tooltip } from '../ui.ts'

/** Group months within the selected calendar year, including December in winter. */
export function seasons(months: Observation[]) {
  const groups: [string, number[]][] = [
    ['winter', [1, 2, 12]],
    ['spring', [3, 4, 5]],
    ['summer', [6, 7, 8]],
    ['autumn', [9, 10, 11]],
  ]
  return groups.map(([key, ids]) => {
    const values = ids.map((id) => months[id - 1]?.value)
    const value = values.every((v) => v != null) ? values.reduce((sum, v) => sum + v, 0) : null
    const partial = ids.some((id) => months[id - 1]?.observed !== months[id - 1]?.expected)
    return { key, value, partial }
  })
}

/** Keep the selected comparison when the view is translated or resized. */
export function comparison(parent: HTMLElement, { state, color, tip }: ChartOptions) {
  const { series } = state
  parent.classList.add('comparison')
  parent.style.setProperty('--source', color)
  const toolbar = el('div', 'chart-tools')
  const tabs = el('div', 'segmented')
  tabs.role = 'group'
  tabs.setAttribute('aria-label', t('chart.compare'))
  const body = el('div')
  toolbar.append(el('h2', '', t('chart.compare')), tabs)
  parent.replaceChildren(toolbar, body)
  let redraw: () => void

  function choose(mode: Comparison) {
    state.comparison = mode
    tip.hide()
    body.replaceChildren()
    for (const item of tabs.querySelectorAll('button'))
      item.setAttribute('aria-pressed', String(item.dataset.view === mode))
    redraw = renderComparison(body, series, color, tip, mode)
    redraw()
  }

  for (const mode of ['seasons', 'hours'] as const) {
    const tab = button(t(`chart.${mode}`), () => choose(mode))
    tab.dataset.view = mode
    tab.disabled = mode === 'hours' && !series.heat.length
    tabs.append(tab)
  }
  choose(state.comparison)
  return () => redraw()
}

function renderComparison(
  parent: HTMLElement,
  series: Series,
  color: string,
  tip: ReturnType<typeof tooltip>,
  mode: Comparison,
) {
  if (mode === 'seasons') {
    const totals = seasons(series.months)
    const peak = max(totals, (d) => Math.abs(d.value ?? 0)) || 1
    const partial = totals.some((d) => d.partial)
    parent.append(el('h3', '', t('chart.season')))
    for (const d of totals) {
      const row = el('div', 'season')
      const track = el('div', 'track')
      const fill = el('div', 'fill')
      fill.style.width = `${(100 * Math.abs(d.value ?? 0)) / peak}%`
      track.append(fill)
      row.append(
        el('span', '', t(`chart.${d.key}`) + (d.partial ? ' *' : '')),
        track,
        el('strong', '', d.value == null ? t('chart.missing') : `${number(d.value)} GWh`),
      )
      parent.append(row)
    }
    parent.append(el('p', 'muted', t('chart.seasonNote', { year: series.year })))
    if (partial) parent.append(el('p', 'muted', `* ${t('chart.partialSeason')}`))
    if (!series.heat.length) parent.append(el('p', 'muted', t('chart.noHeat')))
    return () => {}
  }

  const plot = el('div', 'plot')
  const low = Math.min(0, min(series.heat, (d) => d.value) ?? 0)
  const peak = Math.max(0, max(series.heat, (d) => d.value) ?? 0)
  const ramp = scaleSequential(interpolateRgb('#eff3f5', color)).domain([low, peak === low ? 1 : peak])
  const legend = el('div', 'legend')
  legend.append(
    el('span', '', t('chart.power')),
    el('span', '', number(low)),
    el('i'),
    el('span', '', number(peak)),
  )
  parent.append(el('h3', '', t('chart.heatmap')), el('p', 'muted', t('chart.heatNote')), plot, legend)
  return () => {
    const width = plot.clientWidth
    plot.replaceChildren()

    const svg = select(plot)
      .append('svg')
      .attr('width', width)
      .attr('height', 286)
      .attr('aria-label', t('chart.heatmap'))
    const x = scaleBand<number>()
      .domain(Array.from({ length: 24 }, (_, i) => i))
      .range([42, width])
      .padding(0.055)
    const month = (m: number, long = false) =>
      date(series.months[m - 1].key, { month: long ? 'long' : 'short' })
    const hour = (h: number) => String(h).padStart(2, '0')
    for (let i = 0; i < 24; i += width < 550 ? 3 : 1)
      svg
        .append('text')
        .attr('x', (x(i) ?? 0) + x.bandwidth() / 2)
        .attr('text-anchor', 'middle')
        .attr('y', 16)
        .text(hour(i))
    for (let i = 1; i <= 12; i++)
      svg
        .append('text')
        .attr('x', 0)
        .attr('y', i * 21 + 19)
        .text(month(i))

    const describe = (d: Series['heat'][number]) => [
      `${month(d.month, true)}, ${hour(d.hour)}:00`,
      d.value === null ? t('chart.missing') : `${number(d.value)} MW`,
      `${t('chart.samples')} ${d.count}`,
    ]

    const cells = svg
      .selectAll<SVGRectElement, Series['heat'][number]>('rect')
      .data(series.heat)
      .join('rect')
      .attr('x', (d) => x(d.hour) ?? 0)
      .attr('y', (d) => d.month * 21 + 5)
      .attr('width', x.bandwidth())
      .attr('height', 19)
      .attr('rx', 2)
      .attr('fill', (d) => (d.value === null ? '#667587' : ramp(d.value)))
      .attr('role', 'img')
      .attr('aria-label', (d) => describe(d).join(', '))
      .attr('tabindex', (_, i) => (i === 0 ? 0 : -1))
      .on('pointerenter pointermove focus', function (_, d) {
        const box = this.getBoundingClientRect()
        const [title, ...lines] = describe(d)
        tip.show(box.left, box.top, title, ...lines)
      })
      .on('pointerleave blur', tip.hide)
    cells.on('keydown', function (event, d) {
      const offset: Record<string, number> = {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -24,
        ArrowDown: 24,
      }
      if (!offset[event.key]) return
      event.preventDefault()
      const next = cells.nodes()[series.heat.indexOf(d) + offset[event.key]]
      if (next) {
        this.tabIndex = -1
        next.tabIndex = 0
        next.focus()
      }
    })
  }
}
