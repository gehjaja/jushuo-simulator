import { batchPoint, type BatchPlan, type Measurement } from '../../society/inquiry-study.ts'

self.onmessage = ({ data }: { data: BatchPlan }) => {
  try {
    const rows: Measurement[] = []
    for (let i = 0; i < data.total; i++) {
      rows.push(batchPoint(data, i))
      if (i % 2 === 1) self.postMessage({ completed: i + 1 })
    }
    self.postMessage({ rows })
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
