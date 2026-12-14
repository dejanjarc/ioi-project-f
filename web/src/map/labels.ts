export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.w + 4 && a.x + a.w + 4 > b.x && a.y < b.y + b.h + 4 && a.y + a.h + 4 > b.y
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
      const left = x + dx * (gap + w / 2) - w / 2
      const top = y + dy * (gap + h / 2) - h / 2
      const rect = { x: left, y: top, w, h }
      if (left < 6 || left + w > width - 6 || top < 5 || top + h > height - 5) continue
      if (!occupied.some((b) => overlaps(b, rect))) return rect
    }
  }
}
