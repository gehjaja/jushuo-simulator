import { useId, useMemo, useState, type CSSProperties } from 'react'
import {
  Activity,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  Radio,
  RotateCcw,
  Play,
  Pause,
  StepForward,
  GitBranchPlus,
  ArrowRight,
  ListFilter,
  Clock3,
  MessageSquareText,
} from 'lucide-react'
import type { World, Entry } from '../core/types.ts'
import { measure, series } from '../core/metrics.ts'
import { localTime } from '../lab.ts'
import { Avatar } from './Avatar.tsx'
import { actionNames, pct, tickText, IconButton, Select } from './common.tsx'

export function Announcement({ world, topic, open }: { world: World; topic: number; open: () => void }) {
  const event = world.topics[topic]
  return (
    <button className={'announcement ' + world.config.template} onClick={open}>
      <span className="sr-only">{event ? '查看或切换事件 ' : '添加首条事件 '}</span>
      <span className="event-label">
        <Radio size={17} />
        {event ? '当前事件' : '尚未投放事件'}
        {world.topics.length > 1 && (
          <small>
            {topic + 1}/{world.topics.length}
          </small>
        )}
        {event && <ChevronDown size={14} />}
      </span>
      <strong>
        {event?.text ??
          (world.tick === world.config.duration
            ? '实验已结束，回到起点投放首条事件'
            : '投放一条消息，观察它如何在人群中传播')}
      </strong>
    </button>
  )
}

export function Transport({
  world,
  speed,
  playing,
  setSpeed,
  toggle,
  seek,
  fork,
}: {
  world: World
  speed: number
  playing: boolean
  setSpeed: (speed: number) => void
  toggle: () => void
  seek: (tick: number) => void
  fork: () => void
}) {
  const end = world.tick === world.config.duration
  const title = playing ? '暂停' : end ? '重新播放' : '开始运行'
  return (
    <div className="transport">
      <div className="play-controls">
        <IconButton icon={RotateCcw} title="回到起点" disabled={!world.tick} onClick={() => seek(0)} />
        <button className="play" onClick={toggle} title={title + ' · 空格'} aria-label={title}>
          {playing ? <Pause size={19} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
        </button>
        <IconButton icon={StepForward} title="单步推进" disabled={end} onClick={() => seek(world.tick + 1)} />
        <Select label="播放倍速" value={speed} onChange={(s) => setSpeed(+s)} className="speed">
          {[0.5, 1, 2, 4, 8].map((x) => (
            <option key={x} value={x}>
              {x}×
            </option>
          ))}
        </Select>
      </div>
      <span className="separator" />
      <div className="scrubber">
        <div className="time-label">
          <span>
            Tick <b>{String(world.tick).padStart(2, '0')}</b>{' '}
            <em>/ {String(world.config.duration).padStart(2, '0')}</em>
          </span>
          <span>
            <Clock3 size={13} />
            {localTime(world.config, world.tick)}
          </span>
        </div>
        <div
          className="track"
          style={{ '--progress': pct(world.tick / world.config.duration, 3) } as CSSProperties}
        >
          <input
            type="range"
            aria-label="实验时间"
            min={0}
            max={world.config.duration}
            value={world.tick}
            onChange={(e) => seek(+e.target.value)}
          />
        </div>
      </div>
      <span className="separator" />
      <button className="btn branch-btn" onClick={fork}>
        <GitBranchPlus size={17} />
        创建分支
      </button>
    </div>
  )
}

export function Spark({ values, color }: { values: number[]; color: string }) {
  const id = useId()
  const min = Math.min(...values),
    max = Math.max(...values)
  const points = (values.length > 1 ? values : [min, min]).map((v, i, a) => ({
    x: 1 + (i / (a.length - 1)) * 72,
    y: max === min ? 19 : 28 - ((v - min) / (max - min)) * 23,
  }))
  let d = `M1 ${points[0].y}`
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      mid = (a.x + b.x) / 2
    d += ` C${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`
  }
  return (
    <svg className="spark" viewBox="0 0 76 36" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".21" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} d={d + ' V36H1Z'} />
      <path
        d={d}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

export function Overview({ world, topic, details }: { world: World; topic: number; details: () => void }) {
  const data = useMemo(() => measure(world, topic), [world, topic])
  const line = useMemo(() => series(world, topic), [world, topic])
  const items = [
    { key: 'reach', label: '到达率', value: pct(data.reach), color: '#7958f0' },
    { key: 'distortion', label: '平均失真率', value: pct(data.distortion), color: '#ff914b' },
    { key: 'variants', label: '消息版本', value: data.variants.length, color: '#548bfa' },
    { key: 'trust', label: '平均信任度', value: data.trust.toFixed(3), color: '#21b69a' },
  ] as const
  return (
    <section className="card overview">
      <div className="widget-heading">
        <h2>
          <ChartNoAxesCombined />
          实验指标
        </h2>
        <button className="text-btn" aria-label="指标详情 查看详情" onClick={details}>
          查看详情 <ChevronRight />
        </button>
      </div>
      <div className="metrics">
        {items.map((item) => (
          <div className="metric" key={item.key}>
            <div>{item.label}</div>
            <strong>{item.value}</strong>
            <Spark color={item.color} values={line.map((t) => t[item.key])} />
          </div>
        ))}
      </div>
    </section>
  )
}

export function LogItem({ entry: e, world, onClick }: { entry: Entry; world: World; onClick: () => void }) {
  const message = world.messages[e.outputs[0] ?? e.selected]
  const recipient = e.action !== 'inject' && e.outputs.length ? world.residents[message.to] : null
  return (
    <button className={'log-item ' + e.action} onClick={onClick}>
      <Avatar id={e.actor} size={33} />
      <span className="log-body">
        <span className="log-row">
          <b>{world.residents[e.actor].name}</b>
          {recipient && (
            <>
              <ArrowRight size={13} />
              <b>{recipient.name}</b>
              {e.outputs.length > 1 && <small>等{e.outputs.length}人</small>}
            </>
          )}
          <span className="action">{actionNames[e.action]}</span>
          <time>{tickText(e.tick)}</time>
        </span>
        <span className="log-summary">
          {e.action === 'edit' && message.mutation ? (
            <>
              <em>{message.mutation}</em>
              {' · '}
              {message.mutation === '时间偏移'
                ? message.time
                : message.mutation === '地点泛化'
                  ? message.location
                  : message.mutation === '范围扩大' || message.mutation === '后果推断'
                    ? message.impact
                    : message.text}
            </>
          ) : e.outputs.length ? (
            message.text
          ) : (
            e.reason
          )}
        </span>
      </span>
    </button>
  )
}

export function Feed({
  world,
  topic,
  all,
  inspect,
}: {
  world: World
  topic: number
  all?: () => void
  inspect: (entry: Entry) => void
}) {
  const [filter, setFilter] = useState('all')
  const [limit, setLimit] = useState(60)
  const list = useMemo(() => {
    const priority: Record<Entry['action'], number> = {
      edit: 0,
      inject: 1,
      forward: 2,
      doubt: 3,
      hide: 4,
      stop: 5,
    }
    return world.log
      .filter((e) => e.topic === topic && (filter === 'all' || filter === e.action))
      .reverse()
      .sort((a, b) => b.tick - a.tick || priority[a.action] - priority[b.action])
  }, [world, topic, filter])
  return (
    <section className={all ? 'card feed' : 'feed full-feed'}>
      <div className="widget-heading">
        <h2>
          {all ? (
            <>
              <Activity />
              传播动态
            </>
          ) : (
            <>共 {list.length} 条记录</>
          )}
        </h2>
        <span className="filter">
          <ListFilter size={15} />
          <Select label="筛选动态" value={filter} onChange={setFilter}>
            <option value="all">全部</option>
            {Object.entries(actionNames).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </span>
      </div>
      <div className="log-list" key={filter + ':' + world.tick + ':' + topic}>
        {!list.length && (
          <div className="empty">
            <MessageSquareText size={25} />
            {world.topics[topic] ? '暂无相关动态' : '投放事件后，动态将显示在这里'}
          </div>
        )}
        {list.slice(0, limit).map((e) => (
          <LogItem
            key={e.tick + '-' + e.actor + '-' + e.selected}
            world={world}
            entry={e}
            onClick={() => inspect(e)}
          />
        ))}
        {list.length > limit && (
          <button className="more" onClick={() => setLimit(limit + 60)}>
            加载更多
          </button>
        )}
      </div>
      {all && (
        <button className="more" onClick={all}>
          查看全部动态 <ArrowRight size={15} />
        </button>
      )}
    </section>
  )
}
