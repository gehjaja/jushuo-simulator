import { useEffect, useState, type ReactNode, type CSSProperties } from 'react'
import {
  CircleHelp,
  Download,
  Eye,
  FileBox,
  FlaskConical,
  Forward,
  Gamepad2,
  GitCompareArrows,
  Layers,
  Map,
  MessagesSquare,
  Network,
  Pause,
  Play,
  RotateCcw,
  ScanSearch,
  SkipBack,
  StepForward,
  Sun,
  UsersRound,
  Waypoints,
  type LucideIcon,
} from 'lucide-react'
import { Avatar } from '../Avatar.tsx'
import { authorName } from '../../society/messages.ts'
import type { Society, Kind, Mode } from '../../society/types.ts'

const tabs = [
  { id: 'map', title: '社会现场', icon: Map },
  { id: 'sources', title: '消息溯源', icon: Waypoints },
  { id: 'groups', title: '关系演化', icon: UsersRound },
  { id: 'compare', title: '平行世界', icon: GitCompareArrows },
  { id: 'inquiry', title: '一人查证', icon: ScanSearch },
] as const
export type Tab = (typeof tabs)[number]['id']
export const roles = {
  observer: { name: '观察者', icon: Eye, hint: '观察全局与居民的内心，回看每一步。' },
  god: { name: '神明', icon: Sun, hint: '调整环境和规则，投放事件或公开记录。' },
  resident: { name: '居民', icon: UsersRound, hint: '只看本人听到的消息，逐步决定行动和发言。' },
} as const
export const kinds: Record<Kind, string> = {
  claim: '首发',
  share: '转述',
  edit: '改写',
  challenge: '质疑',
  check: '查证',
  public: '公开',
  agency: '核验',
  lost: '缺档',
}
export const pc = (n: number, d = 0) => (100 * n).toFixed(d) + '%'
export const deliveryName = (w: Society, id: number, topic = 0) =>
  id === -1 && topic === 0 && w.config.scenario === 'morning' ? '教务处' : authorName(w, id)
export const stance = (side: number) => (side === 1 ? '支持说法' : side === -1 ? '反对说法' : '未表态')
export const stamp = (t: number) => 'T+' + String(t).padStart(2, '0')
export const colorStyle = (c: string) => ({ '--hue': c }) as CSSProperties
export function Action({
  icon: Icon,
  children,
  onClick,
  label,
  solid = false,
  disabled = false,
  compact = false,
  other = '',
}: {
  icon?: LucideIcon
  children?: ReactNode
  onClick: () => void
  label?: string
  solid?: boolean
  disabled?: boolean
  compact?: boolean
  other?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`sx-btn ${solid ? 'is-solid' : ''} ${compact ? 'is-small' : ''} ${other}`}
      aria-label={label}
      title={label}
      disabled={disabled}
    >
      {Icon && <Icon size={compact ? 16 : 17} />} {children}
    </button>
  )
}
export function Icon({
  icon: Glyph,
  label,
  onClick,
  disabled,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="sx-icon"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      <Glyph size={18} />
    </button>
  )
}
export function Header({
  tab,
  change,
  exit,
  help,
  files,
  story,
}: {
  tab: Tab
  change: (t: Tab) => void
  exit: () => void
  help: () => void
  files: () => void
  story: () => void
}) {
  return (
    <header className="sx-header">
      <div className="sx-wrap">
        <button className="sx-brand" onClick={() => change('map')} title="回到社会现场">
          <img src={import.meta.env.BASE_URL + 'mark.svg'} alt="" />
          <strong>据说</strong>
          <span>微型人类社会实验室</span>
          <b>V2.1</b>
        </button>
        <nav aria-label="社会实验室">
          {tabs.map(({ id, title, icon: Glyph }) => (
            <button key={id} onClick={() => change(id)} aria-current={tab === id ? 'page' : undefined}>
              <Glyph size={17} />
              {title}
            </button>
          ))}
        </nav>
        <div className="sx-actions">
          <Action label="快速体验" icon={Gamepad2} onClick={story} compact other="sx-story-link">
            快速体验
          </Action>
          <Icon icon={CircleHelp} label="实验说明" onClick={help} />
          <Icon icon={FileBox} label="实验存档" onClick={files} />
          <span className="sx-sep" />
          <Action label="传播实验" icon={FlaskConical} onClick={exit} compact>
            <span>传播实验</span>
          </Action>
        </div>
      </div>
    </header>
  )
}

export function PersonLabel({ world, id, size = 25 }: { world: Society; id: number | null; size?: number }) {
  return (
    <span className="sx-by">
      {id !== null && id >= 0 ? (
        <Avatar size={size} id={id} />
      ) : (
        <span className="sx-institution" style={{ width: size, height: size }}>
          <Layers size={Math.max(13, size - 9)} />
        </span>
      )}
      {authorName(world, id)}
    </span>
  )
}
export function RoleBadge({ mode }: { mode: Mode }) {
  const { icon: Glyph, name } = roles[mode.role]
  return (
    <>
      <Glyph size={17} />
      {name}
    </>
  )
}
export function Empty({ children, social = false }: { children: ReactNode; social?: boolean }) {
  const Glyph = social ? Network : MessagesSquare
  return (
    <div className="sx-empty">
      <Glyph size={25} />
      {children}
    </div>
  )
}
export function Message({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <p className={error ? 'sx-error' : 'sx-note'} role={error ? 'alert' : undefined}>
      {children}
    </p>
  )
}

export function Timebar({
  tick,
  duration,
  min = 0,
  to,
  playing,
  play,
  parallel = false,
  side,
}: {
  tick: number
  duration: number
  min?: number
  to: (n: number) => void
  playing: boolean
  play: (b: boolean) => void
  parallel?: boolean
  side?: ReactNode
}) {
  const [speed, setSpeed] = useState(1)
  const end = tick >= duration
  useEffect(() => {
    if (!playing) return
    if (end) {
      play(false)
      return
    }
    const timer = setTimeout(() => to(tick + 1), 1050 / speed)
    return () => clearTimeout(timer)
  }, [playing, tick, speed, end, to, play])
  const seek = (tick: number) => {
    play(false)
    to(tick)
  }
  function toggle() {
    if (end) to(min)
    play(!playing)
  }
  return (
    <div className="sx-time" role="group" aria-label={parallel ? '同步演进' : '时间控制'}>
      <div className="sx-actions">
        <Icon
          label={parallel ? '回到分支起点' : '回到起点'}
          icon={RotateCcw}
          disabled={tick === min}
          onClick={() => seek(min)}
        />
        <Icon
          label={parallel ? '同步后退' : '上一步'}
          icon={SkipBack}
          disabled={tick === min}
          onClick={() => seek(tick - 1)}
        />
        <button
          className="sx-play"
          aria-label={playing ? '暂停演进' : parallel ? '同步播放' : '开始演进'}
          title={playing ? '暂停演进' : end ? '从头播放' : '开始演进'}
          onClick={toggle}
        >
          {playing ? <Pause fill="currentColor" size={17} /> : <Play fill="currentColor" size={17} />}
        </button>
        <Icon
          label={parallel ? '同步单步' : '单步推进'}
          icon={StepForward}
          disabled={end}
          onClick={() => seek(tick + 1)}
        />
        <Icon
          label={parallel ? '运行至结束' : '推进到结束'}
          icon={Forward}
          disabled={end}
          onClick={() => seek(duration)}
        />
        <select aria-label="演进速度" value={speed} onChange={(e) => setSpeed(+e.target.value)}>
          {[0.5, 1, 2, 4].map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
      </div>
      <div className="sx-scrubber">
        <b>{stamp(tick)}</b>
        <input
          type="range"
          aria-label={parallel ? '对照时间' : '社会时间'}
          value={tick}
          min={min}
          max={duration}
          onChange={(e) => seek(+e.target.value)}
          style={{ '--fill': pc((tick - min) / (duration - min), 3) } as CSSProperties}
        />
        <span>{stamp(duration)}</span>
      </div>
      {side}
    </div>
  )
}

export function Exports({ items }: { items: { label: string; onClick: () => void }[] }) {
  return (
    <div className="sx-exports">
      {items.map(({ label, onClick }) => (
        <Action key={label} onClick={onClick} compact icon={Download}>
          {label}
        </Action>
      ))}
    </div>
  )
}
