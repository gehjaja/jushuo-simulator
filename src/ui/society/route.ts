export function societyRoute() {
  const query = new URLSearchParams(location.search)
  return (
    !query.has('knowledge') &&
    !query.has('study') &&
    !query.has('propagation') &&
    (document.documentElement.dataset.society === 'true' || query.has('society'))
  )
}
export function setSocietyRoute(active: boolean) {
  if (!/^https?:$/.test(location.protocol)) return
  const url = new URL(location.href)
  const socialHome = document.documentElement.dataset.society === 'true'
  url.searchParams.delete('propagation')
  url.searchParams.delete('society')
  url.searchParams.delete('seed')
  url.searchParams.delete('t')
  url.searchParams.delete('resident')
  url.searchParams.delete('compare')
  url.searchParams.delete('audience')
  url.searchParams.delete('checking')
  url.searchParams.delete('inquiry')
  if (active && !socialHome) url.searchParams.set('society', '')
  if (!active && socialHome) url.searchParams.set('propagation', '')
  if (url.href !== location.href) history.replaceState(history.state, '', url)
}
