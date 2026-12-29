import { createSociety } from '../../society/engine.ts'
import { launch, progress, type Plan } from '../../society/parallel.ts'
import type { Config } from '../../society/types.ts'
import { trial, type Trial } from '../../society/study.ts'

self.onmessage = ({ data }: { data: { config: Config; plan: Plan } }) => {
  try {
    const rows: Trial[] = []
    for (let seed = 0; seed < 100; seed++) {
      rows.push(trial(progress(launch(createSociety({ ...data.config, seed }), 0, data.plan))))
      if (seed % 2 === 1) self.postMessage({ completed: seed + 1 })
    }
    self.postMessage({ rows })
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
