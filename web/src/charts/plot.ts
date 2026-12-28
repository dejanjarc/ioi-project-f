import { axisBottom, axisLeft, group, line, scaleBand, scaleLinear, select } from 'd3'
import { date, number, t } from '../i18n.ts'
import type { tooltip } from '../ui.ts'
import type { Observation, Resolution } from './series.ts'

export type Annotations = Record<string, { label: string; note: string; maintenance: boolean }>

interface PlotOptions {
  rows: Observation[]
  mode: Resolution
  domain: [number, number]
  color: string
  tip: ReturnType<typeof tooltip>
  annotations?: Annotations
  canDrill: (row: Observation) => boolean
  onDrill: (row: Observation) => void
}

export function period(key: string, mode: Resolution) {
  if (mode === 'month') return date(key, { month: 'long', year: 'numeric' })
  if (mode === 'day') return date(key, { day: 'numeric', month: 'long', year: 'numeric' })
  return `${date(key, { hour: '2-digit', minute: '2-digit' })} UTC${key.slice(-6)}`
}

export function dailyTotalUnavailable(row?: Observation) {
  if (!row || row.value !== null) return
  const { observed, expected } = row
  if (observed === null || expected === null || observed >= expected) return
  return t('chart.dailyTotalUnavailable', { observed, expected })
}

/** Draw just the visible period. The caller owns the scale bounds and drill-down behavior. */
export function drawPlot(plot: HTMLElement, options: PlotOptions) {
  const { rows, mode, domain, color, tip, annotations, canDrill, onDrill } = options
  const width = plot.clientWidth
  if (!width) return
  const hourly = mode === 'hour'
  const monthly = mode === 'month'
  const unit = monthly ? 'GWh' : hourly ? 'MW' : 'MWh'
  const axisTitle = t(monthly ? 'chart.monthly' : hourly ? 'chart.hourly' : 'chart.daily')
  const height = 284
  const left = width < 500 ? 58 : 68
  const bottom = height - 34
  const right = width - 10
  plot.replaceChildren()

  const svg = select(plot)
    .append('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('aria-label', axisTitle)
  svg.append('text').attr('x', 0).attr('y', 15).attr('class', 'axis-title').text(axisTitle)
  // Use fixed local clock slots. The two autumn 02:00 readings share a slot,
  // with separate point positions, hit targets and offset-bearing tooltips.
  const slot = (key: string) => (hourly ? Number(key.slice(11, 13)) : Number(key.slice(-2)))
  const slots = Array.from({ length: hourly ? 24 : monthly ? 12 : 31 }, (_, i) => (hourly ? i : i + 1))
  const x = scaleBand<number>()
    .domain(slots)
    .range([left, right])
    .padding(monthly ? 0.24 : 0.12)
  const positions = group(
    rows.map((d) => d.key),
    slot,
  )
  const stepWidth = (key: string) => x.step() / (positions.get(slot(key))?.length ?? 1)
  const center = (key: string) => {
    const index = slot(key)
    const order = positions.get(index)?.indexOf(key) ?? 0
    return (x(index) ?? 0) + x.bandwidth() / 2 - x.step() / 2 + (order + 0.5) * stepWidth(key)
  }

  const y = scaleLinear().domain(domain).nice(5).range([bottom, 40])
  const step = Math.ceil(slots.length / ((right - left) / (monthly ? 37 : 42)))
  const lastDay = Number(rows.at(-1)?.key.slice(-2))
  const xticks = slots.filter((n, i) => i % step === 0 && (hourly || monthly || n <= lastDay))
  const tick = (n: number) =>
    monthly
      ? date(rows[n - 1].key, { month: 'short' })
      : hourly
        ? `${String(n).padStart(2, '0')}:00`
        : String(n)
  svg
    .append('g')
    .attr('class', 'grid')
    .attr('transform', `translate(${left},0)`)
    .call(
      axisLeft(y)
        .tickValues(y.ticks(5).filter((value) => Number.isInteger(value * 10)))
        .tickFormat((v) => number(+v))
        .tickSize(left - right)
        .tickPadding(9),
    )
  svg
    .append('g')
    .attr('transform', `translate(0,${bottom})`)
    .call(axisBottom(x).tickValues(xticks).tickFormat(tick).tickSize(0).tickPadding(10))
  svg
    .append('line')
    .attr('class', 'baseline')
    .attr('x1', left)
    .attr('x2', right)
    .attr('y1', y(0))
    .attr('y2', y(0))
  if (hourly) {
    svg
      .append('path')
      .datum(rows)
      .attr('class', 'series-line')
      .attr('stroke', color)
      .attr(
        'd',
        line<Observation>()
          .defined((d) => d.value !== null)
          .x((d) => center(d.key))
          .y((d) => y(Number(d.value))),
      )
  }

  const groups = svg
    .selectAll<SVGGElement, Observation>('g.datum')
    .data(rows)
    .join('g')
    .attr('class', 'datum')
    .attr('data-key', (d) => d.key)
    .attr('tabindex', 0)
    .attr('role', (d) => (canDrill(d) ? 'button' : 'img'))
    .attr('transform', (d) => `translate(${center(d.key)},0)`)

  function details(d: Observation) {
    const unavailable = mode === 'day' ? dailyTotalUnavailable(d) : undefined
    const value = d.value === null ? unavailable ?? t('chart.missing') : `${number(d.value)} ${unit}`
    const lines = [period(d.key, mode), value]
    if (!unavailable && d.observed !== d.expected) {
      lines.push(
        t('chart.partial'),
        t('chart.coverage', { observed: d.observed ?? '', expected: d.expected ?? '' }),
      )
    }
    const event = annotations?.[d.key]
    if (event) lines.push(event.note)
    return lines
  }

  function drillDown(row: Observation) {
    if (canDrill(row)) onDrill(row)
  }

  groups.each(function (d) {
    const g = select(this)
    if (d.value === null) {
      g.append('text')
        .attr('class', 'missing')
        .attr('y', bottom - 8)
        .attr('text-anchor', 'middle')
        .text('×')
    } else if (hourly) {
      g.append('circle').attr('cy', y(d.value)).attr('r', 3.3).attr('fill', color)
    } else {
      g.append('rect')
        .attr('class', 'bar')
        .classed('maintenance', !!annotations?.[d.key]?.maintenance)
        .attr('x', -x.bandwidth() / 2)
        .attr('width', x.bandwidth())
        .attr('y', Math.min(y(d.value), y(0)))
        .attr('height', Math.abs(y(d.value) - y(0)))
        .attr('rx', Math.min(4, x.bandwidth() / 6))
        .attr('fill', color)
      const event = annotations?.[d.key]
      const annotation = event ? event.label : d.value < 0 ? number(d.value) : ''
      if (annotation || d.expected !== d.observed) {
        g.append('text')
          .attr('class', 'annotation')
          .attr('text-anchor', monthly ? 'middle' : 'end')
          .attr('y', Math.min(y(d.value), y(0)) - 10)
          .text(annotation || '*')
      }
    }
    g.append('rect')
      .attr('class', 'hit')
      .attr('x', -stepWidth(d.key) / 2)
      .attr('y', 25)
      .attr('height', height - 25)
      .attr('width', stepWidth(d.key))
      .attr('rx', 4)
  })

  groups
    .attr('aria-label', (d) => details(d).join(', '))
    .on('pointerenter focus', function (event, d) {
      const box = this.getBoundingClientRect()
      const [title, ...lines] = details(d)
      tip.show(
        'clientX' in event ? event.clientX : box.left,
        'clientY' in event ? event.clientY : box.top + 70,
        title,
        ...lines,
      )
    })
    .on('pointerleave blur', tip.hide)
    .on('click', (_, d) => drillDown(d))
    .on('keydown', (event, d) => {
      if (['Enter', ' '].includes(event.key)) {
        event.preventDefault()
        drillDown(d)
      }
    })
}
