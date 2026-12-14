import { color, quadtree, select } from 'd3'
import { colors, type Source } from '../data.ts'

/** Share gradient definitions between all pins of a technology. */
export function definePins(svg: SVGSVGElement) {
  const defs = select(svg).append('defs')
  const steel = defs.append('linearGradient').attr('id', 'steel')
  for (const [offset, c] of ['#465666', '#dce6ed', '#526674'].entries()) {
    steel
      .append('stop')
      .attr('offset', offset / 2)
      .attr('stop-color', c)
  }

  for (const [key, base] of Object.entries(colors)) {
    const gradient = defs
      .append('radialGradient')
      .attr('id', key)
      .attr('cx', '34%')
      .attr('cy', '25%')
      .attr('r', '76%')
    for (const [offset, c] of [
      [0, '#ffffff'],
      [0.18, color(base)?.brighter(1.3)],
      [0.55, base],
      [1, color(base)?.darker(1.4)],
    ] as const) {
      gradient.append('stop').attr('offset', offset).attr('stop-color', String(c))
    }
  }
}

export function pin(root: SVGGElement, source: Source) {
  const g = select(root)
  g.append('ellipse')
    .attr('rx', 8)
    .attr('ry', 2.4)
    .attr('cx', 4)
    .attr('fill', '#20354b50')
    .style('filter', 'blur(1.3px)')
  const body = g.append('g').attr('class', 'body')
  body.append('path').attr('d', 'M-2.1,-30 H2.1 L1,-4 L0,0 L-1,-4Z').attr('fill', 'url(#steel)')
  body
    .append('circle')
    .attr('cy', -30)
    .attr('r', 12)
    .attr('fill', `url(#${source})`)
    .attr('class', 'head')
  body.insert('circle', ':first-child').attr('cy', -30).attr('r', 16).attr('fill', 'transparent')
}

export type SitePoint = { id: string; x: number; y: number }

/** Compute neighbours in projection space so resizing and zooming need no new searches. */
export function nearestPins(points: SitePoint[]) {
  const tree = quadtree<SitePoint>()
    .x((p) => p.x)
    .y((p) => p.y)
    .addAll(points)
  const nearby = new Map<string, { distance: number; direction: number }>()

  for (const point of points) {
    tree.remove(point)
    const other = tree.find(point.x, point.y)
    tree.add(point)
    if (!other) continue

    const dx = point.x - other.x
    const dy = point.y - other.y
    const direction = Math.sign(dx || dy || point.id.localeCompare(other.id))
    nearby.set(point.id, { distance: Math.hypot(dx, dy), direction })
  }
  return nearby
}
