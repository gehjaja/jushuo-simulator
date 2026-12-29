import { createStudy, type StudyJob } from '../custom-study.ts'

// Each worker handles one request. The UI terminates it on completion or cancel.
self.onmessage = ({ data }: MessageEvent<StudyJob>) => {
  const advance = createStudy(data)
  for (;;) {
    const update = advance(75)
    self.postMessage(update)
    if (update.kind !== 'progress') return
  }
}
