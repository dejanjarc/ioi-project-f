import { productionHeat, flowLayer, type exchanges } from './layers.ts'
import { geoMercator, geoPath, select, zoom, zoomIdentity, type ZoomTransform } from 'd3'
import { colors, type Dataset, type Plant } from '../data.ts'
import { t } from '../i18n.ts'
import type { State } from '../state.ts'
import { button, el, get, icon, tooltip } from '../ui.ts'
import { basemap } from './basemap.ts'
import { place, type Box } from './labels.ts'

export function createMap(
  main: HTMLElement,
  signal: AbortSignal,
  data: Dataset,
  state: State,
  trade: ReturnType<typeof exchanges>,
  onChange: () => void,
  showDetails: (plant: Plant) => void,
) {
  const root = get<SVGSVGElement>('#map', main)
  const svg = select(root)
  const tip = tooltip(main)
  const filters = get('#filters', main)
  const nav = get('#navigation', main)
  const hint = get('#hint', main)
  const scale = get('#scale', main)
  const compass = get('#compass', main)
  const unmeasured = get('#unmeasured', main)
  const showUnmeasured = get<HTMLInputElement>('input', unmeasured)
  showUnmeasured.checked = state.showUnmeasured
  showUnmeasured.addEventListener(
    'change',
    () => {
      state.showUnmeasured = showUnmeasured.checked
      refreshFilters()
      onChange()
    },
    { signal },
  )

  // The fit transform changes with the viewport. The projection stays fixed.
  const projection = geoMercator().fitSize([1000, 1000], data.regions)
  const path = geoPath(projection)
  let width = 0
  let height = 0
  let bounds: [[number, number], [number, number]]
  let panelWidth = 0
  const projected = new Map<string, [number, number]>()
  for (const plant of data.plants) {
    const point = projection(plant.coordinates)
    if (point) projected.set(plant.plant_id, point)
  }

  const [[west, north], [east, south]] = path.bounds(data.regions)
  let fit = zoomIdentity
  let obstacles: Box[] | undefined

  const features = new Map(data.regions.features.map((f) => [f.properties.region_id, f]))

  const terrain = svg.append('g')
  terrain
    .append('g')
    .attr('class', 'surroundings')
    .selectAll('path')
    .data(data.neighbors.features.filter((f) => f.properties.key !== 'slovenia'))
    .join('path')
    .attr('class', (d) => d.properties.key)
    .attr('d', (d) => path(d))

  const outline = data.neighbors.features.find((f) => f.properties.key === 'slovenia')
  terrain
    .append('path')
    .attr('class', 'country')
    .attr('d', outline ? path(outline) : null)

  const legend = el('div', 'heat-legend panel')
  main.append(legend)
  let heat = productionHeat(data, state, legend)
  const regions = terrain
    .append('g')
    .selectAll<SVGPathElement, (typeof data.regions.features)[number]>('path')
    .data(data.regions.features)
    .join('path')
    .attr('class', 'region')
    .attr('d', (d) => path(d))
    .attr('data-id', (d) => d.properties.region_id)
    .on('pointerenter pointermove', function (event, d) {
      if (event.pointerType === 'touch' || event.buttons) return
      if (event.type === 'pointerenter' || !hover.attr('d')) hover.attr('d', this.getAttribute('d'))
      const count = data.byRegion.get(d.properties.region_id)?.length ?? 0
      tip.show(
        event.clientX,
        event.clientY,
        d.properties.name,
        count ? `${t('map.count')} ${count}` : t('map.empty'),
        ...[heat.description(d.properties.region_id)].filter(Boolean),
      )
    })
    .on('pointerleave', () => {
      hover.attr('d', null)
      tip.hide()
    })
    .on('click', (_, d) => {
      const id = d.properties.region_id
      choose(state.region === id ? null : id)
    })
  const hover = terrain.append('path').attr('class', 'hover-outline')
  const lifted = terrain.append('path').attr('class', 'lifted').attr('pointer-events', 'none')

  const terrainNode = terrain.node()
  if (!terrainNode) throw new Error('Missing map layer')
  const background = basemap(main, terrainNode, projection)
  const chooser = el('select', 'keyboard-select')
  filters.append(chooser)
  chooser.onchange = () => {
    choose(chooser.value || null)
    const feature = features.get(state.region ?? '')
    if (!feature) return
    const [x, y] = fit.apply(path.centroid(feature))
    animate(zoomIdentity.translate((width + panelWidth) / 2 - 3 * x, height / 2 - 3 * y).scale(3))
  }

  const neighbors = svg
    .append('g')
    .attr('class', 'neighbors')
    .selectAll('text')
    .data([
      { key: 'austria', x: 0.46, y: 0.076 },
      { key: 'italy', x: -0.065, y: 0.57 },
      { key: 'croatia', x: 0.75, y: 0.82 },
      { key: 'hungary', x: 1.02, y: 0.18 },
      { key: 'sea', x: -0.04, y: 0.93 },
    ])
    .join('text')
    .attr('class', (d) => d.key)

  const flow = flowLayer(root, projection, tip)
  function layers() {
    heat = productionHeat(data, state, legend)
    main.classList.toggle('heated', state.heat)
    regions.style('fill', (d) => heat.color(d.properties.region_id))
    main.classList.toggle('trading', state.flows && trade.has(state.year))
    flow.update(state.flows ? Array.from(trade.get(state.year)?.values() ?? []) : [])
    obstacles = undefined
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
    pins.classed('chosen', (p) => p === plant)
    showDetails(plant)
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

  function choose(id: string | null) {
    state.region = id
    chooser.value = id && !hasReadings(id) ? '__unlisted' : (id ?? '')
    if (state.selected && !state.matchesRegion(state.selected)) state.selected = undefined
    pins.classed('chosen', (p) => p === state.selected)
    highlight(null)
    hover.attr('d', null)
    updateRegionOutline()
    draw()
    onChange()
    if (!id) animate(zoomIdentity)
  }

  svg.on('click.background', (event) => {
    if (event.target === root) choose(null)
  })
  document.addEventListener(
    'keydown',
    (event) => {
      if (
        state.region &&
        !event.defaultPrevented &&
        event.key === 'Escape' &&
        !document.querySelector('dialog[open]')
      )
        choose(null)
    },
    { signal },
  )

  function updateRegionOutline() {
    obstacles = undefined
    const feature = features.get(state.region ?? '')
    lifted.attr('d', feature ? path(feature) : null)
    hint.hidden = !!feature
  }

  function hasReadings(id: string) {
    return data.byRegion.get(id)?.some((p) => data.hasProduction(p.plant_id, state.year))
  }

  function refreshFilters() {
    if (state.selected && !state.matchesRegion(state.selected)) state.selected = undefined
    showUnmeasured.checked = state.showUnmeasured
    pins.classed('chosen', (p) => p === state.selected)
    highlight(null)
    layers()
    hint.replaceChildren(
      icon('cursor'),
      el('span', '', t(state.sources.size ? 'map.hint' : 'map.filtered')),
    )
    updateRegionOutline()
    draw()
  }

  const slider = el('input')
  slider.type = 'range'
  slider.min = '1'
  slider.max = '12'
  slider.step = '0.01'
  function constrain(transform: ZoomTransform) {
    const [[left, top], [right, bottom]] = bounds
    // Keep the country inside its fitted frame at zoom 1. At higher zoom,
    // stop panning when an outer edge returns to that frame.
    const shift = 1 - transform.k
    const x = Math.max(right * shift, Math.min(left * shift, transform.x))
    const y = Math.max(bottom * shift, Math.min(top * shift, transform.y))
    return zoomIdentity.translate(x, y).scale(transform.k)
  }

  const behavior = zoom<SVGSVGElement, unknown>()
    .scaleExtent([1, 12])
    .constrain(constrain)
    .on('start', () => {
      highlight(null)
      hover.attr('d', null)
    })
    .on('zoom', (event) => {
      state.transform = event.transform
      if (slider.valueAsNumber !== state.transform.k) slider.value = String(state.transform.k)
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          draw()
        })
    })
  let frame = 0
  svg.call(behavior)
  slider.value = String(state.transform.k)
  slider.oninput = () =>
    svg.call(behavior.scaleTo, Number(slider.value), [(width + panelWidth) / 2, height / 2])

  function animate(target: ZoomTransform) {
    const clamped = constrain(target)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches)
      svg.call(behavior.transform, clamped)
    else svg.transition().duration(260).call(behavior.transform, clamped)
  }

  function zoomBy(factor: number) {
    const tr = state.transform
    const k = Math.max(1, Math.min(12, tr.k * factor))
    const centerX = (width + panelWidth) / 2
    const [x, y] = tr.invert([centerX, height / 2])
    animate(zoomIdentity.translate(centerX - x * k, height / 2 - y * k).scale(k))
  }

  /** Fit the cached paths to the available space and preserve the zoomed centre. */
  function resize() {
    if (width === main.clientWidth && height === main.clientHeight) return
    const initial = width === 0
    const previous = initial
      ? undefined
      : fit.invert(state.transform.invert([(width + panelWidth) / 2, height / 2]))
    obstacles = undefined
    width = main.clientWidth
    height = main.clientHeight
    const small = width < 900
    const pad = small ? 29 : Math.min(width * 0.085, 145)
    panelWidth = small ? 0 : get('#national', main).offsetWidth + 44
    const left = small ? pad : panelWidth
    const top = small ? Math.min(115, height * 0.17) : Math.max(76, height * 0.09)
    const bottom = small ? Math.min(80, height * 0.13) : Math.max(86, height * 0.12)
    const availableWidth = Math.max(1, width - left - pad)
    const availableHeight = Math.max(80, height - top - bottom)
    const k = Math.min(availableWidth / (east - west), availableHeight / (south - north))
    const x = left + (availableWidth - (east + west) * k) / 2
    const y = top + (availableHeight - (north + south) * k) / 2
    fit = zoomIdentity.translate(x, y).scale(k)
    bounds = [fit.apply([west, north]), fit.apply([east, south])]

    if (previous && state.transform.k > 1) {
      const [cx, cy] = fit.apply(previous)
      const zoom = state.transform.k
      const target = zoomIdentity.translate(
        (width + panelWidth) / 2 - cx * zoom,
        height / 2 - cy * zoom,
      )
      svg.call(behavior.transform, constrain(target.scale(zoom)))
    } else {
      draw()
    }
  }

  /** Read layout only when controls move, before writing any SVG attributes. */
  function measureControls(): Box[] {
    const top = main.getBoundingClientRect().top
    return [
      filters,
      nav,
      hint,
      compass,
      legend,
      get('.map-options', main),
      get('.flow-key', main),
      get('#national', main),
      main.querySelector('.chart-link'),
      main.querySelector('.sources'),
    ]
      .filter((n): n is HTMLElement => n instanceof HTMLElement && !n.hidden)
      .map((n) => {
        const rect = n.getBoundingClientRect()
        return { x: rect.left, y: rect.top - top, w: rect.width, h: rect.height }
      })
  }

  /** Move the terrain as one layer and position pins and labels in screen pixels. */
  function draw() {
    obstacles ??= measureControls()
    const occupied = [...obstacles]
    const tr = state.transform
    const transform = tr.translate(fit.x, fit.y).scale(fit.k)
    terrain.attr('transform', transform.toString())
    flow.position(transform, width < 700, occupied)

    const selected = features.get(state.region ?? '')
    const [[left, top], [right, bottom]] = bounds
    neighbors
      .attr('x', (d) => tr.applyX(Math.min(width - 65, left + d.x * (right - left))))
      .attr('y', (d) => tr.applyY(top + d.y * (bottom - top)))
    const km = tr.k > 5 ? 5 : tr.k > 2 ? 10 : 20
    if (scale.textContent !== `${km} km`) scale.textContent = `${km} km`
    scale.style.width = `${(km * tr.k * fit.k * projection.scale()) / (6371 * Math.cos((46 * Math.PI) / 180))}px`

    const positions = new Map<string, [number, number]>()

    pins.each(function (p) {
      const point = projected.get(p.plant_id)
      if (!point) return
      const [x, y] = transform.apply(point)
      const visible = state.matchesRegion(p) && x >= 0 && x <= width && y >= 0 && y <= height
      const group = select(this).attr('display', visible ? null : 'none')
      if (!visible) return
      group.attr('transform', `translate(${x},${y})`)
      positions.set(p.plant_id, [x, y])
      occupied.push({ x: x - 8, y: y - 8, w: 16, h: 16 })
    })

    background.draw(transform, width, height, occupied)
    labels.each(function (p) {
      const group = select(this)
      const pos = positions.get(p.plant_id)
      const match = selected ? data.byRegion.get(state.region ?? '')?.includes(p) : width >= 700
      if (!match || !pos) {
        group.attr('display', 'none')
        return
      }
      const [x, y] = pos
      let label = selected && width > 750 ? p.name : p.label
      const preferLeft = x < tr.applyX((left + right) / 2)
      let rect = place(
        x,
        y,
        Math.ceil(label.length * 7.5 + 17),
        width,
        height,
        occupied,
        preferLeft,
      )
      if (!rect && selected) {
        label = p.label
        rect = place(x, y, Math.ceil(label.length * 7.5 + 17), width, height, occupied, preferLeft)
      }
      if (!rect) {
        group.attr('display', 'none')
        return
      }
      occupied.push(rect)
      group.attr('display', null).classed('chosen', !!selected)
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
  }

  let previousYear = state.year
  function translate() {
    svg.select('title').text(t('map.title'))
    regions.attr('aria-label', (d) => d.properties.name)
    pins.attr('aria-label', (p) => {
      const label = `${t('map.open', { plant: p.name })}, ${t(`sources.${p.source_type}.name`)}`
      return data.hasProduction(p.plant_id, state.year)
        ? label
        : `${label}. ${t('chart.noYear', { year: state.year })}`
    })
    get('span', unmeasured).textContent = t('map.showUnmeasured')
    neighbors.text((d) => t(`map.${d.key}`))
    compass.replaceChildren(el('strong', '', t('map.north')), el('i'))
    slider.setAttribute('aria-label', t('map.zoom'))

    const zoomBox = el('div', 'panel zoom')
    zoomBox.append(
      button(t('map.zoomIn'), () => zoomBy(1.5), '', 'plus'),
      slider,
      button(t('map.zoomOut'), () => zoomBy(1 / 1.5), '', 'minus'),
    )
    nav.replaceChildren(
      zoomBox,
      button(t('map.reset'), () => choose(null), 'panel', 'reset'),
    )

    chooser.setAttribute('aria-label', t('map.choose'))
    const available = Array.from(features)
      .filter(([id]) => hasReadings(id))
      .sort(([, a], [, b]) => a.properties.name.localeCompare(b.properties.name, 'sl'))
    chooser.replaceChildren(
      new Option(t('map.allRegions'), ''),
      ...available.map(([id, feature]) => new Option(feature.properties.name, id)),
    )
    const unlisted = new Option(t('map.choose'), '__unlisted')
    unlisted.hidden = true
    unlisted.disabled = true
    chooser.append(unlisted)
    if (state.region && !hasReadings(state.region) && previousYear !== state.year) {
      state.region = null
      animate(zoomIdentity)
    }
    previousYear = state.year
    chooser.value = state.region && !hasReadings(state.region) ? '__unlisted' : (state.region ?? '')
    if (width) refreshFilters()
  }

  updateRegionOutline()
  resize()

  const observer = new ResizeObserver(resize)
  observer.observe(main)
  signal.addEventListener(
    'abort',
    () => {
      observer.disconnect()
      svg.interrupt().on('.zoom', null)
      behavior.on('zoom', null).on('start', null)
      cancelAnimationFrame(frame)
    },
    { once: true },
  )
  return translate
}
