import { productionHeat, flowLayer, type exchanges } from './layers.ts'
import { geoMercator, geoPath, select, zoom, zoomIdentity, type ZoomTransform } from 'd3'
import { colors, type Dataset, type Plant } from '../data.ts'
import { t } from '../i18n.ts'
import type { State } from '../state.ts'
import { button, dropdown, el, get, icon, tooltip } from '../ui.ts'
import { place, type Box } from './labels.ts'
import { definePins, nearestPins, pin, type SitePoint } from './pins.ts'

export function createMap(
  main: HTMLElement,
  signal: AbortSignal,
  data: Dataset,
  state: State,
  trade: ReturnType<typeof exchanges>,
  open: (plant: Plant) => void,
) {
  const root = get<SVGSVGElement>('#map', main)
  const svg = select(root)
  const tip = tooltip(main)
  const filters = get('#filters', main)
  const card = get('#selection', main)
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
  let expanded = false
  const projected = new Map<string, SitePoint>()
  for (const plant of data.plants) {
    const point = projection(plant.coordinates)
    if (point) projected.set(plant.plant_id, { id: plant.plant_id, x: point[0], y: point[1] })
  }

  const [[west, north], [east, south]] = path.bounds(data.regions)
  let fit = zoomIdentity
  let obstacles: Box[] | undefined
  let nearby = visibleNeighbors()

  function visibleNeighbors() {
    return nearestPins(
      data.plants.filter((p) => state.visible(p)).flatMap((p) => projected.get(p.plant_id) ?? []),
    )
  }

  const features = new Map(data.regions.features.map((f) => [f.properties.region_id, f]))
  const types = Object.keys(colors).filter((key) =>
    data.plants.some((p) => p.source_type === key),
  ) as Plant['source_type'][]

  definePins(root)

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
    .on('click', (_, d) => choose(d.properties.region_id))
  const hover = terrain.append('path').attr('class', 'hover-outline')
  const lifted = terrain.append('path').attr('class', 'lifted').attr('pointer-events', 'none')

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
    .each(function (p) {
      pin(this, p.source_type)
    })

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
    if (expanded && width < 700) {
      expanded = false
      filterPanel()
    }
    state.region = id
    const chooser = main.querySelector<HTMLSelectElement>('.keyboard-select')
    if (chooser) chooser.value = id ?? ''
    highlight(null)
    renderCard()
    draw()
    const region = features.get(id ?? '')
    if (!region) return
    const [x, y] = state.transform.apply(fit.apply(path.centroid(region)))
    const rect = card.getBoundingClientRect()
    const cardTop = rect.top - main.getBoundingClientRect().top
    if (x < rect.right + 16 && y > cardTop - 16) {
      const tr = state.transform
      animate(zoomIdentity.translate(tr.x, tr.y + cardTop - 65 - y).scale(tr.k))
    }
  }

  main.addEventListener(
    'pointerleave',
    (event) => {
      if (
        event.pointerType === 'mouse' &&
        !event.relatedTarget &&
        !event.buttons &&
        !document.querySelector('dialog[open]')
      )
        choose(null)
    },
    { signal },
  )
  svg.on('click.background', (event) => {
    if (event.target === root) choose(null)
  })
  document.addEventListener(
    'keydown',
    (event) => {
      if (!event.defaultPrevented && event.key === 'Escape' && !document.querySelector('dialog[open]'))
        choose(null)
    },
    { signal },
  )

  function renderCard() {
    obstacles = undefined
    const feature = features.get(state.region ?? '')
    lifted.attr('d', feature ? path(feature) : null)
    card.hidden = !feature
    main.classList.toggle('selected', !!feature)
    hint.hidden = !!feature
    if (!feature) return
    const { name, region_id } = feature.properties
    const all = (data.byRegion.get(region_id) ?? []).filter((p) => state.included(p))
    const visible = all.filter((p) => state.visible(p))
    card.replaceChildren(
      button(t('map.clear'), () => choose(null), 'dismiss', 'close'),
      el('small', 'eyebrow', t('map.region')),
      el('h2', '', name),
    )
    if (state.heat) card.append(el('p', '', heat.description(region_id)))
    if (!all.length) card.append(el('p', '', t('map.empty')))
    else {
      card.append(el('p', '', `${t('map.count')} ${all.length}`))
      if (!visible.length) card.append(el('p', '', t('map.filtered')))
      for (const p of visible) {
        const row = button('', () => open(p), 'plant-row')
        row.style.setProperty('--source', colors[p.source_type])
        const text = el('span', '', p.name)
        text.append(el('small', '', t(`sources.${p.source_type}.name`)))
        row.append(icon(p.source_type), text, icon('arrow'))
        card.append(row)
      }
    }
  }

  function filterPanel() {
    obstacles = undefined
    const title = button(
      '',
      () => {
        expanded = !expanded
        filterPanel()
        draw()
        filters.querySelector('button')?.focus()
      },
      'filter-title',
    )
    title.append(icon('layers'), el('strong', '', t('map.legend')), icon('down'))
    title.setAttribute('aria-expanded', String(expanded || width >= 700))
    title.disabled = width >= 700
    filters.classList.toggle('expanded', expanded)
    filters.setAttribute('aria-label', t('map.filters'))
    filters.replaceChildren(title)
    hint.replaceChildren(
      icon('cursor'),
      el('span', '', t(state.sources.size ? 'map.hint' : 'map.filtered')),
    )
    for (const source of types) {
      const on = state.sources.has(source)
      const row = button(
        '',
        () => {
          if (on) state.sources.delete(source)
          else state.sources.add(source)
          refreshFilters(source)
        },
        'filter',
      )
      row.dataset.source = source
      row.style.setProperty('--source', colors[source])
      row.setAttribute('aria-pressed', String(on))
      row.append(icon(source), el('span', '', t(`sources.${source}.name`)), icon('check'))
      filters.append(row)
    }
    if (state.sources.size !== types.length)
      filters.append(
        button(
          t('map.resetFilters'),
          () => {
            state.sources = new Set(types)
            refreshFilters()
          },
          'reset-filters',
        ),
      )
  }

  function refreshFilters(source?: string) {
    highlight(null)
    nearby = visibleNeighbors()
    layers()
    filterPanel()
    renderCard()
    draw()
    if (source)
      filters
        .querySelector<HTMLButtonElement>(`[data-source="${source}"]`)
        ?.focus({ preventScroll: true })
  }

  const slider = el('input')
  slider.type = 'range'
  slider.min = '1'
  slider.max = '12'
  slider.step = '0.01'
  const behavior = zoom<SVGSVGElement, unknown>()
    .scaleExtent([1, 12])
    .constrain((transform) => {
      const [[x0, y0], [x1, y1]] = bounds
      const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
      const x = clamp(transform.x, width * 0.32 - x1 * transform.k, width * 0.68 - x0 * transform.k)
      const y = clamp(transform.y, height * 0.32 - y1 * transform.k, height * 0.68 - y0 * transform.k)
      return zoomIdentity.translate(x, y).scale(transform.k)
    })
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
  slider.oninput = () => svg.call(behavior.scaleTo, Number(slider.value))

  function animate(target: ZoomTransform) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) svg.call(behavior.transform, target)
    else svg.transition().duration(260).call(behavior.transform, target)
  }

  function zoomBy(factor: number) {
    const tr = state.transform
    const k = Math.max(1, Math.min(12, tr.k * factor))
    const [x, y] = tr.invert([width / 2, height / 2])
    animate(
      behavior.constrain()(
        zoomIdentity.translate(width / 2 - x * k, height / 2 - y * k).scale(k),
        [
          [0, 0],
          [width, height],
        ],
        behavior.translateExtent(),
      ),
    )
  }

  /** Fit the cached paths to the available space and preserve the zoomed centre. */
  function resize() {
    if (width === main.clientWidth && height === main.clientHeight) return
    const initial = width === 0
    const previous = initial ? undefined : fit.invert(state.transform.invert([width / 2, height / 2]))
    const wasSmall = width < 700
    obstacles = undefined
    width = main.clientWidth
    height = main.clientHeight
    const small = width < 700
    const pad = small ? 29 : Math.min(width * 0.085, 145)
    const left = width >= 980 ? Math.max(266, pad + 80) : width >= 700 ? 232 : pad
    const top = small ? Math.min(115, height * 0.17) : Math.max(28, height * 0.055)
    const bottom = small ? Math.min(80, height * 0.13) : Math.max(86, height * 0.12)
    const availableWidth = Math.max(1, width - left - pad)
    const availableHeight = Math.max(80, height - top - bottom)
    const k = Math.min(availableWidth / (east - west), availableHeight / (south - north))
    const x = left + (availableWidth - (east + west) * k) / 2
    const y = top + (availableHeight - (north + south) * k) / 2
    fit = zoomIdentity.translate(x, y).scale(k)
    bounds = [fit.apply([west, north]), fit.apply([east, south])]

    if (initial || wasSmall !== small) filterPanel()

    if (previous && state.transform.k > 1) {
      const [cx, cy] = fit.apply(previous)
      const zoom = state.transform.k
      svg.call(
        behavior.transform,
        zoomIdentity.translate(width / 2 - cx * zoom, height / 2 - cy * zoom).scale(zoom),
      )
    } else {
      draw()
    }
  }

  /** Read layout only when controls move, before writing any SVG attributes. */
  function measureControls(): Box[] {
    const top = main.getBoundingClientRect().top
    return [filters, card, nav, hint, compass, legend, unmeasured]
      .filter((n) => !n.hidden)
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
    const size = width < 700 ? 0.78 : 1

    pins.each(function (p) {
      const point = projected.get(p.plant_id)
      if (!point) return
      const [x, y] = transform.apply([point.x, point.y])
      const visible = state.visible(p) && x >= 0 && x <= width && y >= 0 && y <= height
      const group = select(this).attr('display', visible ? null : 'none')
      if (!visible) return
      // Try other angles when several plants share a small area. Keep each tip at its site.
      const pair = nearby.get(p.plant_id)
      const preferred = pair
        ? pair.direction * Math.max(0, 39 - ((pair.distance * transform.k) / size) * 0.65)
        : 0
      const headAt = (angle: number): [number, number] => {
        const radians = (angle * Math.PI) / 180
        return [x + 30 * size * Math.sin(radians), y - 30 * size * Math.cos(radians)]
      }
      let angle = preferred
      let bestClearance = -1
      for (const candidate of [preferred, 0, -40, 40, -75, 75, -110, 110, -145, 145, 180]) {
        const [hx, hy] = headAt(candidate)
        if (hx < 0 || hx > width || hy < 0 || hy > height) continue
        let clearance = Infinity
        for (const [px, py] of positions.values())
          clearance = Math.min(clearance, Math.hypot(px - hx, py - hy))
        if (clearance > bestClearance) {
          angle = candidate
          bestClearance = clearance
        }
        if (clearance >= 26 * size) break
      }
      group.attr('transform', `translate(${x},${y}) scale(${size}) rotate(${angle})`)
      const [hx, hy] = headAt(angle)
      positions.set(p.plant_id, [hx, hy])
      occupied.push({
        x: Math.min(hx, x) - 15,
        y: Math.min(hy - 16, y),
        w: Math.abs(hx - x) + 30,
        h: Math.max(hy + 16, y + 4) - Math.min(hy - 16, y),
      })
    })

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
      const pair = nearby.get(p.plant_id)
      const preferLeft =
        pair && pair.distance * transform.k < 60 ? pair.direction < 0 : x < tr.applyX((left + right) / 2)
      let rect = place(x, y, Math.ceil(label.length * 7.5 + 17), width, height, occupied, preferLeft)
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
      group.select('rect').attr('x', rect.x).attr('y', rect.y).attr('width', rect.w).attr('height', 26)
      const text = group.select('text')
      if (text.text() !== label) text.text(label)
      text.attr('x', rect.x + rect.w / 2).attr('y', rect.y + 13)
    })
  }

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
      button(
        t('map.reset'),
        () => {
          choose(null)
          animate(zoomIdentity)
        },
        'panel',
        'reset',
      ),
    )

    const chooser = dropdown(
      t('map.choose'),
      [
        ['', t('map.choose')],
        ...Array.from(features, ([id, f]): [string, string] => [id, f.properties.name]).sort((a, b) =>
          a[1].localeCompare(b[1], 'sl'),
        ),
      ],
      state.region ?? '',
      (key) => {
        choose(key || null)
        const feature = features.get(key)
        if (feature) {
          const [x, y] = fit.apply(path.centroid(feature))
          animate(zoomIdentity.translate(width / 2 - 3 * x, height / 2 - 3 * y).scale(3))
        }
      },
    )
    chooser.className = 'keyboard-select'
    main.querySelector('.keyboard-select')?.remove()
    main.prepend(chooser)
    if (width) refreshFilters()
  }

  renderCard()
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
