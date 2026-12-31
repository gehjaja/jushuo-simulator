import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowRight, Expand, Minimize2, Network, ScanEye, Share2, UsersRound } from 'lucide-react'
import { linkPath } from '../../layout.ts'
import type { Citizen, Society } from '../../society/types.ts'
import { Avatar } from '../Avatar.tsx'
import { Icon, pc, colorStyle } from './controls.tsx'

const palette = {
  yes: '#6746de',
  no: '#258f8a',
  doubt: '#dd7322',
  wait: '#99a0ba',
  edit: '#da5364',
  link: '#6846e3',
}
type Hue = keyof typeof palette
type MapKind = '行动' | '传播' | '信任'
function color(person: Citizen, topic: number, started: boolean): Hue {
  const m = person.minds[topic]
  if (!started || !m.heard) return 'wait'
  if (m.belief < 0.5 && m.act && m.heard) return 'doubt'
  return m.act ? 'yes' : 'no'
}
type Edge = { a: number; b: number; h: Hue; label: string }
export function MapBoard({
  w,
  topic,
  focus,
  pick,
  detail,
  inspect,
}: {
  w: Society
  topic: number
  focus: number
  pick: (n: number) => void
  detail: () => void
  inspect: (id: number) => void
}) {
  const [mode, setMode] = useState<MapKind>('行动')
  const [big, expand] = useState(false)
  const [all, showAll] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)
  const [{ width, height }, setSize] = useState({ width: 830, height: 400 })
  const issue = w.issues[topic]
  const started = w.tick > issue.opened
  const n = w.people.length
  const student = w.people[focus]
  const mind = student.minds[topic]
  const trusted = student.contacts.slice().sort((a, b) => b.trust - a.trust)[0]
  const messages = useMemo(() => {
    const list = []
    for (let i = w.messages.length - 1; i >= 0; i--) {
      const m = w.messages[i]
      if (m.tick < w.tick) break
      if (m.topic === topic && m.to.length && (all || m.from === focus || m.to.includes(focus))) list.push(m)
    }
    return list
  }, [w, topic, all, focus])
  useLayoutEffect(() => {
    const element = viewport.current!
    const resize = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!big) return
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') expand(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [big])
  const compact = width < 610
  const size = Math.floor(
    Math.min(
      n > 38 ? 36 : 44,
      Math.max(28, Math.min(width / (n > 38 ? 14 : 11), height / (n > 38 ? 14 : 9))),
    ),
  )
  const margin = size / 2 + 5
  const narrow = compact || n > 32
  const points = useMemo(() => {
    const cols = Math.min(n, Math.max(4, Math.floor(width / (compact ? 65 : 78))))
    const rows = Math.ceil(n / cols)
    return w.people.map((p, i) => {
      if (narrow) {
        const r = Math.floor(i / cols)
        const count = Math.min(n - r * cols, cols)
        const x = (width / count) * ((i % cols) + (r % 2 === 0 ? 0.44 : 0.56))
        return { x, y: ((height - 10) / rows) * (r + 0.46) }
      }
      const [x, y] = p.position
      return {
        x: margin + ((width - margin * 2) * x) / 100,
        y: margin / 2 + ((height - margin - 12) * y) / 100,
      }
    })
  }, [w.people, n, width, narrow, height, margin, compact])
  const { back, front, highlighted } = useMemo(() => {
    const back: string[] = []
    const unique = new Set<string>()
    const front: Edge[] = []
    const highlighted = new Set([focus])
    const notes = new Set<string>()
    const related = (a: number, b: number, h: Hue, label: string) => {
      if (a === b || a < 0 || b < 0) return
      if (notes.has(a + '-' + b)) return
      notes.add(a + '-' + b)
      highlighted.add(a)
      highlighted.add(b)
      front.push({ a, b, h, label })
    }
    for (const p of w.people) {
      const sorted = p.contacts.slice().sort((a, b) => b.trust - a.trust)
      for (const [i, c] of sorted.entries()) {
        const a = p.id,
          b = c.id
        if (a === focus && mode === '信任') {
          related(
            a,
            b,
            c.excluded || c.kind === '敌对' ? 'edit' : c.kind === '朋友' ? 'no' : 'wait',
            c.kind + ' ' + pc(c.trust),
          )
        }
        if (i >= 4 || c.excluded || c.kind === '敌对') continue
        const key = Math.min(a, b) + '-' + Math.max(a, b)
        if (unique.has(key)) continue
        unique.add(key)
        back.push(linkPath(points, a, b, size / 2 + 2, { width, height }, 0, false))
      }
    }
    if (mode === '传播') {
      for (const m of messages) {
        for (const to of m.to) {
          if (!all && m.from !== focus && to !== focus) continue
          related(
            m.from,
            to,
            m.kind === 'edit' ? 'edit' : m.signed ? 'no' : m.kind === 'challenge' ? 'doubt' : 'link',
            m.change,
          )
        }
      }
    }
    return {
      back: back.join(' '),
      highlighted,
      front: front.map(({ a, b, h, label }) => ({
        d: linkPath(
          points,
          a,
          b,
          size / 2 + 4,
          { width, height },
          (a + b) % 2 ? 11 : -9,
          front.length <= 100,
        ),
        h,
        title: w.people[a].name + ' → ' + w.people[b].name + ' · ' + label,
      })),
    }
  }, [w, focus, messages, all, mode, size, width, height, points])
  const legends: [Hue, string][] =
    mode === '行动'
      ? [
          ['doubt', '存疑仍选“' + issue.yes + '”'],
          ['yes', issue.yes],
          ['no', issue.no],
          ...(w.people.some((p) => !p.minds[topic].heard) ? [['wait', '还没读'] as [Hue, string]] : []),
        ]
      : mode === '传播'
        ? [
            ['link', '普通消息'],
            ['edit', '改写'],
            ['no', '带核验'],
            ['doubt', '质疑'],
          ]
        : [
            ['no', '朋友'],
            ['wait', '陌生人'],
            ['edit', '敌对 / 排斥'],
          ]
  const minHeight = narrow
    ? Math.ceil(n / Math.min(n, Math.max(4, Math.floor(width / (compact ? 65 : 78))))) * 70
    : 340
  return (
    <section aria-label="居民关系图" className={'sx-card sx-map' + (big ? ' sx-big' : '')}>
      <div className="sx-map-head">
        <h2>
          <Network size={18} />
          居民关系图
        </h2>
        <div className="sx-map-note">
          {mode === '传播' ? (
            <>
              <span>
                本轮{all ? '共有' : student.name + '收发'} {messages.length} 条
              </span>
              <button onClick={() => showAll(!all)}>{all ? '只看' + student.name : '看全部'}</button>
              {messages.length > 0 && (
                <button
                  onClick={() => {
                    expand(false)
                    inspect(messages[0].id)
                  }}
                >
                  追溯最近一条
                </button>
              )}
            </>
          ) : mode === '信任' ? (
            <span>
              {student.name}
              {trusted ? '最信任' + trusted.name + ' · ' + pc(trusted.trust) : '暂时没有联系人'}
            </span>
          ) : (
            <span>
              {student.name}
              {mind.heard
                ? '选择' + (mind.act ? issue.yes : issue.no) + ' · 相信程度 ' + pc(mind.belief, 1)
                : '还没读到消息'}
            </span>
          )}
        </div>
        <div className="sx-segment" role="group" aria-label="关系图图层">
          {(['行动', '传播', '信任'] as const).map((k, i) => {
            const Glyph = [UsersRound, Share2, ScanEye][i]
            return (
              <button
                key={k}
                aria-pressed={k === mode}
                onClick={() => {
                  setMode(k)
                  showAll(false)
                }}
              >
                <Glyph size={15} />
                {k}
              </button>
            )
          })}
        </div>
        <Icon
          icon={big ? Minimize2 : Expand}
          label={big ? '退出全屏' : '全屏关系图'}
          onClick={() => expand(!big)}
        />
      </div>
      <div className="sx-plane-wrap">
        <div
          className="sx-plane"
          ref={viewport}
          style={{ minHeight, '--diameter': size + 'px' } as CSSProperties}
        >
          <svg aria-hidden width={width} height={height}>
            <defs>
              {Object.entries(palette).map(([k, c]) => (
                <marker
                  key={k}
                  id={'sx-' + k}
                  markerWidth="6"
                  markerHeight="6"
                  refX="5.5"
                  refY="3"
                  orient="auto"
                >
                  <path fill={c} d="M0 0L6 3L0 6L1.4 3Z" />
                </marker>
              ))}
            </defs>
            <path
              fill="none"
              d={back}
              stroke="#cbd0e0"
              strokeWidth="1.2"
              strokeOpacity={mode === '传播' ? '.24' : '.63'}
            />
            {front.map(({ h, d, title }) => (
              <path
                key={title}
                d={d}
                fill="none"
                stroke={palette[h]}
                strokeDasharray={mode === '传播' ? '5 4' : undefined}
                strokeWidth={mode === '传播' && !all ? 2.3 : 1.7}
                opacity={mode === '传播' && all ? 0.75 : 0.95}
                markerEnd={`url(#sx-${h})`}
              >
                <title>{title}</title>
              </path>
            ))}
          </svg>
          {w.people.map((p, i) => {
            const { x, y } = points[i]
            const m = p.minds[topic]
            const h = mode === '行动' ? color(p, topic, started) : 'wait'
            return (
              <button
                key={i}
                className={
                  mode !== '行动' && highlighted.size > 1 && !highlighted.has(i)
                    ? 'sx-node is-background'
                    : 'sx-node'
                }
                aria-pressed={focus === i}
                aria-label={'选择居民 ' + p.name}
                style={{ ...colorStyle(palette[h]), left: x, top: y }}
                title={
                  p.name +
                  ' · ' +
                  (started && m.heard
                    ? (m.act ? issue.yes : issue.no) + ' · 相信程度 ' + pc(m.belief)
                    : '还没读到消息')
                }
                onClick={() => {
                  pick(i)
                  showAll(false)
                }}
              >
                <span className="sx-face">
                  <Avatar id={i} size={size - 6} />
                  {h === 'doubt' && <i>?</i>}
                </span>
                <span className="sx-name">{p.name}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="sx-map-foot">
        <div className="sx-legend">
          {legends.map(([k, name]) => (
            <span key={k} title={name}>
              <i style={colorStyle(palette[k])} />
              {name}
            </span>
          ))}
        </div>
        <button
          className="sx-link"
          onClick={() => {
            expand(false)
            detail()
          }}
        >
          {w.people[focus].name}的档案
          <ArrowRight size={15} />
        </button>
      </div>
    </section>
  )
}
