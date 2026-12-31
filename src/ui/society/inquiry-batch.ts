import { batchPoint, type BatchPlan, type Measurement } from '../../society/inquiry-study.ts'
import WorkerFactory from './inquiry-worker.ts?worker&inline'

type Notice = { rows: Measurement[] } | { completed: number } | { error: string } | { local: true }

// The offline file also works in a browser which forbids Blob workers.
// Yield between complete seeds. Partial rows are never published.
export function beginBatch(plan: BatchPlan, update: (data: Notice) => void) {
  let worker: Worker | undefined
  let timer: number | undefined
  let cancelled = false
  function stop() {
    cancelled = true
    worker?.terminate()
    window.clearTimeout(timer)
  }
  function fallback() {
    if (cancelled || timer !== undefined) return
    worker?.terminate()
    worker = undefined
    const rows: Measurement[] = []
    update({ local: true })
    update({ completed: 0 })
    function next() {
      if (cancelled) return
      try {
        rows.push(batchPoint(plan, rows.length))
        if (rows.length === plan.total) update({ rows })
        else {
          update({ completed: rows.length })
          timer = window.setTimeout(next, 0)
        }
      } catch (e) {
        update({ error: (e as Error).message })
      }
    }
    timer = window.setTimeout(next, 0)
  }
  try {
    const agent = (worker = new WorkerFactory())
    agent.onmessage = ({ data }) => {
      if (!cancelled && worker === agent) update(data)
    }
    agent.onerror = (e) => {
      e.preventDefault()
      fallback()
    }
    agent.postMessage(plan)
  } catch {
    fallback()
  }
  return stop
}
