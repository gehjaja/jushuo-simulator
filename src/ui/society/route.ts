export function societyRoute() {
  const query = new URLSearchParams(location.search)
  return (
    !query.has('knowledge') &&
    !query.has('study') &&
    (document.documentElement.dataset.society === 'true' || query.has('society'))
  )
}
export function setSocietyRoute(active: boolean) {
  if (!/^https?:$/.test(location.protocol)) return
  const url = new URL(location.href)
  url.searchParams.delete('society')
  url.searchParams.delete('seed')
  url.searchParams.delete('t')
  url.searchParams.delete('resident')
  url.searchParams.delete('compare')
  url.searchParams.delete('audience')
  url.searchParams.delete('checking')
  url.searchParams.delete('inquiry')
  if (active) url.searchParams.set('society', '')
  if (url.href !== location.href) history.replaceState(history.state, '', url)
}
