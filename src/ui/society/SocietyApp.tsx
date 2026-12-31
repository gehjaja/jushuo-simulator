import { useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  GitCompareArrows,
  GraduationCap,
  House,
  Layers,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { apply, step } from '../../society/engine.ts'
import { residentView } from '../../society/access.ts'
import { restore, parseFile, reviseMove } from '../../society/snapshot.ts'
import { echoExample, localExample, volunteerExample } from '../../society/examples.ts'
import { canAsk } from '../../society/inquiry.ts'
import { highlightReceipt, type Delivery } from '../../society/influence.ts'
import { openRecipe, type Recipe } from '../../society/inquiry-recipe.ts'
import {
  branchAt,
  defaultInquiry,
  exampleInquiry,
  openInquiry,
  saveInquiry,
  validateView,
  type InquiryView,
} from '../../society/inquiry-record.ts'
import { scenarios } from '../../society/scenarios.ts'
import {
  explanation,
  launch,
  progress,
  resumeComparison,
  saveComparison,
  type Comparison,
} from '../../society/parallel.ts'
import type { Mode, Operation, PlayerMove, Society } from '../../society/types.ts'
import { Modal } from '../common.tsx'
import { Action, Header, Icon, RoleBadge, Timebar, type Tab } from './controls.tsx'
import {
  amend,
  archive,
  fresh,
  openSession,
  recall,
  remember,
  seek,
  storeSession,
  visible,
  type Session,
  type Visit,
} from './session.ts'
import { setSocietyRoute, storyRoute } from './route.ts'
import { ClassroomStory } from './ClassroomStory.tsx'
import { Influence } from './Influence.tsx'
import { ChooseRole, Gallery, Intervention } from './Forms.tsx'
import { Guide, Library, Metrics } from './Info.tsx'
import { Brief, PersonInfo, Profile, Results } from './Scene.tsx'
import { MapBoard } from './MapBoard.tsx'
import { Relations } from './Relations.tsx'
import { Sources } from './Sources.tsx'
import { Resident } from './Resident.tsx'
import { Parallel } from './Parallel.tsx'
import { InquiryLab } from './InquiryLab.tsx'
import { InquirySweep } from './InquirySweep.tsx'

const titles = {
  help: '实验说明',
  archive: '实验存档',
  gallery: '选择实验剧本',
  role: '切换身份',
  intervention: '干预世界',
  person: '居民档案',
  metrics: '社会指标',
  influence: '谁影响了谁',
}
type Overlay = keyof typeof titles
const observer = { role: 'observer' } as const
export function SocietyApp({ exit }: { exit: () => void }) {
  const [initial] = useState(openSession)
  const [story, showStory] = useState(() => initial.role.role !== 'resident' && storyRoute())
  const [s, set] = useState(initial.s)
  const [mode, setMode] = useState<Mode>(initial.role)
  const [playing, play] = useState(false)
  const [tab, switchTab] = useState<Tab>(initial.inquiry ? 'inquiry' : initial.comparison ? 'compare' : 'map')
  const [inquiry, configure] = useState<InquiryView | undefined>(initial.inquiry)
  const [panel, display] = useState<Overlay | null>(null)
  const [recipe, loadRecipe] = useState<Recipe>()
  const [proposed, propose] = useState<Mode['role']>('observer')
  const [message, focusMessage] = useState<number | null>(null)
  const [delivery, focusDelivery] = useState<Delivery>()
  const [pinned, pin] = useState<{ world: Society; edge: Delivery }>()
  const [comparison, compare] = useState<Comparison | null>(initial.comparison ?? null)
  const [visit, setVisit] = useState<Visit | undefined>(initial.visit)
  const [error, warn] = useState(initial.warning)
  const [paused, pauseSaving] = useState(!!initial.warning)
  const [toast, notify] = useState('')
  const w = useMemo(() => visible(s), [s.full, s.tick])
  const { config } = w
  const topic = Math.min(s.topic, w.issues.length - 1)
  const person = s.person
  // A ledger ID is only meaningful inside one world at one time.
  useEffect(() => pin(undefined), [w, topic])
  const done = w.tick >= config.duration
  const past = s.tick < s.full.tick
  const title = scenarios[config.scenario].title
  const Place = config.scenario === 'utopia' ? House : GraduationCap
  useEffect(() => {
    const old = document.title
    document.title = '据说 · 微型人类社会实验室 V2.1'
    setSocietyRoute(true, story)
    return () => {
      document.title = old
    }
  }, [story])
  const activeComparison = tab === 'compare' ? (comparison ?? undefined) : undefined
  const activeInquiry = tab === 'inquiry' ? inquiry : undefined
  const blocked = initial.storageBlocked
  const storageFailure = '无法保存到本机，请在实验存档中导出备份。'
  function exportReview() {
    if (activeInquiry) {
      const start = branchAt(w, activeInquiry.fork)
      if (!canAsk(start, activeInquiry.actor, activeInquiry.topic)) return
      return {
        label: '导出查证回放',
        file: 'inquiry-' + w.config.seed + '-t' + activeInquiry.fork + '-' + activeInquiry.actor + '.json',
        read: () => saveInquiry(start, activeInquiry),
      }
    }
    if (activeComparison) {
      return {
        label: '导出对照回放',
        file: 'comparison-' + w.config.seed + '.json',
        read: () => saveComparison({ ...activeComparison, topic }),
      }
    }
  }
  useEffect(() => {
    if (paused || story) return
    try {
      storeSession(s, mode, visit, activeComparison, false, activeInquiry)
    } catch {
      warn(storageFailure)
      pauseSaving(true)
    }
  }, [s, mode, visit, paused, activeComparison, activeInquiry, story])
  function preserved() {
    if (activeInquiry) return archive(s, { inquiry: activeInquiry })
    if (activeComparison) return archive(s, { comparison: saveComparison({ ...activeComparison, topic }) })
    return archive(s)
  }
  function saveCopy() {
    const next = { ...s, past: preserved() }
    try {
      storeSession(next, mode, visit, activeComparison, paused, activeInquiry)
    } catch {
      throw new Error(storageFailure)
    }
    pauseSaving(false)
    if (paused || error === storageFailure) warn('')
    set(next)
  }
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => notify(''), 2900)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    if (story) return
    const key = (e: KeyboardEvent) => {
      if (
        mode.role === 'resident' ||
        panel ||
        tab === 'compare' ||
        tab === 'inquiry' ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        e.target !== document.body
      )
        return
      if (e.code === 'Space') {
        e.preventDefault()
        configure(undefined)
        compare(null)
        if (done) set((s) => seek(s, 0))
        play((p) => !p)
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        configure(undefined)
        compare(null)
        play(false)
        set((s) => seek(s, Math.min(config.duration, Math.max(0, s.tick + (e.key === 'ArrowLeft' ? -1 : 1)))))
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [tab, mode, panel, done, config.duration, story])
  function open(p: Overlay) {
    play(false)
    display(p)
  }
  function close() {
    loadRecipe(undefined)
    display(null)
  }
  function browse(t: Tab) {
    play(false)
    pin(undefined)
    close()
    if (t === 'inquiry' || t === 'compare') {
      if (visit && ('inquiry' in visit ? t === 'inquiry' : t === 'compare')) {
        try {
          const source = recall(visit.source, preserved())
          if ('inquiry' in visit) {
            const view = validateView(visible(source), visit.inquiry)
            replace(source, 'inquiry')
            configure(view)
          } else replace(source, 'compare', resumeComparison(visit.comparison))
        } catch {
          warn('这份对照记录无法恢复。可以将当前进度保留为独立世界。')
        }
        return
      }
      if (visit) notify('已保留当前世界。原对照可在实验存档中找回。')
      setVisit(undefined)
    }
    if (t === 'inquiry' && tab !== 'inquiry') {
      configure(inquiry ?? defaultInquiry(w, person, topic))
      compare(null)
    }
    if (t === 'compare' && !comparison) {
      try {
        const fork = Math.max(w.issues[topic].opened, w.commands.at(-1)?.tick ?? 0)
        compare(progress(launch(w, fork)))
      } catch (e) {
        warn((e as Error).message + '。可回到更早的时间再分支。')
        return
      }
    }
    if (t !== tab && (activeInquiry || activeComparison)) set({ ...s, past: preserved() })
    switchTab(t)
    window.scrollTo(0, 0)
  }
  function role(r: Mode['role']) {
    propose(r)
    open('role')
  }
  function enter(r: Mode) {
    setMode(r)
    close()
    if (r.role === 'resident') {
      configure(undefined)
      set((s) => ({ ...s, person: r.id }))
      notify('')
      browse('map')
    }
  }
  function pick(person: number) {
    pin(undefined)
    if (person !== s.person) configure(undefined)
    set((s) => ({ ...s, person }))
  }
  function change(topic: number) {
    configure(undefined)
    compare(null)
    set((s) => ({ ...s, topic }))
    focusMessage(null)
  }
  function follow(edge: Delivery) {
    focusDelivery(edge)
    open('influence')
  }
  function showTrail(edge: Delivery) {
    browse('map')
    pick(edge.to)
    pin({ world: w, edge })
    requestAnimationFrame(() => {
      const board = document.querySelector<HTMLElement>('.sx-map')
      board?.scrollIntoView({ block: 'nearest' })
      board?.querySelector<HTMLButtonElement>('.ri-open')?.focus({ preventScroll: true })
    })
  }
  function inspect(id: number, scroll = true) {
    focusMessage(id)
    if (tab !== 'sources' || panel) browse('sources')
    else play(false)
    if (scroll)
      requestAnimationFrame(() => {
        const chain = document.querySelector<HTMLElement>('.sx-chain')
        if (!chain) return
        chain.scrollTop = 0
        const box = chain.getBoundingClientRect()
        if (box.top < 0 || box.top > window.innerHeight / 2) chain.scrollIntoView({ block: 'start' })
      })
  }
  function replace(next: Session, target: Tab = 'map', batch: Comparison | null = null) {
    set(next)
    setVisit(undefined)
    configure(undefined)
    focusMessage(null)
    setMode(observer)
    compare(batch)
    play(false)
    close()
    switchTab(target)
    window.scrollTo(0, 0)
  }
  function start(world: Society, role: Mode = observer) {
    const next = fresh(world, preserved())
    if (role.role === 'resident') next.person = role.id
    replace(next)
    setMode(role)
  }
  function echo() {
    const { world, person, topic } = echoExample()
    replace({ ...fresh(world, preserved()), person, topic }, 'sources')
    focusMessage(world.messages.at(-1)!.id)
  }
  function intervene(op: Operation) {
    const next = apply(w, mode, op)
    configure(undefined)
    set(amend(s, next))
    focusMessage(null)
    compare(null)
    browse('map')
    notify(past ? '已保留原进度并从此刻分支' : '干预已记录，将在下一步影响判断')
  }
  function act(move?: PlayerMove) {
    if (mode.role !== 'resident') return
    try {
      const base = !move
        ? w
        : w.pending[mode.id]
          ? reviseMove(w, mode, move)
          : apply(w, mode, { type: 'move', actor: mode.id, move })
      set(amend(s, step(base)))
      compare(null)
      window.scrollTo(0, 0)
    } catch (e) {
      warn((e as Error).message)
    }
  }
  function jump(to: number) {
    configure(undefined)
    compare(null)
    set((s) => seek(s, to))
    focusMessage(null)
  }
  function openTrial(c: Comparison) {
    replace({ ...fresh(c.lanes[0].world, preserved()), topic: c.topic ?? 0 }, 'compare', c)
  }
  function openInquiryRun(start: Society, view: InquiryView) {
    replace({ ...fresh(start, preserved()), topic: view.topic, person: view.actor }, 'inquiry')
    configure(view)
  }
  function useExample(seed?: number) {
    const { start, view } = exampleInquiry(seed)
    openInquiryRun(start, view)
  }
  function upload(input: string) {
    const format = parseFile(input)?.format
    if (format === 'jushuo-inquiry-batch/1') {
      loadRecipe(openRecipe(input))
    } else if (format === 'jushuo-inquiry/1') {
      const { start, view } = openInquiry(input)
      openInquiryRun(start, view)
    } else if (format === 'jushuo-comparison/2') {
      openTrial(resumeComparison(input))
    } else start(restore(input))
  }
  function overlay() {
    switch (panel) {
      case 'influence':
        return (
          delivery && (
            <Influence
              w={w}
              initial={delivery}
              advance={() => jump(w.tick + 1)}
              board="关系图"
              pin={showTrail}
            />
          )
        )
      case 'role':
        return <ChooseRole w={w} initial={proposed} person={person} enter={enter} />
      case 'intervention':
        return <Intervention w={w} topic={topic} act={intervene} history={past} />
      case 'gallery':
        return (
          <Gallery
            world={w}
            create={start}
            example={echo}
            volunteer={() => start(volunteerExample())}
            compareLocal={() => openTrial(localExample())}
            inquire={() => useExample()}
          />
        )
      case 'help':
        return <Guide w={w} />
      case 'metrics':
        return <Metrics w={w} topic={topic} />
      case 'person':
        return (
          <PersonInfo
            w={w}
            topic={topic}
            id={person}
            inspect={inspect}
            rewind={(to) => {
              jump(to)
              close()
              browse('map')
            }}
          />
        )
      case 'archive':
        return (
          <Library
            w={w}
            items={s.past}
            upload={upload}
            paused={paused}
            blocked={blocked}
            review={exportReview()}
            save={saveCopy}
            load={(saved) => {
              const source = recall(saved, preserved())
              if (saved.inquiry) {
                const view = validateView(visible(source), saved.inquiry)
                replace(source, 'inquiry')
                configure(view)
              } else if (saved.comparison) {
                const batch = resumeComparison(saved.comparison)
                replace(source, 'compare', batch)
              } else replace(source)
            }}
          />
        )
    }
  }
  if (mode.role === 'resident')
    return (
      <Resident
        key={w.tick}
        self={residentView(w, mode.id)}
        topic={topic}
        choose={change}
        submit={act}
        advanceQueued={() => act()}
        error={error}
        leave={() => enter(observer)}
      />
    )
  function toggleStory(visible: boolean) {
    play(false)
    showStory(visible)
    window.scrollTo(0, 0)
  }
  if (story)
    return (
      <ClassroomStory
        leave={() => toggleStory(false)}
        explore={(start, view) => {
          toggleStory(false)
          openInquiryRun(start, view)
        }}
      />
    )
  const detail = () => open('person')
  return (
    <div className="sx-lab">
      <Header
        tab={tab}
        change={browse}
        exit={exit}
        help={() => open('help')}
        files={() => open('archive')}
        story={() => toggleStory(true)}
      />
      <main className="sx-wrap">
        {error && (
          <div className="sx-line sx-error" role="alert">
            {error}{' '}
            {blocked
              ? '进度只在当前页面保留。关闭前请在实验存档中选择「' +
                (exportReview()?.label ?? '导出世界快照') +
                '」。'
              : paused && '自动保存已暂停，请在实验存档中另存进度。'}
            <Icon label="关闭提示" icon={X} onClick={() => warn('')} />
          </div>
        )}
        <div className="sx-heading">
          <div className="sx-title-group">
            <h1>
              <button aria-label={'切换剧本 ' + title} title="切换剧本" onClick={() => open('gallery')}>
                {title}
                <ChevronDown size={20} />
              </button>
            </h1>
            <span className="sx-world-meta">
              <Place size={16} />
              {config.scenario === 'utopia' ? '林荫社区' : '青禾校园'}
              <i />
              {w.people.length} 人<i />
              种子 {config.seed}
              {config.audience === 'neighbors' && (
                <>
                  <i />
                  局部首发
                </>
              )}
            </span>
          </div>
          <div className="sx-actions">
            {past && tab !== 'compare' && !activeInquiry && <span className="sx-past">回看中</span>}
            {activeInquiry && (
              <select
                aria-label="查证案例"
                className="iq-examples"
                value=""
                onChange={(e) => useExample(+e.target.value)}
              >
                <option value="" disabled>
                  载入案例
                </option>
                <option value="1115">早八示例 · 1115</option>
                <option value="30296">反向个案 · 30296</option>
                <option value="30746">相反选择 · 30746</option>
                <option value="30050">终局持平 · 30050</option>
              </select>
            )}
            <Action icon={Layers} label="剧本库" onClick={() => open('gallery')} other="sx-open-scenes">
              剧本库
            </Action>
            {tab !== 'compare' && !activeInquiry && (
              <>
                <Action
                  onClick={() => role(mode.role)}
                  other="sx-identity"
                  label={'切换身份 ' + (mode.role === 'god' ? '神明' : '观察者')}
                >
                  <RoleBadge mode={mode} />
                  <ChevronDown size={14} />
                </Action>
                {mode.role === 'god' && (
                  <Action icon={SlidersHorizontal} solid onClick={() => open('intervention')} disabled={done}>
                    干预世界
                  </Action>
                )}
              </>
            )}
          </div>
        </div>
        {visit && (
          <div className="sx-line sx-note sx-visit sx-wrap-row">
            <span>正在查看世界 {visit.lane}。返回时会另存当前进度。</span>
            <div className="sx-actions sx-wrap-row">
              <Action compact onClick={() => setVisit(undefined)}>
                保留为独立世界
              </Action>
              <Action compact solid onClick={() => browse('inquiry' in visit ? 'inquiry' : 'compare')}>
                {'inquiry' in visit ? '返回一人查证' : '返回四世界对照'}
              </Action>
            </div>
          </div>
        )}
        {activeInquiry ? (
          <InquiryLab
            original={w}
            view={activeInquiry}
            setView={configure}
            open={openInquiryRun}
            paused={!!panel}
            visit={(world, key, personId, letter) => {
              replace(
                { ...fresh(world, preserved()), topic: activeInquiry.topic, person: personId },
                letter === undefined ? 'map' : 'sources',
              )
              setVisit({ source: remember(s), inquiry: activeInquiry, lane: key })
              if (letter !== undefined) focusMessage(letter)
            }}
          />
        ) : tab === 'compare' && comparison ? (
          <Parallel
            key={[config.scenario, config.seed, comparison.fork, comparison.plan, topic].join('-')}
            original={w}
            initial={comparison}
            topic={topic}
            openTrial={openTrial}
            adopt={(batch, index, selected) => {
              const lane = batch.lanes[index]
              const next = lane.world
              replace({
                ...fresh(next, preserved()),
                topic: Math.min(topic, next.issues.length - 1),
                person: selected ?? Math.min(person, next.people.length - 1),
              })
              setVisit({
                source: remember(s),
                comparison: saveComparison({ ...batch, topic }),
                lane: lane.id + ' · ' + lane.title,
              })
              if (selected !== undefined) open('person')
            }}
            save={compare}
          />
        ) : (
          <>
            <Brief w={w} topic={topic} metrics={() => open('metrics')} change={change} />
            <div className="sx-run">
              <Timebar
                tick={w.tick}
                duration={config.duration}
                to={jump}
                playing={playing}
                play={play}
                side={
                  <Action
                    compact
                    icon={GitCompareArrows}
                    onClick={() => browse('compare')}
                    other="sx-compare-link"
                  >
                    分支对照
                    <ChevronRight size={14} />
                  </Action>
                }
              />
              {tab === 'map' && (
                <div className="sx-primary">
                  <MapBoard
                    w={w}
                    topic={topic}
                    focus={person}
                    pick={pick}
                    detail={detail}
                    inspect={inspect}
                    follow={follow}
                    pinned={
                      pinned?.world === w && pinned.world.messages[pinned.edge.message].topic === topic
                        ? pinned.edge
                        : undefined
                    }
                    release={() => pin(undefined)}
                  />
                  <Profile
                    w={w}
                    topic={topic}
                    focus={person}
                    pick={pick}
                    detail={detail}
                    inspect={inspect}
                    playAs={() => role('resident')}
                  />
                </div>
              )}
            </div>
            {tab === 'sources' && (
              <Sources
                w={w}
                topic={topic}
                person={person}
                choose={pick}
                id={message}
                inspect={inspect}
                example={echo}
                follow={(id) => {
                  const edge = highlightReceipt(w, topic, person, id)
                  if (edge) follow(edge)
                }}
              />
            )}
            {tab === 'groups' && (
              <Relations w={w} topic={topic} person={person} choose={pick} detail={detail} />
            )}
            {tab === 'map' && (
              <Results w={w} topic={topic} browse={() => browse('sources')} inspect={inspect} />
            )}
          </>
        )}
        <footer className="sx-foot">{explanation}</footer>
      </main>
      {panel === 'archive' && recipe ? (
        <InquirySweep
          start={w}
          view={activeInquiry ?? defaultInquiry(w, person, topic)}
          preset={recipe}
          open={openInquiryRun}
          close={close}
        />
      ) : (
        panel && (
          <Modal
            title={titles[panel]}
            close={close}
            drawer={panel === 'person' || panel === 'intervention'}
            wide={panel === 'gallery' || panel === 'influence'}
          >
            {overlay()}
          </Modal>
        )
      )}
      {toast && (
        <div className="sx-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
