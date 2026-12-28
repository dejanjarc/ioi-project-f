import { select, type ZoomTransform } from 'd3'
import { colors, type Plant } from '../data.ts'
import { t } from '../i18n.ts'
import { icon, type tooltip } from '../ui.ts'
import { connector, nearestSpace, type Box } from './labels.ts'

const widthPx = 56
const heightPx = 36

type Point = [number, number]
interface Cluster {
  center: Point
  members: Plant[]
}

/** Distances use screen pixels, so panning cannot change membership. */
export function groupPlants(plants: Plant[], points: Map<string, Point>, scale: number) {
  const groups: Cluster[] = []
  const ordered = [...plants].sort((a, b) => a.plant_id.localeCompare(b.plant_id, 'en'))
  for (const plant of ordered) {
    const point = points.get(plant.plant_id)
    if (!point) continue
    const [x, y] = point
    const nearby = groups.find(
      ({ center, members }) =>
        members[0].source_type === plant.source_type &&
        Math.hypot(center[0] - x, center[1] - y) * scale < 72,
    )
    if (!nearby) {
      groups.push({ center: [x, y], members: [plant] })
      continue
    }
    nearby.members.push(plant)
    nearby.center[0] += (x - nearby.center[0]) / nearby.members.length
    nearby.center[1] += (y - nearby.center[1]) / nearby.members.length
  }
  return groups.filter(({ members }) => members.length > 1)
}

export function clusterLayer(
  root: SVGSVGElement,
  tip: ReturnType<typeof tooltip>,
  expand: (center: Point) => void,
) {
  const layer = select(root).append('g')
  function activate(group: Cluster) {
    tip.hide()
    expand(group.center)
  }
  return (
    groups: Cluster[],
    transform: ZoomTransform,
    occupied: Box[],
    width: number,
    height: number,
    zoomed: boolean,
  ) => {
    layer
      .selectAll<SVGGElement, Cluster>('g.cluster')
      .data(groups, (d) => d.members[0].plant_id)
      .join((enter) => {
        const node = enter
          .append('g')
          .attr('class', 'cluster')
          .attr('role', 'button')
          .attr('tabindex', 0)
          .on('click', (_, d) => activate(d))
          .on('keydown', (event, d) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              activate(d)
            }
          })
          .on('pointerenter focus', function () {
            const box = this.getBoundingClientRect()
            tip.show(box.x, box.y, this.getAttribute('aria-label') ?? '')
          })
          .on('pointerleave blur', tip.hide)
        node.append('line').attr('class', 'casing')
        node.append('line').attr('class', 'leader')
        node
          .append('rect')
          .attr('x', -widthPx / 2)
          .attr('y', -heightPx / 2)
          .attr('width', widthPx)
          .attr('height', heightPx)
          .attr('rx', heightPx / 2)
        node
          .append((d) => icon(d.members[0].source_type))
          .attr('width', 21)
          .attr('height', 21)
          .attr('x', -22)
          .attr('y', -10.5)
        node.append('text').attr('x', 11).attr('dy', '0.35em').attr('text-anchor', 'middle')
        return node
      })
      .each(function ({ center, members }) {
        const [x, y] = transform.apply(center)
        const source = members[0].source_type
        const node = select(this)
        let box = nearestSpace(
          x,
          y,
          widthPx,
          heightPx,
          width,
          height,
          occupied,
          zoomed ? 36 : Infinity,
        )
        if (!box && !zoomed)
          box = nearestSpace(x, y, widthPx, heightPx, width, height, occupied, Infinity, 0)
        if (!box) {
          node.attr('display', 'none')
          return
        }
        node.attr('display', null)
        const cx = box.x + box.w / 2
        const cy = box.y + box.h / 2
        const route = connector({ x, y, w: 0, h: 0 }, box, occupied)
        if (route) occupied.push(...route.sections)
        occupied.push(box)
        node
          .attr('transform', `translate(${cx},${cy})`)
          .attr('data-members', members.map((plant) => plant.plant_id).join(' '))
          .style('--source', colors[source])
          .attr(
            'aria-label',
            t('map.cluster', { source: t(`sources.${source}.name`), count: members.length }),
          )
        node
          .selectAll('line')
          .attr('display', route ? null : 'none')
          .attr('x1', route ? route.endX - cx : 0)
          .attr('y1', route ? route.endY - cy : 0)
          .attr('x2', x - cx)
          .attr('y2', y - cy)
        node.select('text').text(members.length)
      })
  }
}
