import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Archive as ArchiveIcon,
  ChartColumn,
  Check,
  ChevronDown,
  CircleHelp,
  Dice5,
  Download,
  FlaskConical,
  GitBranch,
  GitCompareArrows,
  GraduationCap,
  House,
  Plus,
  SlidersHorizontal,
  UsersRound,
} from 'lucide-react'
import { changeRules, createWorld, inject } from './core/engine.ts'
import { campusText } from './core/world.ts'
import { studyLink } from './conditions.ts'
import type { Entry, World } from './core/types.ts'
import {
  addRun,
  addPair,
  branchOff,
  demo,
  edit,
  loadLab,
  move,
  saveLab,
  selectTopic,
  uniqueName,
  watch,
  type Lab,
} from './lab.ts'
import { Network } from './ui/Network.tsx'
import { Announcement, Feed, Overview, Transport } from './ui/Dashboard.tsx'
import { EventDetails, ForkForm, InjectForm, RulesForm, WorldForm } from './ui/Forms.tsx'
import { ResidentDetails, MetricDetails, PathDetails } from './ui/Inspector.tsx'
import { download, Modal, tickText } from './ui/common.tsx'
import { Compare } from './ui/Compare.tsx'
import { Archive } from './ui/Archive.tsx'
import { Knowledge } from './ui/Knowledge.tsx'
import { knowledgeLink, setKnowledgeLink } from './knowledge-link.ts'
import { SocietyApp } from './ui/society/SocietyApp.tsx'
import { societyRoute, setSocietyRoute } from './ui/society/session.ts'

const storeKey = 'jushuo:workspace:v3'
const pages = [
  { key: 'lab', label: '模拟实验', icon: FlaskConical },
  { key: 'compare', label: '分支对照', icon: GitCompareArrows },
  { key: 'knowledge', label: '知情实验', icon: ChartColumn },
  { key: 'society', label: '社会实验室', icon: UsersRound },
  { key: 'archive', label: '世界存档', icon: ArchiveIcon },
] as const
type Page = (typeof pages)[number]['key']
type Panel =
  | 'create'
  | 'rules'
  | 'inject'
  | 'branch'
  | 'event'
  | 'metrics'
  | 'feed'
  | 'guide'
  | { kind: 'person'; id: number }
  | { kind: 'path'; world: World; id: number; entry?: Entry }

function start(): { lab: Lab; error: string } {
  try {
    const stored = localStorage.getItem(storeKey) ?? localStorage.getItem('jushuo:workspace:v2')
    return { lab: stored ? loadLab(stored) : demo(), error: '' }
  } catch {
    return { lab: demo(), error: '无法恢复本地记录，已打开校园示例。请导出快照以保存新进度。' }
  }
}

function WorldBar({
  lab,
  world,
  open,
  choose,
}: {
  lab: Lab
  world: World
  open: (p: Panel) => void
  choose: (index: number) => void
}) {
  const [menu, setMenu] = useState<'world' | 'branch' | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const group = lab.runs[lab.active].group
  useEffect(() => {
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(null)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  const menuItems = lab.runs
    .map((r, i) => ({ ...r, index: i }))
    .filter((r, i, list) =>
      menu === 'branch' ? r.group === group : list.findIndex((item) => item.group === r.group) === i,
    )
  const popup = (
    <div className="drop-menu">
      <small>{menu === 'branch' ? '实验分支' : '我的世界'}</small>
      <div>
        {menuItems.map(({ world: w, group: g, index }) => {
          const active = menu === 'branch' ? index === lab.active : group === g
          const Icon = menu === 'branch' ? GitBranch : w.config.template === 'campus' ? GraduationCap : House
          return (
            <button
              key={index}
              aria-current={active}
              onClick={() => {
                setMenu(null)
                if (!active) choose(index)
              }}
            >
              <Icon size={17} />
              <span>
                {menu === 'branch' ? w.branch.name : w.config.name}
                <small>
                  {menu === 'branch' ? tickText(w.tick) : w.config.population + ' 人 · #' + (index + 1)}
                </small>
              </span>
              {active && <Check size={15} />}
            </button>
          )
        })}
      </div>
      <button
        className="new-item"
        onClick={() => {
          setMenu(null)
          open(menu === 'branch' ? 'branch' : 'create')
        }}
      >
        <Plus size={16} />
        {menu === 'branch' ? '克隆新分支' : '新建世界'}
      </button>
    </div>
  )
  const end = world.tick === world.config.duration
  return (
    <div className="world-bar">
      <div className="world-info" ref={ref}>
        <div className="drop-anchor">
          <h1>
            <button
              className="world-name"
              aria-label={'切换世界 ' + world.config.name}
              aria-expanded={menu === 'world'}
              onClick={() => setMenu(menu === 'world' ? null : 'world')}
            >
              <span>{world.config.name}</span>
              <ChevronDown size={18} />
            </button>
          </h1>
          {menu === 'world' && popup}
        </div>
        <div className="world-meta">
          <span>
            <UsersRound size={16} />
            {world.config.population} 人
          </span>
          <span>
            <Dice5 size={16} />
            Seed {world.config.seed}
          </span>
        </div>
        <span className="separator" />
        <div className="drop-anchor branch-anchor">
          <button
            aria-label={'切换分支 ' + world.branch.name}
            aria-expanded={menu === 'branch'}
            className="branch-name"
            onClick={() => setMenu(menu === 'branch' ? null : 'branch')}
          >
            <GitBranch size={16} />
            <span>{world.branch.name}</span>
            <ChevronDown size={14} />
          </button>
          {menu === 'branch' && popup}
        </div>
      </div>
      <div className="button-group">
        <button
          className="btn"
          onClick={() => open('rules')}
          disabled={end}
          title={end ? '已运行至终点，请回溯后调整规则' : undefined}
        >
          <SlidersHorizontal size={16} />
          传播规则
        </button>
        <button
          className="btn primary"
          onClick={() => open('inject')}
          disabled={end}
          title={end ? '已运行至终点，请回溯后投放新事件' : undefined}
        >
          <Plus size={19} />
          投放事件
        </button>
      </div>
    </div>
  )
}

function Guide() {
  return (
    <div className="panel-body guide">
      <h3>01　观察一次传播</h3>
      <p>
        示例在第 5
        步暂停。点击回到起点，再单步观察天文社的原始消息。每一步先统一决策，再投递，新收件要到下一步才会处理。
      </p>
      <h3>02　阅读网络</h3>
      <p>
        传播路径展示首次到达和额外的篡改投递。悬停居民可查看初次来源和所有发出路径。节点优先显示事件源、曾篡改、曾质疑，其余按是否收到消息标记。点头像打开独立记忆。
      </p>
      <p>
        关系网络的箭头表示社交关系方向，线条粗细表示信任。放大后可以拖动。点实验指标的查看详情，能核对失真算法与各个变体。
      </p>
      <h3>03　改一条规则</h3>
      <p>
        选择创建分支，克隆 T+00
        并调整篡改倾向。分支对照会根据记录和现行规则推演至终点。示例已准备好基准分支与放宽篡改两组条件。
      </p>
      <p>
        展开「谣言演化规则」可调整各类改写的权重、处置词和自定义替换。新建世界时可填写公开日程，提供居民已知的活动。日程与原文的时间和场地要匹配，才有机会从大范围中断推断活动变化。
      </p>
      <h3>04　复跑 100 对种子</h3>
      <p>
        进入「分支对照」选择「100
        组实验」。可以复跑当前两条分支，也可切换预设。点任意种子核对该次结果，展开演化过程查看其他说法。追踪词句只影响统计，已投放的结论不计作新增。
      </p>
      <h3>05　知情实验</h3>
      <p>
        在知情实验里切换整份或逐项分配，点击柱形图选择事前知情比例。点居民头像查看他已知的活动和收到的说法。选择“对照移除结果”会保存原分支和仅删除首位推断者该项日程的分支。
      </p>
      <p>
        新建世界时展开“公开日程”，可预览随机名单或逐项指定居民。自定义知情实验可以选用当前事件与规则，再按实验比例重新分配日程。
      </p>
      <h3>06　保存与复现</h3>
      <p>
        从左上角的世界名称新建世界。进度保存在当前浏览器，导出快照后可在世界存档中导入。拖动时间轴可回放任一时刻，回看时编辑会保留原时间线。
      </p>
      <p className="callout">
        空格键开始或暂停，右方向键单步，Esc 关闭面板。模拟结果仅代表当前规则与种子下的虚拟实验。
      </p>
    </div>
  )
}

export default function App() {
  const [initial] = useState(start)
  const [lab, setLab] = useState(initial.lab)
  const [error, setError] = useState(initial.error)
  const [study, setStudy] = useState(() => studyLink(window.location.search))
  const [knowledge] = useState(() => (study ? undefined : knowledgeLink(window.location.search)))
  const [visited, visit] = useState(!!knowledge)
  const sampleWorld = useRef<World | null>(null)
  const [page, setPage] = useState<Page>(
    study ? 'compare' : knowledge ? 'knowledge' : societyRoute() ? 'society' : 'lab',
  )
  const [panel, setPanel] = useState<Panel | null>(null)
  const [speed, setSpeed] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [toast, setToast] = useState('')
  const active = lab.runs[lab.active]
  const world = useMemo(() => watch(lab), [lab])
  const topic = Math.max(0, Math.min(active.topic, world.topics.length - 1))
  const history = active.cursor < active.world.tick
  const finished = world.tick >= world.config.duration

  useEffect(() => {
    if (initial.error) return
    try {
      localStorage.setItem(storeKey, saveLab(lab))
      setError('')
    } catch {
      setError('浏览器存储空间不足，请导出快照以保存进度。')
    }
  }, [lab, initial.error])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2800)
    return () => clearTimeout(timer)
  }, [toast])

  function open(p: Panel) {
    setPlaying(false)
    setPanel(p)
  }
  function close() {
    setPanel(null)
  }
  function leaveStudy() {
    if (!study) return
    setStudy(undefined)
    if (!/^https?:$/.test(location.protocol)) return
    const url = new URL(location.href)
    url.searchParams.delete('study')
    url.searchParams.delete('seed')
    window.history.replaceState(window.history.state, '', url)
  }
  function navigate(next: Page) {
    if (next !== 'compare') leaveStudy()
    if (next === 'knowledge') visit(true)
    else if (page === 'knowledge') setKnowledgeLink()
    if (next === 'society' || page === 'society') setSocietyRoute(next === 'society')
    setPlaying(false)
    close()
    setPage(next)
  }
  function apply(next: Lab, message = '') {
    navigate('lab')
    setLab(next)
    if (message) setToast(message)
  }
  function choose(index: number) {
    apply({ ...lab, active: index })
  }
  function viewEnd(index: number, topic: number) {
    const run = lab.runs[index]
    const next = move({ ...lab, active: index }, run.world.config.duration)
    apply(run.world.topics.length ? selectTopic(next, topic) : next)
  }
  function openAnnouncement() {
    if (world.topics.length) return open('event')
    if (finished) seek(0)
    open('inject')
  }
  const seek = useCallback((cursor: number) => {
    setPlaying(false)
    setLab((l) => move(l, cursor))
  }, [])
  const toggle = useCallback(() => {
    if (finished) {
      setLab((l) => move(l, 0))
      setPlaying(true)
    } else setPlaying((p) => !p)
  }, [finished])
  useEffect(() => {
    if (finished) setPlaying(false)
    if (!playing || finished) return
    const timer = window.setInterval(
      () =>
        setLab((current) => {
          const r = current.runs[current.active]
          return move(current, Math.min(r.cursor + 1, r.world.config.duration))
        }),
      1300 / speed,
    )
    return () => window.clearInterval(timer)
  }, [playing, speed, finished])
  useEffect(() => {
    if (page !== 'lab' || panel) return
    const key = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('input,select,textarea,button,[contenteditable=true]')
      )
        return
      if (e.code === 'Space') {
        e.preventDefault()
        toggle()
      }
      if (e.key === 'ArrowRight' && !finished) {
        e.preventDefault()
        seek(world.tick + 1)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [page, panel, toggle, seek, world.tick, finished])

  const showPath = (id: number) => open({ kind: 'path', world, id })
  const inspect = (entry: Entry) =>
    open({ kind: 'path', world, id: entry.outputs[0] ?? entry.selected, entry })
  const modal = (title: string, content: ReactNode, drawer = false) => (
    <Modal key={title} title={title} close={close} drawer={drawer}>
      {content}
    </Modal>
  )
  function overlay() {
    switch (panel) {
      case null:
        return null
      case 'guide':
        return modal('使用指南', <Guide />)
      case 'create':
        return modal(
          '新建世界',
          <WorldForm
            close={close}
            submit={(config, example) => {
              const empty = createWorld(config)
              apply(addRun(lab, example ? inject(empty, campusText) : empty), '世界已创建')
            }}
          />,
        )
      case 'branch':
        return modal(
          '创建分支',
          <ForkForm
            head={active.world}
            tick={active.cursor}
            initialName={uniqueName(lab)}
            close={close}
            submit={(cursor, name, patch) =>
              apply(branchOff(lab, cursor, name, patch), '已创建分支「' + name + '」')
            }
          />,
        )
      case 'rules':
        return modal(
          '传播规则',
          <RulesForm
            world={world}
            history={history}
            close={close}
            submit={(rules) =>
              apply(
                edit(lab, (w) => changeRules(w, rules)),
                history ? '已在新分支应用规则' : '传播规则已更新',
              )
            }
          />,
        )
      case 'inject':
        return modal(
          '投放事件',
          <InjectForm
            world={world}
            history={history}
            close={close}
            submit={(input, source) =>
              apply(
                edit(lab, (w) => inject(w, input, source)),
                history ? '已在新分支投放事件' : '已投放事件',
              )
            }
          />,
        )
      case 'event':
        return modal(
          '事件详情',
          <EventDetails world={world} topic={topic} select={(id) => apply(selectTopic(lab, id))} />,
        )
      case 'metrics':
        return modal('指标详情', <MetricDetails world={world} topic={topic} showPath={showPath} />, true)
      case 'feed':
        return modal('全部传播动态', <Feed world={world} topic={topic} inspect={inspect} />, true)
      default:
        return panel.kind === 'person'
          ? modal(
              '居民档案',
              <ResidentDetails
                world={world}
                id={panel.id}
                topic={topic}
                showPath={showPath}
                inspect={inspect}
              />,
              true,
            )
          : modal('传播详情', <PathDetails world={panel.world} id={panel.id} entry={panel.entry} />, true)
    }
  }

  if (page === 'society') return <SocietyApp exit={() => navigate('lab')} />
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <button className="brand" onClick={() => navigate('lab')}>
            <img alt="" src="/mark.svg" />
            <strong>据说</strong>
            <span>微型社会模拟器</span>
          </button>
          <nav>
            {pages.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                aria-current={key === page ? 'page' : undefined}
                onClick={() => navigate(key)}
              >
                <Icon size={17} />
                {label}
              </button>
            ))}
          </nav>
          <div className="header-actions">
            <button className="guide-btn" aria-label="使用指南" onClick={() => open('guide')}>
              <CircleHelp size={18} />
              <span>使用指南</span>
            </button>
            <span className="separator" />
            <button
              className="btn snapshot-btn"
              aria-label="导出快照"
              title={page === 'knowledge' ? '导出当前复盘分支 snapshot.json' : '导出当前时刻 snapshot.json'}
              onClick={() => download(page === 'knowledge' ? (sampleWorld.current ?? world) : world)}
            >
              <Download size={16} />
              <span>导出快照</span>
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {page === 'lab' && (
          <>
            <WorldBar world={world} lab={lab} open={open} choose={choose} />
            <div className="workspace">
              <section className="card simulator">
                <Announcement world={world} topic={topic} open={openAnnouncement} />
                <Network
                  key={lab.active}
                  world={world}
                  topic={topic}
                  inspect={(id) => open({ kind: 'person', id })}
                  playing={playing}
                />
                <Transport
                  world={world}
                  speed={speed}
                  playing={playing}
                  setSpeed={setSpeed}
                  toggle={toggle}
                  seek={seek}
                  fork={() => open('branch')}
                />
              </section>
              <aside>
                <Overview world={world} topic={topic} details={() => open('metrics')} />
                <Feed world={world} topic={topic} all={() => open('feed')} inspect={inspect} />
              </aside>
            </div>
          </>
        )}
        {page === 'compare' && (
          <Compare
            lab={lab}
            study={study}
            savePair={(pair, topic, impactTarget) => {
              leaveStudy()
              setLab(addPair(lab, pair, topic, impactTarget))
              setToast('已保存种子 ' + pair.baseline.config.seed + ' 的两个分支')
            }}
            open={viewEnd}
            trace={(w, id, entry) => open({ kind: 'path', world: w, id, entry })}
            fork={() => open('branch')}
          />
        )}
        {visited && (
          <Knowledge
            active={page === 'knowledge'}
            initial={knowledge}
            world={world}
            topic={topic}
            sampleWorld={sampleWorld}
            showPath={(w, id) => open({ kind: 'path', world: w, id })}
            save={(pair, claim) => {
              setLab(addPair(lab, pair, 0, claim))
              navigate('compare')
              setToast('已保存种子 ' + pair.baseline.config.seed + ' 的两个分支')
              window.scrollTo(0, 0)
            }}
          />
        )}
        {page === 'archive' && (
          <Archive
            lab={lab}
            open={choose}
            create={() => open('create')}
            load={(w) =>
              apply(
                addRun(lab, w),
                w.commands.some((c) => c.kind === 'archive')
                  ? '已恢复旧版历史，后续使用当前演化规则'
                  : '已验证并载入快照',
              )
            }
          />
        )}
      </main>
      {overlay()}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
        </div>
      )}
    </>
  )
}
