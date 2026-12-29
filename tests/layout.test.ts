import assert from 'node:assert/strict'
import test from 'node:test'
import { linkPath } from '../src/layout.ts'

function samples(path: string) {
  const [x1, y1, cx, cy, x2, y2] = path.slice(1).split(/[ Q]+/).map(Number)
  return Array.from({ length: 101 }, (_, i) => {
    const t = i / 100
    return {
      x: (1 - t) ** 2 * x1 + 2 * t * (1 - t) * cx + t * t * x2,
      y: (1 - t) ** 2 * y1 + 2 * t * (1 - t) * cy + t * t * y2,
    }
  })
}

test('an active path routes around a resident and label covering its midpoint', () => {
  const points = [
    { x: 100, y: 75 },
    { x: 160, y: 150 },
    { x: 220, y: 225 },
  ]
  const path = linkPath(points, 0, 2, 24, { width: 400, height: 300 }, 12)
  for (const p of samples(path)) {
    assert.ok(Math.hypot(p.x - 160, p.y - 150) >= 28, 'the middle portrait hides the edge')
    assert.ok(Math.abs(p.x - 160) > 17 || p.y < 176 || p.y > 192, 'the name covers the edge')
    assert.ok(Math.hypot(p.x - 220, p.y - 225) >= 24, 'the arrowhead overlaps its destination')
  }
})

test('a tall mobile path avoids the top border and a third portrait', () => {
  const points = [
    { x: 48, y: 30 },
    { x: 226, y: 30 },
    { x: 134, y: 29 },
  ]
  const path = linkPath(points, 0, 1, 15, { width: 300, height: 540 }, -12)
  for (const p of samples(path)) {
    assert.ok(p.y >= 4)
    assert.ok(Math.hypot(p.x - 134, p.y - 29) >= 17)
  }
})
