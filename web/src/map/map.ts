import { productionHeat, flowLayer, type exchanges, type HeatPeriod } from './layers.ts'
import { geoMercator, geoPath, select, zoomIdentity } from 'd3'
import type { Dataset, Plant } from '../data.ts'
import { desktop } from '../app/layout.ts'
import { t } from '../i18n.ts'
import type { State } from '../state.ts'
import { button, el, get, icon, tooltip } from '../ui.ts'
import { regionPicker } from './region-picker.ts'
import { plantLayer } from './plants.ts'
import { mapNavigation } from './navigation.ts'
import { basemap } from './basemap.ts'
import { overlaps, type Box } from './labels.ts'

export function createMap(
  main: HTMLElement,
  signal: AbortSignal,
  data: Dataset,
  state: State,
  trade: ReturnType<typeof exchanges>,
  showDetails: (plant: Plant) => void,
) {
  const root = get<SVGSVGElement>('#map', main)
  const svg = select(root)
  const tip = tooltip(main)
  const filters = get('#filters', main)
  const filterBar = get('.map-filter-bar', main)
  const national = get('#national', main)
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

  const legend = el('div', 'heat-legend')
  const legendPanel = el('div', 'heat-content panel')
  legendPanel.id = 'heatmap-legend'
  const legendButton = button(
    '',
    () => toggleLegend(!legend.classList.contains('expanded')),
    'heat-toggle',
  )
  const legendLabel = el('span')
  legendButton.append(legendLabel, icon('down'))
  legendButton.setAttribute('aria-controls', legendPanel.id)
  legendButton.setAttribute('aria-expanded', 'false')
  function toggleLegend(open: boolean) {
    legend.classList.toggle('expanded', open)
    legendButton.setAttribute('aria-expanded', String(open))
  }
  legend.onkeydown = (event) => {
    if (
      event.key === 'Escape' &&
      legend.classList.contains('expanded') &&
      legendButton.offsetWidth
    ) {
      event.preventDefault()
      toggleLegend(false)
      legendButton.focus({ preventScroll: true })
    }
  }
  const heatInfo = el('div', 'heat-info')
  const sync = el('label', 'heat-follow')
  const follow = el('input')
  follow.type = 'checkbox'
  const followText = el('span')
  sync.append(follow, followText)
  legendPanel.append(sync, heatInfo)
  legend.append(legendButton, legendPanel)
  const keys = get('.map-keys', main)
  keys.prepend(legend)
  let cursor: HeatPeriod | undefined
  const renderHeat = productionHeat(data, state, heatInfo)
  let heat = renderHeat()
  follow.onchange = updateHeat
  const regions = terrain
    .append('g')
    .selectAll<SVGPathElement, (typeof data.regions.features)[number]>('path')
    .data(data.regions.features)
    .join('path')
    .attr('class', 'region')
    .attr('role', 'button')
    .attr('tabindex', (_, i) => (i === 0 ? 0 : -1))
    .on('keydown', function (event: KeyboardEvent, d) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        toggleRegion(d.properties.region_id)
        return
      }
      const step = ['ArrowLeft', 'ArrowUp'].includes(event.key)
        ? -1
        : ['ArrowRight', 'ArrowDown'].includes(event.key)
          ? 1
          : 0
      if (!step) return
      event.preventDefault()
      const nodes = regions.nodes()
      const next = nodes[(nodes.indexOf(this) + step + nodes.length) % nodes.length]
      this.setAttribute('tabindex', '-1')
      next.setAttribute('tabindex', '0')
      next.focus({ preventScroll: true })
    })
    .on('focus', function () {
      hover.attr('d', this.getAttribute('d'))
    })
    .on('blur', () => hover.attr('d', null))
    .attr('d', (d) => path(d))
    .attr('data-id', (d) => d.properties.region_id)
    .on('pointerenter pointermove', function (event, d) {
      if (event.pointerType === 'touch' || event.buttons) return
      if (event.type === 'pointerenter' || !hover.attr('d')) hover.attr('d', this.getAttribute('d'))
      const sites = data.byRegion.get(d.properties.region_id) ?? []
      const count = sites.filter((p) => state.matchesRegion(p)).length
      tip.show(
        event.clientX,
        event.clientY,
        d.properties.name,
        count ? `${t('map.count')} ${count}` : t(sites.length ? 'map.filtered' : 'map.empty'),
        ...[heat.description(d.properties.region_id)].filter(Boolean),
      )
    })
    .on('pointerleave', () => {
      hover.attr('d', null)
      tip.hide()
    })
    .on('click', (_, d) => toggleRegion(d.properties.region_id))

  // The first click can put a plant label under the pointer before the second click.
  function regionAt(target: EventTarget | null) {
    return target instanceof Element
      ? (target.closest('.region')?.getAttribute('data-id') ?? null)
      : null
  }

  let firstRegion: string | null = null
  root.addEventListener(
    'click',
    (event) => {
      if (event.detail === 2 && firstRegion) {
        event.stopPropagation()
        return
      }
      firstRegion = regionAt(event.target)
    },
    { capture: true, signal },
  )
  root.addEventListener(
    'dblclick',
    (event) => {
      const id = firstRegion ?? regionAt(event.target)
      firstRegion = null
      if (!id) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (!state.regions.has(id)) toggleRegion(id)
      focusRegions([id])
    },
    { capture: true, signal },
  )

  const hover = terrain.append('path').attr('class', 'hover-outline')
  const lifted = terrain.append('path').attr('class', 'lifted').attr('pointer-events', 'none')

  const terrainNode = terrain.node()
  if (!terrainNode) throw new Error('Missing map layer')
  const background = basemap(main, terrainNode, projection)
  const chooser = el('select', 'keyboard-select')
  filters.append(chooser)
  const updatePicker = regionPicker(
    filters,
    signal,
    new Map(Array.from(features, ([id, feature]) => [id, feature.properties.name])),
    state.regions,
    toggleRegion,
    () => choose(null),
    () => focusRegions([...state.regions]),
  )
  chooser.onchange = () => {
    choose(chooser.value || null)
    if (chooser.value) focusRegions([chooser.value])
  }

  const neighbors = svg
    .append('g')
    .attr('class', 'neighbors')
    .selectAll<SVGTextElement, unknown>('text')
    .data([
      { key: 'austria', x: 0.46, y: 0.076 },
      { key: 'italy', x: -0.065, y: 0.57 },
      { key: 'croatia', x: 0.75, y: 0.82 },
      { key: 'hungary', x: 1.02, y: 0.18 },
      { key: 'sea', x: -0.04, y: 0.93 },
    ])
    .join('text')
    .attr('class', (d) => d.key)

  const flow = flowLayer(root, projection, data.neighbors, tip)
  function updateHeat() {
    legend.hidden = !state.heat
    if (!state.heat) toggleLegend(false)
    follow.disabled = !cursor
    if (!cursor) follow.checked = false
    followText.textContent = t('map.follow')
    const linked = follow.checked && cursor
    legend.classList.toggle('linked', !!linked)
    heat = renderHeat(linked || undefined)
    regions.style('fill', (d) => heat.color(d.properties.region_id))
  }

  function setPeriod(period?: HeatPeriod) {
    if (period?.scale === cursor?.scale && period?.key === cursor?.key) return
    cursor = period
    follow.disabled = !cursor
    if (state.heat && follow.checked) updateHeat()
  }

  function layers() {
    main.classList.toggle('heated', state.heat)
    updateHeat()
    const exchanges = trade.get(state.exchangeYear ?? state.year)
    main.classList.toggle('trading', state.flows && !!exchanges)
    flow.update(state.flows && exchanges ? [...exchanges.values()] : [])
    obstacles = undefined
  }

  function toggleRegion(id: string) {
    if (!state.heat && state.regions.size < 2) {
      choose(state.regions.has(id) ? null : id)
      return
    }
    if (!state.regions.delete(id)) state.regions.add(id)
    selectionChanged()
  }

  function choose(id: string | null) {
    state.regions.clear()
    if (id) state.regions.add(id)
    selectionChanged()
    if (!id) navigation.animate(zoomIdentity)
  }

  function selectionChanged() {
    hover.attr('d', null)
    refreshFilters()
  }

  svg.on('click.background', (event) => {
    if (event.target === root && state.regions.size && event.detail < 2) choose(null)
  })
  document.addEventListener(
    'keydown',
    (event) => {
      if (
        state.regions.size &&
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
    const outlines = [...state.regions].map((id) => {
      const feature = features.get(id)
      return feature ? path(feature) : ''
    })
    regions.attr('aria-pressed', (d) => String(state.regions.has(d.properties.region_id)))
    lifted.attr('d', outlines.join('') || null)
    hint.hidden = !!state.regions.size
  }

  function updateChooser() {
    chooser.hidden = state.heat || state.regions.size > 1
    const available = Array.from(features)
      .filter(
        ([id]) => state.regions.has(id) || data.byRegion.get(id)?.some((p) => state.visible(p)),
      )
      .sort(([, a], [, b]) => a.properties.name.localeCompare(b.properties.name, 'sl'))
    updatePicker(chooser.hidden, new Set(available.map(([id]) => id)))
    chooser.replaceChildren(
      new Option(t('map.allRegions'), ''),
      ...available.map(([id, feature]) => new Option(feature.properties.name, id)),
    )
    chooser.value = state.regions.values().next().value ?? ''
  }

  function refreshFilters() {
    plants.filter()
    updateChooser()
    showUnmeasured.checked = state.showUnmeasured
    layers()
    hint.replaceChildren(
      icon('cursor'),
      el('span', '', t(data.plants.some((p) => state.visible(p)) ? 'map.hint' : 'map.filtered')),
    )
    updateRegionOutline()
    draw()
  }

  const navigation = mapNavigation(root, nav, signal, state, {
    bounds: () => bounds,
    center: () => [(width + panelWidth) / 2, height / 2],
    clearHover() {
      plants.clearHover()
      hover.attr('d', null)
    },
    draw,
    reset: () => choose(null),
  })

  /** Fit selected bounds between the chart, controls and legend. */
  function focusRegions(ids: string[]) {
    const boxes = ids.flatMap((id) => {
      const feature = features.get(id)
      return feature ? [path.bounds(feature)] : []
    })
    if (!boxes.length) return
    const x0 = fit.applyX(Math.min(...boxes.map((b) => b[0][0])))
    const x1 = fit.applyX(Math.max(...boxes.map((b) => b[1][0])))
    const y0 = fit.applyY(Math.min(...boxes.map((b) => b[0][1])))
    const y1 = fit.applyY(Math.max(...boxes.map((b) => b[1][1])))
    const left = panelWidth || 12
    const right = width - (panelWidth ? 90 : 54)
    const top = panelWidth ? 72 : filterBar.offsetTop + filterBar.offsetHeight
    const bottom = keys.offsetTop
    const k = Math.max(
      1,
      Math.min(12, (0.82 * (right - left)) / (x1 - x0), (0.82 * (bottom - top)) / (y1 - y0)),
    )
    navigation.animate(
      zoomIdentity
        .translate((left + right - k * (x0 + x1)) / 2, (top + bottom - k * (y0 + y1)) / 2)
        .scale(k),
    )
  }

  const plants = plantLayer(root, projection, data, state, tip, showDetails, (center) => {
    const [x, y] = fit.apply(center)
    const k = Math.min(12, state.transform.k * 2.5)
    navigation.animate(
      zoomIdentity.translate((width + panelWidth) / 2 - x * k, height / 2 - y * k).scale(k),
    )
  })

  /** Fit the cached paths to the available space and preserve the zoomed centre. */
  function resize() {
    const nextWidth = main.clientWidth
    const nextPanelWidth = !desktop() ? 0 : national.offsetWidth + 44
    if (
      width === nextWidth &&
      height === main.clientHeight &&
      desktop() &&
      panelWidth === nextPanelWidth
    ) {
      obstacles = undefined
      draw()
      return
    }
    const initial = width === 0
    const previous = initial
      ? undefined
      : fit.invert(state.transform.invert([(width + panelWidth) / 2, height / 2]))
    obstacles = undefined
    width = nextWidth
    height = main.clientHeight
    const small = !desktop()
    const pad = small ? 54 : Math.max(80, Math.min(width * 0.085, 145))
    panelWidth = nextPanelWidth
    const left = small ? 16 : panelWidth
    const top = small
      ? filterBar.offsetTop + filterBar.offsetHeight + 20
      : Math.max(76, height * 0.09)
    const bottom = small ? 92 : Math.max(100, height * 0.12)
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
      navigation.setTransform(target.scale(zoom))
    } else {
      draw()
    }
  }

  /** Read layout only when controls move, before writing any SVG attributes. */
  function measureControls(): Box[] {
    const { top, left } = main.getBoundingClientRect()
    return [
      filterBar,
      nav,
      hint,
      compass,
      legendButton,
      legendPanel,
      main.querySelector('.map-credit'),
      scale,
      get('.flow-key', main),
      national,
      main.querySelector('.chart-link'),
      main.querySelector('.sources'),
    ]
      .filter((n): n is HTMLElement => n instanceof HTMLElement && !n.hidden)
      .map((n) => {
        const rect = n.getBoundingClientRect()
        return { x: rect.left - left, y: rect.top - top, w: rect.width, h: rect.height }
      })
      .filter((box) => box.w && box.h)
  }

  /** Move the terrain as one layer and position pins and labels in screen pixels. */
  function draw() {
    obstacles ??= measureControls()
    const occupied = [...obstacles]
    const tr = state.transform
    const transform = tr.translate(fit.x, fit.y).scale(fit.k)
    root.classList.toggle('zoomed', tr.k > 1)
    terrain.attr('transform', transform.toString())
    flow.position(transform, tr.k, width, height, panelWidth, occupied)

    const [[left, top], [right, bottom]] = bounds
    const km = tr.k > 5 ? 5 : tr.k > 2 ? 10 : 20
    if (scale.textContent !== `${km} km`) scale.textContent = `${km} km`
    scale.style.width = `${(km * tr.k * fit.k * projection.scale()) / (6371 * Math.cos((46 * Math.PI) / 180))}px`

    plants.draw(transform, occupied, width, height, panelWidth, tr.applyX((left + right) / 2))
    // Keep place names near their anchors, omitting them if the map is crowded.
    neighbors.each(function (d) {
      const w = (this.textContent?.length ?? 0) * 11
      const x = tr.applyX(Math.min(width - w / 2 - 6, left + d.x * (right - left)))
      const y = tr.applyY(top + d.y * (bottom - top))
      const label = select(this)
      for (const shift of [0, -26, 26, -52, 52]) {
        const box = { x: x - w / 2, y: y + shift - 13, w, h: 16 }
        if (box.x < 0 || box.x + w > width || box.y < 0 || box.y + box.h > height) continue
        if (occupied.some((b) => overlaps(box, b))) continue
        label
          .attr('x', x)
          .attr('y', y + shift)
          .attr('display', null)
        occupied.push(box)
        return
      }
      if (!this.hasAttribute('display')) label.attr('display', 'none')
    })
    background.draw(transform, tr.k, width, height, occupied)
  }

  function translate() {
    svg.select('title').text(t('map.title'))
    regions.attr('aria-label', (d) => d.properties.name)
    plants.translate()
    get('span', unmeasured).textContent = t('map.showUnmeasured')
    neighbors.text((d) => t(`map.${d.key}`))
    compass.replaceChildren(el('strong', '', t('map.north')), el('i'))
    legendLabel.textContent = t('map.heatLegend')
    navigation.translate()
    chooser.setAttribute('aria-label', t('map.choose'))
    if (width) refreshFilters()
  }

  updateRegionOutline()
  resize()

  let frame = 0
  const observer = new ResizeObserver(() => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      resize()
    })
  })
  observer.observe(main)
  observer.observe(nav)
  observer.observe(keys)
  observer.observe(legendPanel)
  observer.observe(filterBar)
  observer.observe(national)
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    },
    { once: true },
  )
  return { translate, setPeriod }
}
