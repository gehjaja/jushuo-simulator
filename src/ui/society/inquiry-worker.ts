import { measure, seedStart, type Measurement } from '../../society/inquiry-study.ts'
import type { Book } from '../../society/types.ts'

self.onmessage = ({ data }: { data: { base: Book; actor: number; topic: number } }) => {
  try {
    const rows: Measurement[] = []
    for (let seed = 0; seed < 100; seed++) {
      rows.push(measure(seedStart(data.base, seed), data.actor, data.topic))
      if (seed % 2 === 1) self.postMessage({ completed: seed + 1 })
    }
    self.postMessage({ rows })
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
