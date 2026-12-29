import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import {
  Maximize,
  Minimize,
  Minus,
  Plus,
  Search,
  X,
  Network as NetworkIcon,
  Share2,
  Megaphone,
  Pencil,
  HelpCircle,
} from 'lucide-react'
import { linkPath } from '../layout.ts'
import { trace } from '../core/metrics.ts'
import type { Message, World } from '../core/types.ts'
import { Avatar } from './Avatar.tsx'
import { IconButton, pct } from './common.tsx'

const states = { origin: '事件源', heard: '已知晓', altered: '篡改', doubted: '质疑', idle: '未触达' }
const links = { friend: '朋友', stranger: '陌生人', hostile: '敌对' }
const colors = {
  heard: '#8765ed',
  altered: '#f59446',
  doubted: '#20b399',
  friend: '#785de4',
  stranger: '#9ba7be',
  hostile: '#ee6575',
}
type Props = { world: World; topic: number; inspect: (id: number) => void; playing: boolean }

function useSize() {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 900, h: 440 })
  useLayoutEffect(() => {
    const observer = new ResizeObserver(
      ([
        {
          contentRect: { width, height },
        },
      ]) => {
        if (width > 0 && height > 0) setSize({ w: width, h: height })
      },
    )
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return { ref, ...size }
}

function getGraph(world: World, topic: number) {
  const incoming = new Map<number, Message>()
  const transmissions = new Map<number, Message>()
  const doubted = new Set<number>(),
    altered = new Set<number>()
  for (const m of world.messages) {
    if (m.topic !== topic) continue
    // First arrival gives a readable skeleton. Extra altered messages appear even on known nodes.
    if (m.hop && (!incoming.has(m.to) || m.mutation)) transmissions.set(m.id, m)
    if (!incoming.has(m.to)) incoming.set(m.to, m)
    if (m.mutation) altered.add(m.from)
  }
  for (const e of world.log) if (e.topic === topic && e.action === 'doubt') doubted.add(e.actor)
  const state = (id: number): keyof typeof states =>
    world.topics[topic]?.source === id
      ? 'origin'
      : altered.has(id)
        ? 'altered'
        : doubted.has(id)
          ? 'doubted'
          : incoming.has(id)
            ? 'heard'
            : 'idle'
  return { incoming, transmissions, state }
}

export function Network({ world, topic, inspect, playing }: Props) {
  const { ref, w, h } = useSize()
  const [social, setSocial] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [hover, setHover] = useState<number | null>(null)
  const [search, setSearch] = useState<string | null>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const graph = useMemo(() => getGraph(world, topic), [world, topic])
  const matches = search?.trim()
    ? world.residents.filter((p) => (p.name + p.role).includes(search.trim()))
    : []
  const focus = hover ?? matches[0]?.id ?? null
  const activeRoute = new Set<number>()
  const lit = new Set<number>()
  const transmissions = new Map(graph.transmissions)
  if (focus !== null) {
    lit.add(focus)
    if (social) {
      for (const r of world.residents[focus].relations) lit.add(r.to)
      for (const r of world.residents) if (r.relations.some((e) => e.to === focus)) lit.add(r.id)
    } else {
      const current = graph.incoming.get(focus)
      if (current)
        for (const m of trace(world, current.id)) {
          if (m.hop) {
            transmissions.set(m.id, m)
            activeRoute.add(m.id)
            lit.add(m.from)
          }
        }
      for (const m of world.messages)
        if (m.topic === topic && m.from === focus && m.hop) {
          transmissions.set(m.id, m)
          activeRoute.add(m.id)
          lit.add(m.to)
        }
    }
  }
  for (const r of matches) lit.add(r.id)
  function reset() {
    setZoom(100)
    setOffset({ x: 0, y: 0 })
  }
  useEffect(() => {
    reset()
    setSearch(null)
    setHover(null)
  }, [world.config.population, world.config.seed, topic, expanded])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return
      if (search !== null) setSearch(null)
      else setExpanded(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [search])
  const portrait = h > w
  const count = world.residents.length
  const columns = Math.ceil(Math.sqrt(count * 1.45)),
    rows = Math.ceil(count / columns)
  const dx = w / (portrait ? rows : columns),
    dy = h / (portrait ? columns : rows)
  const compact = count !== 30 && (dx < 48 || dy < 51)
  const scale = zoom / 100
  const showNames = !compact || (dx * scale > 48 && dy * scale > 54)
  const diameter =
    count === 30
      ? Math.round(Math.max(24, Math.min(58, portrait ? h / 13.4 : w / 16.5, (portrait ? w : h) / 8.9)))
      : Math.floor(Math.min(58, dx * 0.74, dy * 0.73, compact ? 30 / scale : dy - 21))
  const positions = world.residents.map(({ position: [px, py] }) => {
    const x = (portrait ? py : px) * 0.01,
      y = (portrait ? px : py) * 0.01
    if (count !== 30) {
      const margin = Math.max(diameter / 2 + 4, showNames ? 23 : 0)
      return {
        x: Math.min(w - margin, Math.max(margin, w * x)),
        y: Math.max(
          diameter / 2 + 2,
          Math.min(h - diameter / 2 - (showNames ? 20 : 3), (h - (showNames ? 14 : 0)) * y),
        ),
      }
    }
    return {
      x: diameter / 2 + 5 + (w - diameter - 10) * Math.min(1, Math.max(0, (x - 0.045) / 0.91)),
      y: diameter / 2 + 3 + (h - diameter - 28) * Math.min(1, Math.max(0, (y - 0.06) / 0.87)),
    }
  })
  function panStart(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button') || zoom <= 100) return
    drag.current = { x: e.clientX - offset.x, y: e.clientY - offset.y }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function pan(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const limit = (n: number, size: number) =>
      Math.max((-size * (zoom - 100)) / 200, Math.min((size * (zoom - 100)) / 200, n))
    setOffset({ x: limit(e.clientX - drag.current.x, w), y: limit(e.clientY - drag.current.y, h) })
  }
  const pairs = new Set<string>()
  const pair = (a: number, b: number) => Math.min(a, b) + '-' + Math.max(a, b)
  for (const m of transmissions.values()) pairs.add(pair(m.from, m.to))
  return (
    <section className={'network' + (expanded ? ' network-full' : '')} aria-label="居民关系图">
      <div className="map-toolbar">
        <div className="segmented view-mode">
          <button aria-pressed={!social} onClick={() => setSocial(false)}>
            <Share2 size={15} />
            传播路径
          </button>
          <button aria-pressed={social} onClick={() => setSocial(true)}>
            <NetworkIcon size={16} />
            关系网络
          </button>
        </div>
        <div className="map-actions">
          <IconButton icon={Search} title="查找居民" onClick={() => setSearch(search === null ? '' : null)} />
          <span className="separator" />
          <IconButton
            icon={Minus}
            title="缩小"
            disabled={zoom <= 60}
            onClick={() => {
              setZoom(zoom - 20)
              setOffset({ x: 0, y: 0 })
            }}
          />
          <button
            className="zoom-reset"
            aria-label={'适应画布 ' + zoom + '%'}
            title="适应画布"
            onClick={reset}
          >
            {zoom}%
          </button>
          <IconButton icon={Plus} title="放大" disabled={zoom >= 240} onClick={() => setZoom(zoom + 20)} />
          <span className="separator" />
          <IconButton
            icon={expanded ? Minimize : Maximize}
            title={expanded ? '退出全屏' : '全屏查看'}
            onClick={() => setExpanded(!expanded)}
          />
        </div>
        {search !== null && (
          <div className="search-pop">
            <div>
              <Search size={16} />
              <input
                autoFocus
                placeholder="搜索姓名或身份"
                aria-label="搜索姓名或身份"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && matches[0]) {
                    e.preventDefault()
                    inspect(matches[0].id)
                    setSearch(null)
                  }
                }}
              />
              <IconButton icon={X} title="关闭查找" onClick={() => setSearch(null)} />
            </div>
            {search.trim() && !matches.length && <p>未找到符合条件的居民</p>}
            {matches.slice(0, 6).map((r) => (
              <button
                key={r.id}
                onClick={() => {
                  inspect(r.id)
                  setSearch(null)
                }}
              >
                <Avatar id={r.id} size={25} />
                {r.name}
                <small>{r.role}</small>
              </button>
            ))}
          </div>
        )}
      </div>
      <div
        ref={ref}
        className={'map-viewport' + (zoom > 100 ? ' pannable' : '')}
        onPointerDown={panStart}
        onPointerMove={pan}
        onPointerCancel={() => {
          drag.current = null
        }}
        onPointerUp={() => {
          drag.current = null
        }}
        onPointerLeave={() => setHover(null)}
      >
        <div
          className={'map-plane' + (showNames ? '' : ' compact')}
          style={
            {
              transform: `translate(${offset.x}px,${offset.y}px) scale(${scale})`,
              '--diameter': diameter + 'px',
              '--label-scale': compact ? 1 / scale : 1,
            } as CSSProperties
          }
        >
          <svg width="100%" height="100%" className="map-edges" aria-hidden>
            <defs>
              {Object.entries(colors).map(([key, fill]) => (
                <marker
                  id={'arr-' + key}
                  key={key}
                  markerWidth="8"
                  markerHeight="8"
                  refX="7.3"
                  refY="4"
                  orient="auto"
                  markerUnits="userSpaceOnUse"
                >
                  <path fill={fill} d="M0 0 8 4 0 8 1.8 4Z" />
                </marker>
              ))}
            </defs>
            {world.residents.map((a) =>
              a.relations.map((edge, i) => {
                const b = edge.to
                const connected = focus === null || focus === a.id || focus === b
                if (!social) {
                  if (pairs.has(pair(a.id, b)) || i >= (compact ? 2 : 6)) return null
                  pairs.add(pair(a.id, b))
                } else if (count > 45 && i >= (compact ? 2 : 6) && focus !== a.id && focus !== b) return null
                const kind = edge.kind === '敌对' ? 'hostile' : edge.kind === '朋友' ? 'friend' : 'stranger'
                const color = social ? colors[kind] : '#cdd0e2'
                const d = linkPath(
                  positions,
                  a.id,
                  b,
                  diameter / 2,
                  { width: w, height: h },
                  social ? 10 : 0,
                  false,
                )
                return (
                  <path
                    key={a.id + '-' + b}
                    d={d}
                    stroke={color}
                    strokeWidth={social ? 0.85 + edge.trust : 1.25}
                    strokeDasharray={!social || kind === 'stranger' ? '4 4' : 'none'}
                    markerEnd={social ? 'url(#arr-' + kind + ')' : undefined}
                    opacity={connected ? (social ? (focus === null ? 0.54 : 0.96) : 0.82) : 0.14}
                  >
                    {social && (
                      <title>
                        {a.name} → {world.residents[b].name} · {edge.kind} · 信任 {pct(edge.trust)}
                      </title>
                    )}
                  </path>
                )
              }),
            )}
            {!social &&
              [...transmissions.values()].map((m) => {
                const type = m.mutation ? 'altered' : graph.state(m.to) === 'doubted' ? 'doubted' : 'heard'
                const color = colors[type]
                const dim = focus !== null && !activeRoute.has(m.id)
                const d = linkPath(
                  positions,
                  m.from,
                  m.to,
                  diameter / 2,
                  { width: w, height: h },
                  m.id % 2 ? 12 : -12,
                )
                return (
                  <g key={m.id} opacity={dim ? 0.17 : 1}>
                    <path
                      d={d}
                      stroke={color}
                      strokeWidth={dim ? 1.5 : 2.2}
                      markerEnd={`url(#arr-${type})`}
                    />
                    {playing && m.tick === world.tick && (
                      <circle r={3.2} fill={color}>
                        <animateMotion path={d} dur="1s" repeatCount="indefinite" />
                      </circle>
                    )}
                  </g>
                )
              })}
          </svg>
          {world.residents.map((p) => {
            const state = social ? 'social' : graph.state(p.id)
            const pos = positions[p.id]
            const hot = p.id === focus
            return (
              <button
                key={p.id}
                style={{ left: pos.x, top: pos.y }}
                className={`person ${state}${hot ? ' hot' : ''}${focus !== null && !lit.has(p.id) ? ' dim' : ''}${count > 55 ? ' tiny' : ''}`}
                aria-label={'查看居民 ' + p.name}
                onClick={() => {
                  setHover(null)
                  inspect(p.id)
                }}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') setHover(p.id)
                }}
                onPointerLeave={() => setHover(null)}
                onFocus={(e) => {
                  if (e.currentTarget.matches(':focus-visible')) setHover(p.id)
                }}
                onBlur={() => setHover(null)}
              >
                <span className="portrait">
                  <Avatar id={p.id} />
                  {state === 'origin' && (
                    <i>
                      <Megaphone size={12} />
                    </i>
                  )}
                  {state === 'altered' && (
                    <i>
                      <Pencil size={10} />
                    </i>
                  )}
                  {state === 'doubted' && (
                    <i>
                      <HelpCircle size={13} />
                    </i>
                  )}
                </span>
                <span className="person-name">{p.name}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="legend">
        {Object.entries(social ? links : states).map(([key, label]) => (
          <span key={key} className={key}>
            <i />
            {label}
          </span>
        ))}
        {social && count > 45 && <small>点按查看完整关系</small>}
      </div>
    </section>
  )
}
