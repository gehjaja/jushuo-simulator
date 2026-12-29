import { useRef, useState } from 'react'
import { Download, FileUp, GitBranch, Plus, School, Archive as ArchiveIcon, Play } from 'lucide-react'
import { restore } from '../core/snapshot.ts'
import type { World } from '../core/types.ts'
import type { Lab } from '../lab.ts'
import { download, IconButton, tickText } from './common.tsx'

type Props = { lab: Lab; open: (index: number) => void; create: () => void; load: (world: World) => void }
export function Archive({ lab, open, create, load }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  async function importFile(file: File) {
    try {
      if (file.size > 32 * 1024 * 1024) throw new Error('文件超过 32 MB')
      load(restore(await file.text()))
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : '无法识别的快照')
    }
    if (input.current) input.current.value = ''
  }
  return (
    <section className="subpage archive">
      <div className="page-heading">
        <h1>世界存档</h1>
        <div className="button-group">
          <button className="btn" onClick={() => input.current?.click()}>
            <FileUp size={16} />
            导入快照
          </button>
          <button className="btn primary" onClick={create}>
            <Plus size={16} />
            新建世界
          </button>
        </div>
        <input
          hidden
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="选择快照文件"
          onChange={(e) => {
            if (e.target.files?.[0]) void importFile(e.target.files[0])
          }}
        />
      </div>
      <p className="note">
        分支自动保存在当前浏览器。这里导出分支最新记录，实验室顶部可导出回看时刻的快照。导入旧版完整快照会保留已发生的改写。
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <section className="card archive-list">
        <div className="widget-heading">
          <h2>
            <ArchiveIcon size={18} />
            本地分支
          </h2>
          <small>{lab.runs.length} 份存档</small>
        </div>
        {lab.runs.map(({ world: w }, i) => (
          <div key={i} className="save-row">
            <div className="save-icon">
              <School />
            </div>
            <div>
              <h3>
                {w.config.name}
                <small>#{i + 1}</small>
              </h3>
              <p>
                {w.config.population} 人 · Seed {w.config.seed}
              </p>
            </div>
            <div>
              <strong>
                <GitBranch size={15} />
                {w.branch.name}
              </strong>
              <p>
                {w.branch.parent
                  ? '克隆自 ' + w.branch.parent + ' · ' + tickText(w.branch.forkTick)
                  : '初始分支'}
              </p>
            </div>
            <div>
              <strong>
                {tickText(w.tick)} / {w.config.duration}
              </strong>
              <p>
                {w.topics.length} 个事件{w.commands.some((c) => c.kind === 'archive') ? ' · 含旧版历史' : ''}
              </p>
            </div>
            <div className="button-group">
              <IconButton icon={Download} title={'导出存档 ' + (i + 1)} onClick={() => download(w)} />
              <button className="btn" onClick={() => open(i)}>
                <Play size={14} />
                进入实验
              </button>
            </div>
          </div>
        ))}
      </section>
    </section>
  )
}
