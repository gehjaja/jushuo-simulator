import { lazy, Suspense, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { openPropagation } from './propagation-session.ts'
import { societyRoute, setSocietyRoute } from './ui/society/route.ts'
import './styles.css'
import './ui/society/society.css'
import './ui/Responsive.css'
import './ui/Batch.css'
import './ui/Knowledge.css'

const Propagation = lazy(() => import('./App.tsx'))
const Society = lazy(() => import('./ui/society/SocietyApp.tsx').then((m) => ({ default: m.SocietyApp })))
const firstSession = societyRoute() ? null : openPropagation()

function Workspace() {
  const [social, setSocial] = useState(!firstSession)
  // Keep an already opened propagation experiment in memory on a round trip,
  // but never read or save it during a direct visit to the social lab.
  const [propagation, remember] = useState(firstSession)
  function leave() {
    setSocietyRoute(false)
    if (!propagation) remember(openPropagation())
    setSocial(false)
  }
  return (
    <Suspense
      fallback={
        <main role="status" className="sx-loading">
          正在打开实验室…
        </main>
      }
    >
      {propagation && <Propagation initial={propagation} hidden={social} enter={() => setSocial(true)} />}
      {social && <Society exit={leave} />}
    </Suspense>
  )
}
createRoot(document.getElementById('root')!).render(<Workspace />)
