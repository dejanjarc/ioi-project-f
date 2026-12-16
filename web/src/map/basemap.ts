import { geoPath, select, type GeoProjection, type ZoomTransform } from 'd3'
import streams from '../../../data/rivers.json'
import { el } from '../ui.ts'
import { overlaps, type Box } from './labels.ts'

export function basemap(main: HTMLElement, terrain: SVGGElement, projection: GeoProjection) {
  const path = geoPath(projection)
  const rivers = select(terrain).append('g').attr('class', 'rivers')
  const labels = select(main).select('svg#map').append('g').attr('class', 'river-labels')
  const names = Object.entries(streams).map(([name, coordinates]) => {
    rivers.append('path').attr('d', path({ type: 'MultiLineString', coordinates }))
    const points = coordinates
      .flat()
      .map((p) => projection(p as [number, number]))
      .filter((p) => p !== null)
    const text = labels.append('text').text(name)
    return { name, points, text }
  })

  const credit = el('a', 'map-credit')
  credit.target = '_blank'
  credit.rel = 'noopener'
  main.append(credit)
  credit.textContent = '© OpenStreetMap · OpenFreeMap'
  credit.href = 'https://www.openstreetmap.org/copyright'
  return {
    draw(transform: ZoomTransform, width: number, height: number, occupied: Box[]) {
      for (const { name, points, text } of names) {
        text.attr('display', 'none')
        const w = name.length * 7 + 4
        // Search outwards from the middle of the river for an unobstructed label.
        for (let i = 0; i < points.length; i += 1) {
          const index = Math.floor(points.length / 2) + (i % 2 ? -(i + 1) / 2 : i / 2)
          const [cx, cy] = transform.apply(points[index])
          const box = { x: cx - w / 2, y: cy - 19, w, h: 16 }
          if (box.x < 4 || box.y < 4 || box.x + w > width - 4 || cy > height) continue
          if (occupied.some((other) => overlaps(box, other))) continue
          occupied.push(box)
          text
            .attr('display', null)
            .attr('x', cx)
            .attr('y', cy - 6)
          break
        }
      }
    },
  }
}
