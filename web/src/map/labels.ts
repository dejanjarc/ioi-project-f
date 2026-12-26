export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export function overlaps(a: Box, b: Box, spacing = 4) {
  return (
    a.x < b.x + b.w + spacing &&
    a.x + a.w + spacing > b.x &&
    a.y < b.y + b.h + spacing &&
    a.y + a.h + spacing > b.y
  )
}

/** Try progressively wider rings of label positions in a stable order. */
export function place(
  x: number,
  y: number,
  w: number,
  width: number,
  height: number,
  occupied: Box[],
  preferLeft: boolean,
  maxLeader = Infinity,
) {
  const h = 26
  const side = preferLeft ? -1 : 1
  const directions = [
    [side, 0],
    [-side, 0],
    [0, -1],
    [0, 1],
    [side, -1],
    [-side, -1],
    [side, 1],
    [-side, 1],
  ]
  for (const gap of [22, 44, 75, 110, 150]) {
    for (const [dx, dy] of directions) {
      if (Math.hypot(dx, dy) * gap > maxLeader) continue
      const left = x + dx * (gap + w / 2) - w / 2
      const top = y + dy * (gap + h / 2) - h / 2
      const rect = { x: left, y: top, w, h }
      if (left < 6 || left + w > width - 6 || top < 5 || top + h > height - 5) continue
      if (!occupied.some((b) => overlaps(b, rect))) return rect
    }
  }
}

export function centeredBox(
  x: number,
  y: number,
  w: number,
  h: number,
  width: number,
  height: number,
): Box {
  return {
    x: Math.max(6, Math.min(x - w / 2, width - w - 6)),
    y: Math.max(6, Math.min(y - h / 2, height - h - 6)),
    w,
    h,
  }
}

/** Fill irregular gaps between controls and markers when radial positions are occupied. */
export function nearestSpace(
  x: number,
  y: number,
  w: number,
  h: number,
  width: number,
  height: number,
  occupied: Box[],
  maxLeader = Infinity,
  spacing = 4,
) {
  const { x: left, y: top } = centeredBox(x, y, w, h, width, height)
  const rows = new Set([top, 6, height - h - 6])
  for (const box of occupied) {
    rows.add(box.y - h - spacing)
    rows.add(box.y + box.h + spacing)
  }

  let best: Box | undefined
  let distance = Infinity
  for (const row of rows) {
    if (row < 6 || row + h > height - 6 || Math.abs(row - top) >= distance) continue
    const blocked = occupied.filter((b) => b.y < row + h + spacing && b.y + b.h + spacing > row)
    const columns = [left, ...blocked.flatMap((b) => [b.x - w - spacing, b.x + b.w + spacing])]
    for (const column of columns) {
      if (column < 6 || column + w > width - 6) continue
      const d = Math.hypot(column - left, row - top)
      if (d >= distance) continue
      // Only the distance to the edge of the box is visible as a leader.
      const dx = Math.max(column - x, x - column - w, 0)
      const dy = Math.max(row - y, y - row - h, 0)
      if (Math.hypot(dx, dy) > maxLeader) continue
      const candidate = { x: column, y: row, w, h }
      if (blocked.some((b) => overlaps(candidate, b, spacing))) continue
      best = candidate
      distance = d
    }
  }
  return best
}
