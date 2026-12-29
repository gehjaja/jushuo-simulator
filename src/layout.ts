type Point = { x: number; y: number }
type Bounds = { width: number; height: number }

function trim(p: Point, control: Point, radius: number, arrow: boolean) {
  const distance = Math.hypot(control.x - p.x, control.y - p.y) || 1
  const x = (control.x - p.x) / distance,
    y = (control.y - p.y) / distance
  const label = y > 0.8 ? 18 : y > 0.69 ? 6 : 0
  const gap = Math.min(distance * 0.9, radius + label + (arrow ? 4 : 1))
  return { x: p.x + x * gap, y: p.y + y * gap }
}

// Use a shallow arc unless that would put an arrow through an unrelated portrait.
// Faint background edges need no obstacle search.
export function linkPath(
  points: Point[],
  from: number,
  to: number,
  radius: number,
  bounds: Bounds,
  bend: number,
  active = true,
) {
  const a = points[from],
    b = points[to]
  const dx = b.x - a.x,
    dy = b.y - a.y
  const length = Math.hypot(dx, dy) || 1
  const pulls = [bend]
  if (active) {
    pulls.push(-bend, 0)
    for (let n = 30; n <= Math.min(length, 150); n += 12) pulls.push(n, -n)
  }
  let best = Infinity,
    route = ''
  for (const pull of pulls) {
    let cost = Math.abs(pull - bend) * 0.01
    const control = { x: (a.x + b.x) / 2 - (dy / length) * pull, y: (a.y + b.y) / 2 + (dx / length) * pull }
    const start = trim(a, control, radius, false),
      end = trim(b, control, radius, bend !== 0)
    if (active) {
      for (let i = 0; i <= 16 && cost < best; i++) {
        const t = i / 16,
          s = 1 - t
        const x = start.x * s * s + 2 * t * s * control.x + t * t * end.x
        const y = start.y * s * s + 2 * t * s * control.y + t * t * end.y
        if (x < 5 || y < 5 || x > bounds.width - 5 || y > bounds.height - 5) cost += 100
        for (const p of points) {
          if (p === a || p === b || Math.abs(x - p.x) > radius + 10) continue
          const d = (x - p.x) ** 2 + (y - p.y) ** 2
          if (d < (radius + 8) ** 2) cost += 4 + (radius + 8 - Math.sqrt(d)) * 2
          if (y > p.y + radius && y < p.y + radius + 21 && Math.abs(p.x - x) < 21) cost += 8
        }
      }
    }
    if (cost < best) {
      best = cost
      route = `M${start.x} ${start.y} Q${control.x} ${control.y} ${end.x} ${end.y}`
    }
    if (best === 0) break
  }
  return route
}
