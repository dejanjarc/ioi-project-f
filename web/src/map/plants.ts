import { select, type GeoProjection, type ZoomTransform } from 'd3'
import { colors, type Dataset, type Plant } from '../data.ts'
import { t } from '../i18n.ts'
import type { State } from '../state.ts'
import type { tooltip } from '../ui.ts'
import { clusterLayer, groupPlants } from './clusters.ts'
import { centeredBox, nearestSpace, overlaps, place, type Box } from './labels.ts'

/** Position plant markers, clusters and labels without rebuilding the terrain. */
export function plantLayer(
  root: SVGSVGElement,
  projection: GeoProjection,
  data: Dataset,
  state: State,
  tip: ReturnType<typeof tooltip>,
  onOpen: (plant: Plant) => void,
  expand: (center: [number, number]) => void,
) {
  const svg = select(root)
  const projected = new Map<string, [number, number]>()
  for (const plant of data.plants) {
    const point = projection(plant.coordinates)
    if (point) projected.set(plant.plant_id, point)
  }

  const labelLayer = svg.append('g')
  const pins = svg
    .append('g')
    .selectAll<SVGGElement, Plant>('g')
    .data(data.plants)
    .join('g')
    .attr('class', 'pin')
    .attr('data-plant', (p) => p.plant_id)
    .attr('role', 'button')
    .attr('tabindex', 0)
  pins.append('line').attr('class', 'pin-leader').attr('pointer-events', 'none')
  pins.append('circle').attr('class', 'plant-dot').attr('r', 5.5)

  const labels = labelLayer
    .selectAll<SVGGElement, Plant>('g')
    .data(data.plants)
    .join('g')
    .attr('class', 'label')
    .attr('data-label', (p) => p.plant_id)
    .attr('aria-hidden', 'true')
  labels.append('line')
  labels.append('rect').attr('rx', 6)
  labels.append('text').attr('text-anchor', 'middle').attr('dy', '0.35em')

  function open(plant: Plant) {
    state.selected = plant
    markSelected()
    onOpen(plant)
  }

  function markSelected() {
    pins.classed('chosen', (p) => p === state.selected)
    labels.classed('chosen', (p) => p === state.selected)
  }

  function highlight(id: string | null) {
    pins.classed('active', (p) => p.plant_id === id)
    labels.classed('active', (p) => p.plant_id === id)
    if (!id) tip.hide()
  }

  for (const selection of [pins, labels]) {
    selection
      .style('--source', (p) => colors[p.source_type])
      .on('pointerenter focus', function (event, p) {
        if ('pointerType' in event && event.pointerType === 'touch') return
        highlight(p.plant_id)
        const box = this.getBoundingClientRect()
        tip.show(
          'clientX' in event ? event.clientX : box.x,
          'clientY' in event ? event.clientY : box.y,
          p.name,
          `${p.municipality}, ${t(`sources.${p.source_type}.name`)}`,
          t('map.view'),
        )
      })
      .on('pointerleave blur', () => highlight(null))
      .on('click', (_, p) => {
        highlight(null)
        open(p)
      })
      .on('keydown', (event, p) => {
        if (['Enter', ' '].includes(event.key)) {
          event.preventDefault()
          highlight(null)
          open(p)
        }
      })
  }

  const clusters = clusterLayer(root, tip, expand)
  let visiblePlants: Plant[] = []
  let clusterCache:
    | { scale: number; crowded: boolean; selected?: Plant; groups: ReturnType<typeof groupPlants> }
    | undefined

  const measure = document.createElement('canvas').getContext('2d')
  const widths = new Map<string, number>()
  function labelWidth(label: string) {
    if (!measure) return Math.ceil(label.length * 7.5 + 17)
    const cached = widths.get(label)
    if (cached) return cached
    measure.font = '680 12.5px "DM Sans Variable", sans-serif'
    const width = Math.ceil(measure.measureText(label).width + 20)
    widths.set(label, width)
    return width
  }

  function filter() {
    visiblePlants = data.plants.filter((p) => state.matchesRegion(p))
    clusterCache = undefined
    markSelected()
    highlight(null)
  }

  function draw(
    transform: ZoomTransform,
    occupied: Box[],
    width: number,
    height: number,
    panelWidth: number,
    centerX: number,
  ) {
    const selected = state.regions.size === 1
    const positions = new Map<string, [number, number]>()

    // Reserve space for each label and its leader in the fitted map.
    const dense = visiblePlants.length * 30000 > (width - panelWidth) * height
    const crowded =
      state.transform.k < 12 &&
      visiblePlants.length > (width < 610 ? 4 : 8) &&
      (dense || state.showUnmeasured)
    if (
      clusterCache?.scale !== transform.k ||
      clusterCache.crowded !== crowded ||
      clusterCache.selected !== state.selected
    ) {
      const groups = crowded
        ? groupPlants(
            visiblePlants.filter((p) => p !== state.selected),
            projected,
            transform.k,
          )
        : []
      clusterCache = { scale: transform.k, crowded, selected: state.selected, groups }
    }
    const { groups } = clusterCache
    const singles = new Set(visiblePlants)
    for (const group of groups) for (const plant of group.members) singles.delete(plant)
    const dots: Box[] = []
    pins.each(function (p) {
      const point = projected.get(p.plant_id)
      if (!point) return
      const [x, y] = transform.apply(point)
      const visible = singles.has(p) && x >= 0 && x <= width && y >= 0 && y <= height
      const group = select(this).attr('display', visible ? null : 'none')
      if (!visible) return

      // Separate touching circles, including different sources or collocated sites.
      const size = 14
      const anchor = { x: x - size / 2, y: y - size / 2, w: size, h: size }
      const dot = dots.some((other) => overlaps(anchor, other))
        ? (nearestSpace(x, y, size, size, width, height, occupied) ?? anchor)
        : anchor
      const cx = dot.x + size / 2
      const cy = dot.y + size / 2
      group.attr('transform', `translate(${cx},${cy})`)
      group
        .select('line')
        .attr('display', cx === x && cy === y ? 'none' : null)
        .attr('x2', x - cx)
        .attr('y2', y - cy)
      positions.set(p.plant_id, [cx, cy])
      dots.push(dot)
      occupied.push(dot)
    })

    labels.each(function (p) {
      const group = select(this)
      const pos = positions.get(p.plant_id)
      if (!pos) {
        group.attr('display', 'none')
        return
      }
      const [x, y] = pos
      let label = selected && width > 750 ? p.name : p.label
      const preferLeft = x < centerX
      let w = labelWidth(label)
      let rect = place(x, y, w, width, height, occupied, preferLeft)
      if (!rect && label !== p.label) {
        label = p.label
        w = labelWidth(label)
        rect = place(x, y, w, width, height, occupied, preferLeft)
      }
      rect ??= nearestSpace(x, y, w, 26, width, height, occupied)
      // A narrow map may only have room for an abbreviated label.
      if (!rect && label.length > 4) {
        const original = label
        for (let length = original.length - 1; length >= 4 && !rect; length -= 1) {
          label = `${original.slice(0, length).trimEnd()}…`
          rect = nearestSpace(x, y, labelWidth(label), 26, width, height, occupied)
        }
      }
      rect ??= centeredBox(x, y, labelWidth(label), 26, width, height)
      occupied.push(rect)
      group.attr('display', null)
      group
        .select('line')
        .attr('x1', x)
        .attr('y1', y)
        .attr('x2', Math.max(rect.x, Math.min(rect.x + rect.w, x)))
        .attr('y2', Math.max(rect.y, Math.min(rect.y + rect.h, y)))
      group
        .select('rect')
        .attr('x', rect.x)
        .attr('y', rect.y)
        .attr('width', rect.w)
        .attr('height', 26)
      const text = group.select('text')
      if (text.text() !== label) text.text(label)
      text.attr('x', rect.x + rect.w / 2).attr('y', rect.y + 13)
    })
    clusters(groups, transform, occupied, width, height)
  }

  function translate() {
    pins.attr('aria-label', (p) => {
      const label = `${t('map.open', { plant: p.name })}, ${t(`sources.${p.source_type}.name`)}`
      return data.hasProduction(p.plant_id, state.year)
        ? label
        : `${label}. ${t('chart.noYear', { year: state.year })}`
    })
  }

  return { draw, filter, translate, clearHover: () => highlight(null) }
}
