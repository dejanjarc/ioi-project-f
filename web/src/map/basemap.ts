import { geoPath, select, type GeoProjection, type ZoomTransform } from 'd3'
import rivers from '../../../data/rivers.json'
import waterways from '../../../data/waterways.json'
import { el } from '../ui.ts'
import { overlaps, type Box } from './labels.ts'

/** Prepare anchors along each reach without joining disconnected line segments. */
function anchors(lines: number[][][], project: GeoProjection) {
  const points: [number, number][] = []
  for (const line of lines) {
    let last: [number, number] | null = null
    for (const point of line) {
      const current = project(point as [number, number])
      if (!current) continue
      if (last) {
        const dx = current[0] - last[0]
        const dy = current[1] - last[1]
        const distance = Math.hypot(dx, dy)
        if (distance < 1) continue
        for (let step = 2; step < distance; step += 2) {
          points.push([last[0] + (step * dx) / distance, last[1] + (step * dy) / distance])
        }
      }
      points.push(current)
      last = current
    }
  }
  return points
}

export function basemap(main: HTMLElement, terrain: SVGGElement, projection: GeoProjection) {
  const path = geoPath(projection)
  const lines = select(terrain).append('g').attr('class', 'rivers')
  const labels = select(main).select('svg#map').append('g').attr('class', 'river-labels')
  const names = Object.entries({ ...rivers, ...waterways }).map(([name, coordinates]) => {
    const geometry = { type: 'MultiLineString' as const, coordinates }
    const minor = Object.hasOwn(waterways, name)
    lines
      .append('path')
      .classed('tributary', minor)
      .attr('data-river', name)
      .attr('d', path(geometry))

    const [[left, top], [right, bottom]] = path.bounds(geometry)
    const span = Math.hypot(right - left, bottom - top)
    const candidates = anchors(coordinates, projection)
    const distance = ([x, y]: [number, number]) =>
      (x - (left + right) / 2) ** 2 + (y - (top + bottom) / 2) ** 2
    candidates.sort((a, b) => distance(a) - distance(b))
    const text = labels.append('text').text(name)
    return { span, left, top, right, bottom, candidates, text, w: name.length * 7 + 4, last: 0 }
  })
  // Larger rivers get first choice of space, after the controls and plant labels.
  names.sort((a, b) => b.span - a.span)

  const credit = el('a', 'map-credit')
  credit.target = '_blank'
  credit.rel = 'noopener'
  main.append(credit)
  credit.textContent = '© DRSV, CC BY 4.0'
  credit.href = 'https://podatki.gov.si/dataset/hidrografija1'
  return {
    draw(transform: ZoomTransform, zoom: number, width: number, height: number, occupied: Box[]) {
      const placed: Box[] = []
      const [x0, y0] = transform.invert([0, 0])
      const [x1, y1] = transform.invert([width, height])
      for (const river of names) {
        const { candidates, text, span, w, left, top, right, bottom } = river
        // At close range even a very short stream can have room for its name.
        const small = zoom < 8 && span * transform.k < Math.max(55, w * 0.75)
        if (small || right < x0 || left > x1 || bottom < y0 || top > y1) {
          if (!text.attr('display')) text.attr('display', 'none')
          river.last = 0
          continue
        }

        // Try the previous position first, then both banks from the centre out.
        let visible = false
        for (let i = 0; i < candidates.length * 2; i++) {
          const index = i === 0 ? river.last : i <= river.last ? i - 1 : i
          const point = candidates[Math.floor(index / 2)]
          const cx = transform.applyX(point[0])
          const cy = transform.applyY(point[1])
          const y = cy + (index % 2 ? 4 : -20)
          if (cx < 4 + w / 2 || cx > width - 4 - w / 2 || y < 4 || y + 20 > height) continue
          const box = { x: cx - w / 2, y, w, h: 16 }
          if (occupied.some((other) => overlaps(box, other))) continue
          if (placed.some((other) => overlaps(box, other))) continue
          placed.push({ x: box.x - 26, y: y - 20, w: w + 52, h: box.h + 40 })
          visible = true
          river.last = index
          if (text.attr('display')) text.attr('display', null)
          text.attr('x', cx).attr('y', y + 12)
          break
        }
        if (!visible && !text.attr('display')) text.attr('display', 'none')
      }
    },
  }
}
