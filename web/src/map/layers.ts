import {
  csvParse,
  index,
  max,
  scaleSequentialSqrt,
  interpolateYlOrRd,
  select,
  type GeoProjection,
  type ZoomTransform,
} from 'd3'
import { measurementBasis } from '../sources.ts'
import { numeric, type Dataset, type Plant } from '../data.ts'
import { date, language, number, t, type Language } from '../i18n.ts'
import type { Observation, Resolution, Series } from '../charts/series.ts'
import type { State } from '../state.ts'
import { el, type tooltip } from '../ui.ts'
import { overlaps, type Box } from './labels.ts'

// Display anchors near the midpoint of each shared border, with bearings pointing out of Slovenia.
const borders = new Map<string, [number, number, number]>([
  ['austria', [14.9772, 46.604, 280]],
  ['italy', [13.53357, 46.07011, 185]],
  ['hungary', [16.37404, 46.70778, 317]],
  ['croatia', [15.47099, 45.79594, 60]],
])

export function exchanges(csv: string) {
  const values = csvParse(csv, (row) => {
    const year = numeric(row.year)
    const country = row.country
    const imports = numeric(row.import_gwh)
    const exports = numeric(row.export_gwh)
    if (
      year === null ||
      !Number.isInteger(year) ||
      !country ||
      !borders.has(country) ||
      imports === null ||
      exports === null ||
      imports < 0 ||
      exports < 0
    )
      throw new Error(`Invalid exchange: ${country} ${year}`)
    return { year, country, imports, exports }
  })
  return index(
    values,
    (d) => d.year,
    (d) => d.country,
  )
}

interface Exchange {
  year: number
  country: string
  imports: number
  exports: number
}

/** Keep site measurements separate when reporting boundaries differ. */
export function annualOutput(
  data: Pick<Dataset, 'monthsFor' | 'annualFor'>,
  plant: Plant,
  year: number,
) {
  const months = data.monthsFor(plant.plant_id, year)
  let value = 0
  let partial = false
  for (const month of months) {
    if (month.value === null) {
      const reported = data.annualFor(plant.plant_id, year)?.value
      return reported == null ? null : { plant, value: reported, partial: false }
    }
    value += month.value
    if (month.expected !== month.observed) partial = true
  }
  return { plant, value, partial }
}

export interface HeatPeriod {
  scale: Resolution
  key: string
}

const peaks = new WeakMap<Series, Map<Resolution, number>>()

/** Keep the colour scale constant as the cursor crosses periods of the same length. */
function seriesPeak(series: Series, scale: Resolution) {
  const cache = peaks.get(series) ?? new Map<Resolution, number>()
  const existing = cache.get(scale)
  if (existing !== undefined) return existing
  let peak = 0
  const blocks =
    scale === 'month'
      ? [series.months]
      : scale === 'day'
        ? series.days.values()
        : series.hours.values()
  for (const rows of blocks) {
    for (const row of rows) if (row.value !== null) peak = Math.max(peak, row.value)
  }
  cache.set(scale, peak)
  peaks.set(series, cache)
  return peak
}

export function periodReading(series: Series, { scale, key }: HeatPeriod): Observation | undefined {
  if (scale === 'month') return series.months.find((row) => row.key === key)
  if (scale === 'day') return series.days.get(key.slice(0, 7))?.find((row) => row.key === key)
  // Matching instants distinguishes the two autumn readings at 02:00.
  const instant = Date.parse(key)
  return series.hours.get(key.slice(0, 10))?.find((row) => Date.parse(row.key) === instant)
}

function heatDate({ scale, key }: HeatPeriod) {
  if (scale === 'month') return date(key, { month: 'long', year: 'numeric' })
  if (scale === 'day') return date(key, { dateStyle: 'medium' })
  return `${date(key, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} UTC${key.slice(-6)}`
}

export function productionHeat(data: Dataset, state: State, legend: HTMLElement) {
  const title = el('strong')
  const timeLabel = el('span', 'heat-time')
  const scale = el('div', 'heat-scale')
  const stripe = el('div', 'heat-ramp')
  stripe.setAttribute('aria-hidden', 'true')
  const axis = el('div', 'heat-ticks')
  const ticks = Array.from({ length: 5 }, (_, i) => {
    const tick = el('span', 'heat-tick')
    tick.style.left = `${i * 25}%`
    axis.append(tick)
    return tick
  })
  const withdrawals = el('span')
  const missingNote = el('span')
  scale.append(stripe, axis)
  legend.append(title, timeLabel, scale, withdrawals, missingNote)
  let lastPeak: number | undefined
  let lastLanguage: Language | undefined

  const annual = new Map<Plant, ReturnType<typeof annualOutput>>()
  let cachedYear: number
  return (period?: HeatPeriod) => {
    if (cachedYear !== state.year) {
      annual.clear()
      cachedYear = state.year
    }
    const highest = new Map<string, NonNullable<ReturnType<typeof annualOutput>>>()
    let peak = 0
    if (state.heat) {
      for (const [region, sites] of data.byRegion) {
        const included = !state.regions.size || state.regions.has(region)
        // One region still needs a country-wide reference. A comparison uses its chosen regions.
        if (!included && state.regions.size > 1) continue
        for (const site of sites) {
          if (!state.visible(site)) continue
          let output: ReturnType<typeof annualOutput>
          if (period) {
            const series = data.seriesFor(site.plant_id, state.year)
            peak = Math.max(peak, seriesPeak(series, period.scale))
            const row = periodReading(series, period)
            if (row?.value == null) continue
            output = { plant: site, value: row.value, partial: row.observed !== row.expected }
          } else {
            if (!annual.has(site)) annual.set(site, annualOutput(data, site, state.year))
            output = annual.get(site) ?? null
            if (!output) continue
            peak = Math.max(peak, output.value)
          }
          if (included && output.value > (highest.get(region)?.value ?? -Infinity))
            highest.set(region, output)
        }
      }
    }

    const unit = period?.scale === 'hour' ? 'MW' : period?.scale === 'day' ? 'MWh' : 'GWh'
    const time = period ? heatDate(period) : String(state.year)
    const missing = t(period ? 'map.noPeriod' : 'map.noAnnual')
    const ramp = scaleSequentialSqrt((v) => interpolateYlOrRd(0.18 + 0.7 * v)).domain([
      0,
      peak || 1,
    ])
    title.textContent = t('map.heatKey', { unit })
    timeLabel.textContent = time
    scale.hidden = highest.size === 0 || peak === 0
    if (highest.size && (peak !== lastPeak || language !== lastLanguage)) {
      // Sample the map's colour scale at regular intervals of the measured value.
      if (peak !== lastPeak) {
        const colors = Array.from({ length: 17 }, (_, i) => ramp((i / 16) * peak))
        stripe.style.background = `linear-gradient(90deg, ${colors.join(', ')})`
      }
      const maxLabel = number(peak)
      let previous = ''
      for (const [i, tick] of ticks.entries()) {
        const label = number((i / (ticks.length - 1)) * peak)
        const interior = i > 0 && i < ticks.length - 1
        tick.hidden = interior ? label === previous || label === maxLabel : label === previous
        tick.textContent = label
        if (!tick.hidden) previous = label
      }
      lastPeak = peak
      lastLanguage = language
    }
    withdrawals.hidden = !Array.from(highest.values()).some((d) => d.value < 0)
    withdrawals.textContent = t('map.withdrawals')
    missingNote.textContent = !highest.size
      ? t(period ? 'map.emptyPeriod' : 'map.emptyAnnual')
      : !peak && Array.from(highest.values()).some((d) => d.value === 0)
        ? t('map.zero', { unit, value: number(0) })
        : missing
    const descriptions = new Map<string, string>()
    return {
      color(id: string) {
        const output = highest.get(id)
        if (!output) return null
        return output.value < 0 ? '#758dd3' : ramp(output.value)
      },
      description(id: string) {
        if (!state.heat) return ''
        const output = highest.get(id)
        if (!output) return missing
        const cached = descriptions.get(id)
        if (cached) return cached
        const { plant, value, partial } = output
        const months = data.monthsFor(plant.plant_id, state.year)
        const providers =
          !period && months.some((month) => month.value === null)
            ? [data.annualFor(plant.plant_id, state.year)?.source]
            : period
              ? [periodReading(data.seriesFor(plant.plant_id, state.year), period)?.source]
              : months.map((month) => month.source)
        const basis = measurementBasis(new Set(providers.filter((p): p is string => !!p)))
        const reading = `${plant.label} (${time}): ${number(value)} ${unit}${partial ? `, ${t('chart.partial')}` : ''}`
        const description = basis ? `${reading}. ${basis}` : reading
        descriptions.set(id, description)
        return description
      },
    }
  }
}

function sharedBorders(geography: Dataset['neighbors'], project: GeoProjection) {
  // The neighbouring polygons share exact vertices with Slovenia's clockwise outline.
  const country = geography.features.find((f) => f.properties.key === 'slovenia')
  const ring = country?.geometry.type === 'Polygon' ? country.geometry.coordinates[0] : []
  const projected = ring.map(([x, y]) => project([x, y]) as [number, number])
  const borderPoints = new Map<string, number[]>()
  const borderLines = new Map<string, Set<number>>()
  const keys = ring.map((point) => point.join(','))
  for (const { properties, geometry } of geography.features) {
    if (!borders.has(properties.key)) continue
    const rings = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat()
    const vertices = new Set(rings.flat().map((p) => p.join(',')))
    const shared: number[] = []
    keys.forEach((key, i) => {
      if (vertices.has(key)) shared.push(i)
    })
    borderLines.set(properties.key, new Set(shared))
    const indices: number[] = []
    for (const i of shared) {
      const previous = projected[indices[indices.length - 1]]
      const [x, y] = projected[i]
      if (!previous || Math.hypot(previous[0] - x, previous[1] - y) > 3) indices.push(i)
    }
    borderPoints.set(properties.key, indices)
  }
  // Keep tri-border vertices for following the border line, but do not anchor arrows on them.
  const usage = new Map<number, number>()
  for (const indices of borderLines.values())
    for (const i of indices) usage.set(i, (usage.get(i) ?? 0) + 1)
  const anchors = new Map<string, number[]>()
  for (const [key, indices] of borderPoints)
    anchors.set(
      key,
      indices.filter((i) => usage.get(i) === 1),
    )
  const ends = new Map<string, [number, number][]>()
  for (const [key, indices] of borderLines) {
    const points: [number, number][] = []
    for (const i of indices) {
      const previous = (i - 1 + projected.length) % projected.length
      const next = (i + 1) % projected.length
      if (!indices.has(previous) || !indices.has(next)) points.push(projected[i])
    }
    ends.set(key, points)
  }
  return { projected, borderPoints, borderLines, anchors, ends }
}

export function flowLayer(
  root: SVGSVGElement,
  project: GeoProjection,
  geography: Dataset['neighbors'],
  tip: ReturnType<typeof tooltip>,
) {
  const layer = select(root).append('g').attr('class', 'exchanges')
  const points = new Map<string, [number, number]>()
  for (const [key, [lon, lat]] of borders) {
    const point = project([lon, lat])
    if (point) points.set(key, point)
  }
  let shared: ReturnType<typeof sharedBorders> | undefined
  let groups = layer.selectAll<SVGGElement, Exchange>('g.flow')

  function update(values: Exchange[]) {
    const peak = max(values, (d) => Math.max(d.imports, d.exports)) || 1
    groups = groups
      .data(values, (d) => d.country)
      .join('g')
      .attr('class', 'flow')
      .attr('data-country', (d) => d.country)
      .attr('tabindex', 0)
      .attr('role', 'img')
    groups.each(function (d) {
      const lines = [
        `${t(`map.${d.country}`)} (${d.year})`,
        t('map.contracts'),
        `${t('map.imports')}: ${number(d.imports)} GWh`,
        `${t('map.exports')}: ${number(d.exports)} GWh`,
      ] as const
      const group = select(this).attr('aria-label', lines.join(', '))
      group.selectAll('*').remove()
      group
        .append('rect')
        .attr('x', -38)
        .attr('y', -23)
        .attr('width', 76)
        .attr('height', 46)
        .attr('fill', 'transparent')
      for (const direction of ['imports', 'exports'] as const) {
        if (d[direction] === 0) continue
        const w = 2 + (11 * d[direction]) / peak
        const arrow = group
          .append('g')
          .attr('class', direction)
          .attr('transform', `rotate(${direction === 'imports' ? 180 : 0}) translate(0,10)`)
        arrow
          .append('path')
          .attr('d', `M-34 ${-w / 2} H19 V${-w / 2 - 4} L35 0 L19 ${w / 2 + 4} V${w / 2} H-34 Z`)
        arrow
          .append('path')
          .attr('class', 'motion')
          .attr('d', 'M-33 0H19')
          .attr('stroke-width', Math.max(1, w * 0.28))
      }
      group
        .on('pointerenter focus click', function () {
          const box = this.getBoundingClientRect()
          tip.show(box.left + box.width / 2, box.top, ...lines)
        })
        .on('pointerleave blur', tip.hide)
    })
  }

  /** Keep the overview anchors, then follow the visible portion of each shared border. */
  function position(
    transform: ZoomTransform,
    zoom: number,
    width: number,
    height: number,
    panel: number,
    occupied: Box[],
  ) {
    const size = width < 700 ? 0.68 : 1
    const r = 39 * size
    groups.each(function ({ country }) {
      const group = select(this)
      let [x, y] = transform.apply(points.get(country) ?? [0, 0])
      let angle = borders.get(country)?.[2] ?? 0
      if (zoom > 1) {
        shared ??= sharedBorders(geography, project)
        const { projected, borderLines, anchors, ends } = shared
        let best = Infinity
        let anchor = -1
        for (const i of anchors.get(country) ?? []) {
          const [cx, cy] = transform.apply(projected[i])
          if (cx < r || cy < r || cx > width - r || cy > height - r) continue
          // Keep the flow marker clear of tri-borders and other ends of shared borders.
          if (
            ends.get(country)?.some((point) => {
              const [ex, ey] = transform.apply(point)
              return Math.hypot(cx - ex, cy - ey) < r
            })
          )
            continue
          const score = (cx - (width + panel) / 2) ** 2 + (cy - height / 2) ** 2
          if (
            score >= best ||
            occupied.some((b) => overlaps(b, { x: cx - r, y: cy - r, w: r * 2, h: r * 2 }))
          )
            continue
          best = score
          anchor = i
          x = cx
          y = cy
        }
        if (anchor < 0) {
          group.attr('display', 'none')
          return
        }
        // Follow this country's border only, stopping at tri-border vertices.
        const border = borderLines.get(country) ?? new Set<number>()
        function along(step: number) {
          let i = anchor
          for (let n = 0; n < projected.length; n++) {
            const next = (i + step + projected.length) % projected.length
            if (!border.has(next)) break
            i = next
            const [px, py] = transform.apply(projected[i])
            if (Math.hypot(px - x, py - y) >= r) break
          }
          return projected[i]
        }
        const [ax, ay] = along(-1)
        const [bx, by] = along(1)
        angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI - 90
      }
      occupied.push({ x: x - r, y: y - r, w: r * 2, h: r * 2 })
      group
        .attr('display', null)
        .attr('transform', `translate(${x},${y}) rotate(${angle}) scale(${size})`)
    })
  }
  return { update, position }
}
