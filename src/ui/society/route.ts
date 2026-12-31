export function societyRoute() {
  const query = new URLSearchParams(location.search)
  return (
    !query.has('knowledge') &&
    !query.has('study') &&
    !query.has('propagation') &&
    (document.documentElement.dataset.society === 'true' || query.has('society') || query.has('story'))
  )
}
const experimentKeys = ['seed', 't', 'resident', 'compare', 'audience', 'checking', 'inquiry']

// A bare Pages link starts the story. Links into a specific experiment and
// the return from the propagation lab always open the requested workspace.
export function storyRoute() {
  const query = new URLSearchParams(location.search)
  return (
    (document.documentElement.dataset.story === 'true' || query.has('story')) &&
    !query.has('propagation') &&
    !query.has('society') &&
    !experimentKeys.some((key) => query.has(key))
  )
}
export function setSocietyRoute(active: boolean, story = false) {
  if (!/^https?:$/.test(location.protocol)) return
  const url = new URL(location.href)
  const socialHome = document.documentElement.dataset.society === 'true'
  url.searchParams.delete('propagation')
  url.searchParams.delete('society')
  if (url.searchParams.get('story') === 'trace') url.searchParams.delete('student')
  url.searchParams.delete('story')
  for (const key of experimentKeys) url.searchParams.delete(key)
  const storyHome = document.documentElement.dataset.story === 'true'
  if (active && story && !storyHome) url.searchParams.set('story', '')
  if (active && !story && (!socialHome || storyHome)) url.searchParams.set('society', '')
  if (!active && socialHome) url.searchParams.set('propagation', '')
  if (url.href !== location.href) history.replaceState(history.state, '', url)
}
