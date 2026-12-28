import { select, type GeoProjection, type ZoomTransform } from 'd3'
import { colors, type Dataset, type Plant } from '../data.ts'
import { t } from '../i18n.ts'
import type { State } from '../state.ts'
import type { tooltip } from '../ui.ts'
import { clusterLayer, groupPlants } from './clusters.ts'
import { connector, labelHeight, nearestSpace, overlaps, place, type Box, type Direction } from './labels.ts'

// Prefer opposite banks for adjacent stations. Obstacles can override these directions.
const anchors: Record<string, Direction> = {
  se_siska: [-1, -1],
  spte_siska: [1, -1],
  mavcice: [0, -1],
  te_tol: [1, 0],
  vrhovo: [-1, -1],
  bostanj: [-1, 0],
  arto_blanca: [-1, 1],
  teb: [0, -1],
  nek: [1, -1],
  he_krsko: [1, 0],
  he_brezice: [1, 1],
}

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
    .attr('id', (p) => `dot-${p.plant_id}`)
  pins.append('path').attr('d', 'M-12,-12h24v24h-24Z').attr('fill', 'transparent')
  pins.append('circle').attr('class', 'plant-dot').attr('r', 5.5)
  pins.append('path').attr('d', 'M-1.25 0h2.5').attr('class', 'anchor')

  const labels = labelLayer
    .selectAll<SVGGElement, Plant>('g')
    .data(data.plants)
    .join('g')
    .attr('class', 'label')
    .attr('data-label', (p) => p.plant_id)
    .attr('id', (p) => `callout-${p.plant_id}`)
    .attr('role', 'button')
    .attr('tabindex', -1)
  labels.append('line').attr('class', 'casing')
  labels.append('line').attr('class', 'leader')
  labels.append('rect').attr('rx', 4)
  labels.append('text').attr('text-anchor', 'middle').attr('dy', '0.35em')

  const clusters = clusterLayer(root, tip, expand)
  // Paint the active pair last without moving focused nodes or changing keyboard order.
  const overlay = svg.append('g')
    .attr('class', 'plant-highlight')
    .attr('pointer-events', 'none')
    .attr('aria-hidden', 'true')
  const activeLabel = overlay.append('use')
  const activeDot = overlay.append('use')

  function highlight(id: string | null) {
    labelLayer.classed('highlighting', !!id)
    activeLabel.attr('href', id ? `#callout-${id}` : null)
    activeDot.attr('href', id ? `#dot-${id}` : null)
    pins.classed('active', (p) => p.plant_id === id)
    labels.classed('active', (p) => p.plant_id === id)
    if (!id) tip.hide()
  }

  for (const selection of [pins, labels]) {
    selection
      .style('--source', (p) => colors[p.source_type])
      .on('pointerenter focus', function (event, p) {
        if ('pointerType' in event && event.pointerType === 'touch') return
        if (event.type === 'focus') {
          // A closing dialog restores focus to its opener without starting a new hover.
          const from = event.relatedTarget
          if (from instanceof Element && from.closest('dialog')) return
        }
        highlight(p.plant_id)
        const box = overlay.node()?.getBoundingClientRect() ?? this.getBoundingClientRect()
        tip.show(
          'clientX' in event ? event.clientX : box.x,
          box.top,
          p.name,
          `${p.municipality}, ${t(`sources.${p.source_type}.name`)}`,
          t('map.view'),
        )
      })
      .on('pointerleave blur', () => highlight(null))
      .on('click', (_, p) => {
        highlight(null)
        onOpen(p)
      })
      .on('keydown', (event, p) => {
        if (['Enter', ' '].includes(event.key)) {
          event.preventDefault()
          highlight(null)
          onOpen(p)
        }
      })
  }

  let visiblePlants: Plant[] = []
  let clusterCache:
    | { scale: number; crowded: boolean; plants: Plant[]; groups: ReturnType<typeof groupPlants> }
    | undefined

  const measure = document.createElement('canvas').getContext('2d')
  const widths = new Map<string, number>()
  function labelWidth(label: string) {
    if (!measure) return Math.ceil(label.length * 7.5 + 17)
    const cached = widths.get(label)
    if (cached) return cached
    measure.font = '680 12.5px "IBM Plex Sans Variable", sans-serif'
    const width = Math.ceil(measure.measureText(label).width + 14)
    widths.set(label, width)
    return width
  }

  const offsets = new Map<Plant, { dx: number; dy: number; scale: number; label: string }>()
  function filter() {
    offsets.clear()
    visiblePlants = data.plants.filter((p) => state.matchesRegion(p))
    clusterCache = undefined
    highlight(null)
  }

  function draw(
    transform: ZoomTransform,
    occupied: Box[],
    width: number,
    height: number,
    centerX: number,
  ) {
    const selected = state.regions.size === 1
    const positions = new Map<string, Box>()

    const zoomed = state.transform.k > 1
    const maxLeader = 64
    const [west, north] = transform.invert([0, 0])
    const [east, south] = transform.invert([width, height])
    const inView = visiblePlants.filter((p) => {
      const point = projected.get(p.plant_id)
      return point && point[0] >= west && point[0] <= east && point[1] >= north && point[1] <= south
    })

    // Reserve space for each label and its leader in the fitted map.
    const dense = visiblePlants.length * 30000 > width * height
    const crowded =
      state.transform.k < 12 &&
      visiblePlants.length > (width < 610 ? 4 : 8) &&
      (dense || state.showUnmeasured)
    // Small zoom steps should not repeatedly split and merge the same cluster.
    if (
      !clusterCache ||
      Math.abs(transform.k / clusterCache.scale - 1) > 0.04 ||
      clusterCache.crowded !== crowded ||
      clusterCache.plants.length !== inView.length ||
      clusterCache.plants.some((plant, i) => plant !== inView[i])
    ) {
      const groups = crowded ? groupPlants(inView, projected, transform.k) : []
      clusterCache = { scale: transform.k, crowded, plants: inView, groups }
    }
    const { groups } = clusterCache
    const singles = new Set(inView)
    for (const group of groups) for (const plant of group.members) singles.delete(plant)
    const focused = document.activeElement
    const activeMarker = focused?.closest('.cluster, .pin, .label')
    pins.each(function (p) {
      const point = projected.get(p.plant_id)
      if (!point || !singles.has(p)) {
        if (!this.hasAttribute('display')) this.setAttribute('display', 'none')
        return
      }
      const [x, y] = transform.apply(point)
      const group = select(this)

      // Separate touching circles, including different sources or collocated sites.
      const size = 14
      const anchor = { x: x - size / 2, y: y - size / 2, w: size, h: size }
      const dot =
        x < size ||
        y < size ||
        x > width - size ||
        y > height - size ||
        occupied.some((other) => overlaps(anchor, other))
          ? nearestSpace(x, y, size, size, width, height, occupied, zoomed ? 20 : Infinity)
          : anchor
      if (!dot) {
        group.attr('display', 'none')
        return
      }
      if (this.hasAttribute('display')) this.removeAttribute('display')
      const cx = dot.x + size / 2
      const cy = dot.y + size / 2
      group.attr('transform', `translate(${cx},${cy})`)
      positions.set(p.plant_id, dot)
      occupied.push(dot)
    })

    // At country scale the cluster badges can move farther than individual labels.
    const badgesFirst = zoomed || width * height < groups.length * 18000
    if (badgesFirst) clusters(groups, transform, occupied, width, height, zoomed)
    labels.each(function (p) {
      const group = select(this)
      const pos = positions.get(p.plant_id)
      if (!pos) {
        if (!this.hasAttribute('display')) this.setAttribute('display', 'none')
        return
      }
      const x = pos.x + pos.w / 2
      const y = pos.y + pos.h / 2
      const accepts = (box: Box) => !!connector(pos, box, occupied)
      const find = (w: number) =>
        place(x, y, w, width, height, occupied, x < centerX, maxLeader, accepts, anchors[p.plant_id]) ??
        nearestSpace(x, y, w, labelHeight, width, height, occupied, maxLeader, 4, accepts)
      let label = selected && width > 750 ? p.name : p.label
      let rect: Box | undefined
      const previous = offsets.get(p)
      if (previous?.scale === transform.k && previous.label === label) {
        const candidate = { x: x + previous.dx, y: y + previous.dy, w: labelWidth(label), h: labelHeight }
        if (
          candidate.x >= 6 &&
          candidate.y >= 6 &&
          candidate.x + candidate.w <= width - 6 &&
          candidate.y + candidate.h <= height - 6 &&
          !occupied.some((b) => overlaps(candidate, b)) &&
          accepts(candidate)
        ) rect = candidate
      }
      rect ??= find(labelWidth(label))
      if (!rect && label !== p.label) {
        label = p.label
        rect = find(labelWidth(label))
      }
      for (let length = label.length - 1; !rect && length >= 4; length -= 1) {
        label = `${p.label.slice(0, length).trimEnd()}…`
        rect = find(labelWidth(label))
      }
      if (!rect) {
        // If a dot is boxed in, keep it accessible and show the name on hover or focus.
        group.attr('display', 'none')
        return
      }
      offsets.set(p, { dx: rect.x - x, dy: rect.y - y, scale: transform.k, label })
      const route = connector(pos, rect, occupied)
      if (!route) return
      occupied.push(rect, ...route.sections)
      if (this.hasAttribute('display')) this.removeAttribute('display')
      group
        .selectAll('line')
        .attr('x1', x)
        .attr('y1', y)
        .attr('x2', route.endX)
        .attr('y2', route.endY)
      group
        .select('rect')
        .attr('x', rect.x)
        .attr('y', rect.y)
        .attr('width', rect.w)
        .attr('height', rect.h)
      const text = group.select('text')
      if (text.text() !== label) text.text(label)
      text.attr('x', rect.x + rect.w / 2).attr('y', rect.y + rect.h / 2)
    })
    if (!badgesFirst) clusters(groups, transform, occupied, width, height, zoomed)
    if (activeMarker && (!activeMarker.isConnected || activeMarker.hasAttribute('display'))) {
      const fallback =
        root.querySelector<SVGElement>('.pin:not([display]), .cluster:not([display])') ??
        root.querySelector<SVGElement>('.region[tabindex="0"]')
      fallback?.focus({ preventScroll: true })
    }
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
