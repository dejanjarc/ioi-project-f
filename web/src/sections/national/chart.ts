import {
  area,
  axisBottom,
  axisRight,
  curveStep,
  line,
  pointer,
  scaleLinear,
  select,
  stack,
  stackOffsetDiverging,
  stackOffsetNone,
} from 'd3'
import { desktop } from '../../app/layout.ts'
import { number, t } from '../../i18n.ts'
import { sourceIds, sources, type MixPeriod, type SourceId } from './data.ts'

export function drawProduction(
  plot: HTMLElement,
  rows: MixPeriod[],
  source: SourceId | '',
  percent: boolean,
  energyFactor: number,
  tickLabel: (row: MixPeriod) => string,
  cursor: number,
  inspect: (index: number) => void,
  filterSource: (source: SourceId) => void,
) {
  const width = plot.clientWidth
  const height = desktop() ? 152 : 212
  const left = 16
  const right = width - 55
  const bottom = height - 25
  plot.replaceChildren()
  if (!rows.length || right <= left) return () => {}

  const x = scaleLinear()
    .domain([0, Math.max(1, rows.length - 1)])
    .range([left, right])
  const display = (row: MixPeriod, value: number | null) => {
    if (!percent) return value
    return value !== null && row.total ? (100 * value) / row.total : null
  }
  const national = rows.map((row) => display(row, source ? row.values[source] : row.total))
  const values = national.filter((value) => value !== null)
  // Signed stacked areas extend independently above and below zero.
  if (!source && !percent) {
    for (const row of rows) {
      if (row.total === null) continue
      const negative = Object.values(row.values).reduce<number>(
        (sum, v) => sum + Math.min(0, v ?? 0),
        0,
      )
      values.push(negative, row.total - negative)
    }
  }
  const y = scaleLinear()
    .domain(percent ? [0, 100] : [Math.min(0, ...values), Math.max(0, ...values) || 1])
    .nice(5)
    .range([bottom, 10])
  const svg = select(plot)
    .append('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('aria-hidden', true)
  svg
    .append('g')
    .attr('class', 'national-grid')
    .attr('transform', `translate(${right},0)`)
    .call(
      axisRight(y)
        .tickValues(
          y.ticks(4).filter((tick) => Number.isInteger(tick * (percent ? 10 : energyFactor * 10))),
        )
        .tickFormat((tick) => number(percent ? +tick : +tick * energyFactor))
        .tickSize(left - right)
        .tickPadding(5),
    )

  const tickStep = Math.max(1, Math.ceil(rows.length / Math.max(1, (right - left) / 58)))
  const ticks = rows.flatMap((_row, i) => (i % tickStep === 0 ? [i] : []))
  svg
    .append('g')
    .attr('transform', `translate(0,${bottom})`)
    .call(
      axisBottom(x)
        .tickValues(ticks)
        .tickFormat((i) => tickLabel(rows[+i])),
    )

  svg
    .append('rect')
    .attr('x', left)
    .attr('y', 10)
    .attr('width', right - left)
    .attr('height', bottom - 10)
    .attr('fill', 'transparent')

  const curve = line<number | null>()
    .curve(curveStep)
    .defined((value) => value !== null)
    .x((_value, i) => x(i))
    .y((value) => y(Number(value)))
  if (source) {
    svg
      .append('path')
      .attr('class', 'national-line')
      .attr('stroke', sources[source])
      .attr('d', curve(national))
  } else {
    const layers = stack<MixPeriod, SourceId>()
      .keys(sourceIds)
      .offset(y.domain()[0] < 0 ? stackOffsetDiverging : stackOffsetNone)
      .value((row, id) => display(row, row.values[id]) ?? Number.NaN)(rows)
    for (const layer of layers) {
      svg
        .append('path')
        .attr('class', 'mix-layer')
        .attr('data-source', layer.key)
        .attr('fill', sources[layer.key])
        .attr(
          'd',
          area<(typeof layer)[number]>()
            .curve(curveStep)
            .defined(({ data }) => data.total !== null && (!percent || data.total > 0))
            .x((_row, i) => x(i))
            .y0(([low]) => y(low))
            .y1(([_low, high]) => y(high))(layer),
        )
        .on('click', (event: PointerEvent) => {
          if (event.pointerType !== 'touch' && event.pointerType !== 'pen') filterSource(layer.key)
        })
        .append('title')
        .text(t(`national.short.${layer.key}`))
    }
  }

  const partial = rows.flatMap((row, i) =>
    row.observed > 0 && row.observed < row.expected ? [i] : [],
  )
  if (partial.length) {
    svg
      .append('defs')
      .append('pattern')
      .attr('id', 'mix-partial-pattern')
      .attr('patternUnits', 'userSpaceOnUse')
      .attr('width', 4)
      .attr('height', 4)
      .attr('patternTransform', 'rotate(45)')
      .append('path')
      .attr('d', 'M0 0v4')
      .attr('stroke', 'var(--ink)')
      .attr('opacity', 0.35)
    svg
      .append('g')
      .attr('class', 'mix-partial')
      .attr('pointer-events', 'none')
      .selectAll('rect')
      .data(partial)
      .join('rect')
      .attr('x', (i) => x(Math.max(0, i - 0.5)))
      .attr('y', 10)
      .attr('width', (i) => x(Math.min(rows.length - 1, i + 0.5)) - x(Math.max(0, i - 0.5)))
      .attr('height', bottom - 10)
      .attr('fill', 'url(#mix-partial-pattern)')
  }

  const mark = svg.append('g').attr('class', 'national-cursor')
  mark.append('line').attr('y1', 10).attr('y2', bottom)
  const nationalDot = mark
    .append('circle')
    .attr('r', 4)
    .attr('fill', source ? sources[source] : 'var(--ink)')
  function move(i: number) {
    mark.attr('transform', `translate(${x(i)},0)`)
    const value = national[i]
    nationalDot
      .attr('display', value == null ? 'none' : null)
      .attr('cy', value == null ? null : y(value))
  }
  move(cursor)

  function point(event: PointerEvent) {
    const [px, py] = pointer(event, svg.node())
    if (px < left || px > right || py < 10 || py > bottom) return
    inspect(Math.min(rows.length - 1, Math.round(x.invert(px))))
  }
  svg
    .on('pointermove', (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || svg.node()?.hasPointerCapture(event.pointerId))
        point(event)
    })
    .on('pointerdown', function (event: PointerEvent) {
      if (event.pointerType !== 'mouse') this.setPointerCapture(event.pointerId)
      point(event)
    })
  return move
}
