import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronDown, X, type LucideIcon } from 'lucide-react'
import { serialize } from '../core/snapshot.ts'
import type { Entry, Rules, World } from '../core/types.ts'

export const pct = (n: number, digits = 1) => (n * 100).toFixed(digits) + '%'
export const tickText = (n: number) => 'T+' + String(n).padStart(2, '0')
export const actionNames: Record<Entry['action'], string> = {
  inject: '投放',
  forward: '转发',
  edit: '篡改',
  hide: '隐瞒',
  doubt: '质疑',
  stop: '止损',
}
export const ruleNames: Record<keyof Rules, string> = {
  sharing: '转发意愿',
  mutation: '篡改倾向',
  authority: '权威权重',
  maxHops: '传播跳数上限',
  evolution: '谣言演化',
}
export const ruleLabel = (key: keyof Rules, rules: Rules) =>
  key === 'evolution'
    ? Object.values(rules.evolution.weights).filter((w) => w > 0).length +
      ' 项内置 · ' +
      rules.evolution.substitutions.length +
      ' 项自定义'
    : key === 'maxHops'
      ? rules[key] + ' 跳'
      : pct(rules[key], 0)

export function saveFile(text: string, name: string, mime = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}

export const download = (world: World) => saveFile(serialize(world), 'snapshot.json')

export function IconButton({
  icon: Icon,
  title,
  onClick,
  disabled,
  className = '',
}: {
  icon: LucideIcon
  title: string
  onClick: () => void
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      className={'icon-btn ' + className}
      aria-label={title}
      title={title}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon size={18} />
    </button>
  )
}

export function Modal({
  title,
  children,
  close,
  drawer,
  wide,
}: {
  title: string
  children: ReactNode
  close: () => void
  drawer?: boolean
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    ref.current?.scrollTo(0, 0)
  }, [title])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={drawer ? 'drawer' : wide ? 'modal wide' : 'modal'}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal-inner">
        <div className="modal-heading">
          <h2>{title}</h2>
          <IconButton icon={X} title="关闭" onClick={close} />
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Select({
  value,
  children,
  onChange,
  label,
  className = '',
}: {
  value: string | number
  children: ReactNode
  onChange: (value: string) => void
  label: string
  className?: string
}) {
  return (
    <span className={'select ' + className}>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
      <ChevronDown aria-hidden size={15} />
    </span>
  )
}
