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
import { numeric, type Dataset, type Plant } from '../data.ts'
import { number, t } from '../i18n.ts'
import type { State } from '../state.ts'
import { el, type tooltip } from '../ui.ts'
import type { Box } from './labels.ts'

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

export function productionHeat(data: Dataset, state: State, legend: HTMLElement) {
  legend.replaceChildren()
  legend.hidden = !state.heat
  const highest = new Map<string, NonNullable<ReturnType<typeof annualOutput>>>()
  let peak = 0
  if (state.heat) {
    for (const [region, sites] of data.byRegion) {
      const included = !state.regions.size || state.regions.has(region)
      if (!included && state.regions.size > 1) continue
      for (const site of sites) {
        if (!state.visible(site)) continue
        const output = annualOutput(data, site, state.year)
        if (output) peak = Math.max(peak, output.value)
        if (included && output && output.value > (highest.get(region)?.value ?? -Infinity))
          highest.set(region, output)
      }
    }
  }

  const ramp = scaleSequentialSqrt((v) => interpolateYlOrRd(0.18 + 0.7 * v)).domain([0, peak || 1])
  if (state.heat) {
    if (highest.size) {
      const scale = el('div', 'heat-scale')
      const stripe = el('i')
      stripe.style.background = `linear-gradient(90deg, ${ramp(0)}, ${ramp(peak / 2)}, ${ramp(peak)})`
      scale.append(el('span', '', number(0)), stripe, el('span', '', number(peak)))
      legend.append(el('strong', '', t('map.heatKey')), scale)
      if (Array.from(highest.values()).some((d) => d.value < 0))
        legend.append(el('span', '', t('map.withdrawals')))
    }
    legend.append(el('span', '', t('map.noAnnual')))
  }
  return {
    color(id: string) {
      const output = highest.get(id)
      if (!output) return null
      return output.value < 0 ? '#758dd3' : ramp(output.value)
    },
    description(id: string) {
      if (!state.heat) return ''
      const output = highest.get(id)
      if (!output) return t('map.noAnnual')
      const { plant, value, partial } = output
      return `${plant.label} (${state.year}): ${number(value)} GWh${partial ? `, ${t('chart.partial')}` : ''}`
    },
  }
}

export function flowLayer(root: SVGSVGElement, project: GeoProjection, tip: ReturnType<typeof tooltip>) {
  const layer = select(root).append('g').attr('class', 'exchanges')
  const points = new Map<string, [number, number]>()
  for (const [key, [lon, lat]] of borders) {
    const point = project([lon, lat])
    if (point) points.set(key, point)
  }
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

  function position(transform: ZoomTransform, small: boolean, occupied: Box[]) {
    const size = small ? 0.68 : 1
    groups.attr('transform', (d) => {
      const [x, y] = transform.apply(points.get(d.country) ?? [0, 0])
      occupied.push({ x: x - 39 * size, y: y - 39 * size, w: 78 * size, h: 78 * size })
      return `translate(${x},${y}) rotate(${borders.get(d.country)?.[2]}) scale(${size})`
    })
  }
  return { update, position }
}
